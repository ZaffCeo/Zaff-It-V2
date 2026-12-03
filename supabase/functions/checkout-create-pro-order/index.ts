import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^4.6.7';

const CORS_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const schema = z.object({
  plan: z.enum(['customer', 'seller', 'provider']),
});

function jsonError(status: number, code: string, message: string, requestId: string): Response {
  return new Response(
    JSON.stringify({ error: { code, message, request_id: requestId } }),
    { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}

/**
 * W4b: create a pending Pro membership + Razorpay order for it.
 * Activation happens ONLY via razorpay-webhook payment.captured (amount-verified).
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
  const customerId = authData.user.id;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid JSON body', requestId);
  }
  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(400, 'VALIDATION_ERROR', 'Invalid plan payload', requestId);
  }

  let proOrder = null as Record<string, unknown> | null;
  const adminClient = createClient(supabaseUrl, serviceKey);

  const { data: proData, error: proErr } = await userClient.rpc('create_pro_membership_order', {
    p_plan: parsed.data.plan,
  });
  if (proErr || !proData) {
    // AUDIT H10 fix: 044 allows only ONE open ('pending') membership per
    // (user, plan) — reuse it instead of creating a second payable order.
    const { data: existingPro } = await adminClient
      .from('pro_memberships')
      .select('id, amount_paise, payment_ref')
      .eq('user_id', customerId)
      .eq('plan', parsed.data.plan)
      .eq('status', 'pending')
      .maybeSingle();
    if (existingPro) {
      // CR fix: map id -> membership_id so downstream reads keep working,
      // and carry any already-saved Razorpay reference for reuse.
      proOrder = {
        membership_id: (existingPro as { id: string }).id,
        amount_paise: (existingPro as { amount_paise: number }).amount_paise,
        payment_ref: (existingPro as { payment_ref: string | null }).payment_ref,
      };
    } else {
      // Security lock 12: DB detail stays in the log.
      console.error(JSON.stringify({ requestId, scope: 'pro.order', error: proErr?.message }));
      return jsonError(400, 'VALIDATION_ERROR', 'Failed to create Pro order', requestId);
    }
  } else {
    proOrder = proData as unknown as Record<string, unknown>;
  }

  const membershipId = proOrder.membership_id as string;
  const amountPaise = proOrder.amount_paise as number;
  const savedRzpOrderId = (proOrder.payment_ref as string | undefined) ?? null;

  const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
  const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
  if (!rzpKeyId || !rzpKeySecret) {
    return jsonError(500, 'INTERNAL_ERROR', 'Razorpay server credentials not configured', requestId);
  }

  const receipt = `PRO-${membershipId.slice(0, 8).toUpperCase()}`;

  // CR fix: if the pending membership already carries a saved Razorpay order
  // reference, return it instead of creating a second Razorpay order.
  if (savedRzpOrderId) {
    return new Response(
      JSON.stringify({
        membership_id: membershipId,
        plan: parsed.data.plan,
        amount_paise: amountPaise,
        intro_price: (proOrder as { intro_price?: boolean }).intro_price ?? false,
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
        purpose: 'pro_membership',
        membership_id: membershipId,
        customer_id: customerId,
        plan: parsed.data.plan,
      },
    }),
  });

  if (!rzpRes.ok) {
    return jsonError(502, 'INTERNAL_ERROR', 'Failed to create Razorpay order', requestId);
  }
  const rzpJson = (await rzpRes.json()) as { id: string };

  const { error: proRefErr } = await adminClient
    .from('pro_memberships')
    .update({ payment_ref: rzpJson.id })
    .eq('id', membershipId);
  if (proRefErr) {
    // AUDIT H7 fix: unsaved Razorpay reference => unmatched webhook.
    console.error(JSON.stringify({ requestId, scope: 'pro.paymentRef', error: proRefErr.message }));
    return jsonError(500, 'INTERNAL_ERROR', 'Pro payment reference could not be saved. Please retry.', requestId);
  }

  return new Response(
    JSON.stringify({
      membership_id: membershipId,
      plan: parsed.data.plan,
      amount_paise: amountPaise,
      intro_price: (proOrder as { intro_price?: boolean }).intro_price ?? false,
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
