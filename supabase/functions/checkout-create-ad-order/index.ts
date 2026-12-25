import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^4.6.7';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const schema = z.object({
  campaign_id: z.string().uuid(),
});

function jsonError(status: number, code: string, message: string, requestId: string): Response {
  return new Response(JSON.stringify({ error: { code, message, request_id: requestId } }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

/**
 * Zaff Ads Phase 1: create a prepaid campaign payment order.
 * Amount is computed server-side from ad_pricing_config (create_ad_campaign_order RPC).
 * Activation happens ONLY via razorpay-webhook payment.captured (amount-verified,
 * idempotent through activate_ad_campaign_payment).
 */
Deno.serve(async (req: Request): Promise<Response> => {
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

  /* Per-user sliding window, the same fail-CLOSED shape every money path uses:
   * the request proceeds only on an explicit `true`, and a limiter that cannot
   * answer is a 503 rather than an unpaid-for open door. */
  const { data: rlAllowed, error: rlErr } = await adminClient.rpc('check_rate_limit', {
    p_key: `ad-order:${merchantId}`,
    p_max: 10,
    p_window_sec: 60,
  });
  if (rlErr) {
    return jsonError(
      503,
      'RATE_LIMIT_UNAVAILABLE',
      'Rate limiter unreachable — thodi der baad try karein',
      requestId,
    );
  }
  if (rlAllowed !== true) {
    return jsonError(
      429,
      'RATE_LIMITED',
      'Too many requests — thodi der baad try karein',
      requestId,
    );
  }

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
      return jsonError(
        400,
        'VALIDATION_ERROR',
        adErr?.message ?? 'Failed to create ad payment order',
        requestId,
      );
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
    return jsonError(
      500,
      'INTERNAL_ERROR',
      'Razorpay server credentials not configured',
      requestId,
    );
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
    return jsonError(
      500,
      'INTERNAL_ERROR',
      `Ad payment reference save failed: ${adRefErr.message}`,
      requestId,
    );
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
});
