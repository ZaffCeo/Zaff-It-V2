import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^4.6.7';

const CORS_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const schema = z.object({
  campaign_id: z.string().uuid(),
});

function jsonError(status: number, code: string, message: string, requestId: string): Response {
  return new Response(
    JSON.stringify({ error: { code, message, request_id: requestId } }),
    { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}

/**
 * Zaff Ads Phase 1: create a prepaid campaign payment order.
 * Amount is computed server-side from ad_pricing_config (create_ad_campaign_order RPC).
 * Activation happens ONLY via razorpay-webhook payment.captured (amount-verified,
 * idempotent through activate_ad_campaign_payment).
 */
// CORS origin allowlist (security lock 10): the wildcard is gone. Native apps
// send no Origin header; only a browser needs Access-Control-Allow-Origin, so
// it is resolved per request and never shared across requests.
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://zaff-it.in,https://www.zaff-it.in')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function resolveAllowedOrigin(req: Request): string {
  const origin = req.headers.get('origin');
  return origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method !== 'POST') {
    return jsonError(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonError(500, 'INTERNAL_ERROR', 'Server configuration missing', requestId);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }
  const merchantId = authData.user.id;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }
  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid campaign_id payload', requestId);
  }

  let adOrder = null as Record<string, unknown> | null;
  const adminClient = createClient(supabaseUrl, serviceKey);

  const { data: adData, error: adErr } = await userClient.rpc('create_ad_campaign_order', {
    p_campaign_id: parsed.data.campaign_id,
  });
  if (adErr || !adData) {
    // AUDIT H10 fix: the 044 unique index allows only ONE open ('created')
    // payment order per campaign. On the unique-violation (or defensively on
    // any creation error) reuse the existing open transaction instead of
    // creating a second payable order.
    const { data: campaignRow } = await adminClient
      .from('ad_campaigns')
      .select('id')
      .eq('id', parsed.data.campaign_id)
      .eq('merchant_id', merchantId)
      .maybeSingle();
    const { data: existingTx } = await adminClient
      .from('ad_transactions')
      .select('id, amount_paise, rzp_order_id')
      .eq('campaign_id', parsed.data.campaign_id)
      .eq('status', 'created')
      .maybeSingle();
    if (campaignRow && existingTx) {
      // CR fix: map id -> transaction_id so downstream reads keep working,
      // and carry any already-saved Razorpay reference for reuse.
      adOrder = {
        transaction_id: (existingTx as { id: string }).id,
        amount_paise: (existingTx as { amount_paise: number }).amount_paise,
        rzp_order_id: (existingTx as { rzp_order_id: string | null }).rzp_order_id,
      };
    } else {
      // Security lock 12: DB detail stays in the log.
      console.error(JSON.stringify({ requestId, scope: 'ad.order', error: adErr?.message }));
      return jsonError(400, 'VALIDATION_ERROR', 'Failed to create ad payment order', requestId);
    }
  } else {
    adOrder = adData as unknown as Record<string, unknown>;
  }

  const transactionId = adOrder.transaction_id as string;
  const amountPaise = adOrder.amount_paise as number;
  const receipt = (adOrder.receipt as string) ?? `AD-${transactionId.slice(0, 8).toUpperCase()}`;
  const savedRzpOrderId = (adOrder.rzp_order_id as string | undefined) ?? null;

  const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
  const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
  if (!rzpKeyId || !rzpKeySecret) {
    return jsonError(500, 'INTERNAL_ERROR', 'Razorpay server credentials not configured', requestId);
  }


  // CR fix: if the open transaction already carries a saved Razorpay order
  // reference, return it instead of creating a second Razorpay order.
  if (savedRzpOrderId) {
    return new Response(
      JSON.stringify({
        transaction_id: transactionId,
        campaign_id: parsed.data.campaign_id,
        amount_paise: amountPaise,
        currency: 'INR',
        razorpay_order_id: savedRzpOrderId,
        receipt,
      }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
    );
  }

  const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        purpose: 'ad_campaign',
        transaction_id: transactionId,
        campaign_id: parsed.data.campaign_id,
        merchant_id: merchantId,
      },
    }),
  });

  if (!rzpRes.ok) {
    return jsonError(502, 'INTERNAL_ERROR', 'Failed to create Razorpay order', requestId);
  }
  const rzpJson = (await rzpRes.json()) as { id: string };

  const { error: adRefErr } = await adminClient
    .from('ad_transactions')
    .update({ rzp_order_id: rzpJson.id })
    .eq('id', transactionId);
  if (adRefErr) {
    // AUDIT H7 fix: unsaved Razorpay reference => unmatched webhook.
    // Retry with the SAME campaign — the reuse path returns this transaction
    // and its saved reference without reserving anything.
    console.error(JSON.stringify({ requestId, scope: 'ad.paymentRef', error: adRefErr.message }));
    return jsonError(500, 'INTERNAL_ERROR', 'Ad payment reference could not be saved. Please retry.', requestId);
  }

  return new Response(
    JSON.stringify({
      transaction_id: transactionId,
      campaign_id: parsed.data.campaign_id,
      amount_paise: amountPaise,
      currency: 'INR',
      razorpay_order_id: rzpJson.id,
      receipt,
    }),
    { status: 201, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}

// Every response (success or error, including the helpers above) exits through
// this wrapper so exactly one allowlisted origin is attached per request.
Deno.serve(async (req: Request): Promise<Response> => {
  const res = await handle(req);
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', resolveAllowedOrigin(req));
  headers.set('Vary', 'Origin');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
});
