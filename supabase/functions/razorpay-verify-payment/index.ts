/**
 * razorpay-verify-payment — "the app says it worked" turned into evidence.
 *
 * ── THE PROBLEM ─────────────────────────────────────────────────────────────
 * Checkout hands the browser three values (razorpay_order_id,
 * razorpay_payment_id, razorpay_signature) and the browser shows a success
 * screen. None of that is proof on its own: a page can print "success", a
 * console can post a made-up payment id, and a screenshot proves nothing. The
 * order must only be paid when *our server* can reconstruct Razorpay's
 * signature and Razorpay's API agrees about the amount.
 *
 * ── WHAT THIS FUNCTION IS, AND IS NOT ───────────────────────────────────────
 * It is a fast path for the honest customer: the webhook is the source of truth
 * and still runs (Razorpay retries it for 24h). This endpoint lets the app show
 * "payment confirmed" in two seconds instead of waiting for the webhook, and it
 * lets a support agent re-run verification for one order.
 *
 * It is not a "mark as paid" API:
 *   * the caller must own the order (JWT, never the body),
 *   * the signature is recomputed over the order id WE stored,
 *   * the payment is fetched from Razorpay and its amount, currency, order id
 *     and status must all agree,
 *   * only `captured` is written as captured — `authorized` is a hold, not money.
 *
 * The body is STRICT: an extra `amount` key is a 400, not a silently ignored
 * field. There is no shape of this request that can charge or record an amount
 * the server did not price.
 *
 * ── IDEMPOTENT BY CONSTRUCTION ──────────────────────────────────────────────
 * Every write is a monotonic UPDATE (`.not('status','in', terminal)`), the same
 * guard the webhook uses, so a retried request — or a race with the webhook —
 * cannot double-apply, and a refunded payment can never be revived as captured.
 */
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^3.24.0';
import {
  amountsMatch,
  isCollectedStatus,
  normalizePaymentStatus,
  terminalStatusFilter,
  verifyCheckoutSignature,
} from '../_shared/razorpay.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const RZP_API = 'https://api.razorpay.com/v1';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function fail(status: number, code: string, message: string, requestId: string): Response {
  return json({ error: { code, message, request_id: requestId } }, status);
}

/** Razorpay's dashboard can hold a key with trailing whitespace; trim every read. */
const env = (name: string) => Deno.env.get(name)?.trim() ?? '';

type ProviderPayment = {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  method?: string;
  amount_refunded?: number;
  error?: { description?: string; code?: string };
};

Deno.serve(async (req: Request): Promise<Response> => {
  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return fail(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);

  const supabaseUrl = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = env('SUPABASE_ANON_KEY');
  const rzpKeyId = env('RAZORPAY_KEY_ID');
  const rzpKeySecret = env('RAZORPAY_KEY_SECRET');

  if (!supabaseUrl || !serviceKey || !anonKey || !rzpKeyId || !rzpKeySecret) {
    return fail(500, 'INTERNAL_ERROR', 'Server configuration missing', requestId);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return fail(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData?.user) {
    return fail(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }
  const callerId = authData.user.id;

  /* Per-user sliding window, the same fail-CLOSED shape every money path uses:
   * the request proceeds only on an explicit `true`, and a limiter that cannot
   * answer is a 503 rather than an unpaid-for open door. */
  const { data: rlAllowed, error: rlErr } = await admin.rpc('check_rate_limit', {
    p_key: `razorpay-verify:${callerId}`,
    p_max: 20,
    p_window_sec: 60,
  });
  if (rlErr) {
    return fail(
      503,
      'RATE_LIMIT_UNAVAILABLE',
      'Rate limiter unreachable — thodi der baad try karein',
      requestId,
    );
  }
  if (rlAllowed !== true) {
    return fail(429, 'RATE_LIMITED', 'Too many requests — thodi der baad try karein', requestId);
  }

  /*
   * `.strict()` is the point, not a style choice: with a default zod object a
   * `{ amount: 100 }` field would be stripped and ignored. Here it is refused,
   * so an attempted "verify ₹100" call is a visible 400 in the logs.
   */
  const parsed = z
    .object({
      order_id: z.string().uuid(),
      razorpay_order_id: z.string().min(4).max(80),
      razorpay_payment_id: z.string().min(4).max(80),
      razorpay_signature: z.string().min(16).max(256),
    })
    .strict()
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail(
      400,
      'VALIDATION_ERROR',
      'Invalid verification payload — only order_id and the three Checkout values are accepted',
      requestId,
    );
  }
  const body = parsed.data;

  const { data: order, error: orderError } = await admin
    .from('orders')
    .select('id, customer_id, status, payment_state, total_paise, order_number')
    .eq('id', body.order_id)
    .maybeSingle();
  if (orderError)
    return fail(500, 'INTERNAL_ERROR', `Order lookup failed: ${orderError.message}`, requestId);
  if (!order) return fail(404, 'NOT_FOUND', 'Order not found', requestId);
  if ((order as { customer_id: string }).customer_id !== callerId) {
    return fail(403, 'FORBIDDEN', 'This order belongs to another customer', requestId);
  }

  const { data: payment, error: paymentError } = await admin
    .from('payments')
    .select('id, order_id, status, amount_paise, currency, razorpay_order_id, razorpay_payment_id')
    .eq('order_id', body.order_id)
    .eq('provider', 'razorpay')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (paymentError)
    return fail(500, 'INTERNAL_ERROR', `Payment lookup failed: ${paymentError.message}`, requestId);
  if (!payment)
    return fail(409, 'INVALID_STATE', 'This order has no Razorpay payment to verify', requestId);

  const local = payment as {
    id: string;
    status: string;
    amount_paise: number;
    currency: string;
    razorpay_order_id: string | null;
    razorpay_payment_id: string | null;
  };

  if (!local.razorpay_order_id) {
    return fail(
      409,
      'INVALID_STATE',
      'No Razorpay order was recorded for this payment — nothing to verify against',
      requestId,
    );
  }

  /*
   * The order id in the body is a claim, not an input. It has to match what we
   * stored, or this is the classic swap: a genuine signature for a cheap order
   * used to settle an expensive one.
   */
  if (body.razorpay_order_id !== local.razorpay_order_id) {
    await admin.from('audit_logs').insert({
      actor_id: callerId,
      actor_role: 'customer',
      action: 'payment_verify_order_mismatch',
      entity_type: 'payments',
      entity_id: local.id,
      new_data: {
        claimed_razorpay_order_id: body.razorpay_order_id,
        stored_razorpay_order_id: local.razorpay_order_id,
        order_id: body.order_id,
        request_id: requestId,
      },
    });
    return fail(400, 'ORDER_MISMATCH', 'Razorpay order id does not match this payment', requestId);
  }

  /* Signature over OUR stored order id + the payment id the customer was given. */
  const signatureOk = await verifyCheckoutSignature({
    orderId: local.razorpay_order_id,
    paymentId: body.razorpay_payment_id,
    signature: body.razorpay_signature,
    keySecret: rzpKeySecret,
  });
  if (!signatureOk) {
    await admin.from('audit_logs').insert({
      actor_id: callerId,
      actor_role: 'customer',
      action: 'payment_signature_rejected',
      entity_type: 'payments',
      entity_id: local.id,
      new_data: {
        order_id: body.order_id,
        razorpay_payment_id: body.razorpay_payment_id,
        reason: 'checkout_signature_mismatch',
        request_id: requestId,
      },
    });
    return fail(400, 'SIGNATURE_MISMATCH', 'Payment signature did not verify', requestId);
  }

  /*
   * A terminal payment says more than the browser does. If the money was
   * already returned, a late "success" must not resurrect it as captured.
   */
  if (['refunded', 'partially_refunded'].includes(local.status)) {
    return json({
      ok: true,
      verified: false,
      collected: false,
      reason: 'already_refunded',
      payment_status: local.status,
      payment_state: (order as { payment_state: string }).payment_state,
      order_status: (order as { status: string }).status,
      amount_paise: local.amount_paise,
      currency: local.currency,
      request_id: requestId,
    });
  }

  /* ----------------------------------------------------------- provider ---- */
  /*
   * The signature proves Razorpay minted those three values. It does not prove
   * the amount, so ask the provider. A network failure is reported, never
   * guessed at: the webhook will land anyway.
   */
  let provider: ProviderPayment | null = null;
  let providerStatus = 0;
  try {
    const res = await fetch(`${RZP_API}/payments/${encodeURIComponent(body.razorpay_payment_id)}`, {
      headers: { Authorization: `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}` },
      signal: AbortSignal.timeout(10_000),
    });
    providerStatus = res.status;
    provider = (await res.json().catch(() => null)) as ProviderPayment | null;
  } catch (e) {
    return fail(
      502,
      'PAYMENT_GATEWAY_ERROR',
      `Razorpay did not answer (${e instanceof Error ? e.message : 'network error'}). The webhook will confirm this payment.`,
      requestId,
    );
  }

  if (providerStatus === 404) {
    return fail(409, 'INVALID_STATE', 'Razorpay does not know this payment id', requestId);
  }
  if (!provider || providerStatus >= 400) {
    return fail(
      502,
      'PAYMENT_GATEWAY_ERROR',
      `Razorpay returned HTTP ${providerStatus}: ${provider?.error?.description ?? 'no description'}`,
      requestId,
    );
  }

  if (provider.order_id !== local.razorpay_order_id) {
    return fail(
      409,
      'ORDER_MISMATCH',
      'Provider payment belongs to a different Razorpay order',
      requestId,
    );
  }

  const amounts = amountsMatch(
    { amountPaise: local.amount_paise, currency: local.currency },
    { amount: provider.amount, currency: provider.currency },
  );
  if (!amounts.ok) {
    await admin.from('audit_logs').insert({
      actor_id: callerId,
      actor_role: 'customer',
      action: 'payment_amount_mismatch',
      entity_type: 'payments',
      entity_id: local.id,
      new_data: {
        order_id: body.order_id,
        reason: amounts.reason,
        detail: amounts.detail,
        razorpay_payment_id: provider.id ?? body.razorpay_payment_id,
        request_id: requestId,
      },
    });
    return fail(
      409,
      'AMOUNT_MISMATCH',
      `Amount or currency mismatch (${amounts.detail})`,
      requestId,
    );
  }

  const status = normalizePaymentStatus(provider.status);

  if (status === 'failed') {
    /* Monotonic, exactly like the webhook: a capture that already landed wins. */
    await admin
      .from('payments')
      .update({
        razorpay_payment_id: provider.id ?? body.razorpay_payment_id,
        status: 'failed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', local.id)
      .not('status', 'in', '("captured","failed","refunded","partially_refunded")');

    await admin.from('audit_logs').insert({
      actor_id: callerId,
      actor_role: 'customer',
      action: 'payment_verified_failed',
      entity_type: 'payments',
      entity_id: local.id,
      new_data: {
        order_id: body.order_id,
        razorpay_payment_id: provider.id ?? null,
        request_id: requestId,
      },
    });

    /*
     * The bank's own words go back to the app so it can tell "your UPI daily
     * limit is done" (a limit, not a fault: another method works now) from "the
     * account is short" from a real refusal. It is the customer's own payment,
     * it is never rendered raw, and it is bounded — an unbounded provider string
     * is a log-injection surface, not a message.
     */
    return json({
      ok: true,
      verified: false,
      collected: false,
      reason: 'provider_failed',
      payment_status: 'failed',
      payment_state: 'failed',
      order_status: (order as { status: string }).status,
      amount_paise: local.amount_paise,
      currency: local.currency,
      provider_error_code: provider.error?.code?.slice(0, 64) ?? null,
      provider_error_description: provider.error?.description?.slice(0, 200) ?? null,
      request_id: requestId,
    });
  }

  if (!isCollectedStatus(status)) {
    /*
     * `authorized` is a hold that expires; `created` is not a payment yet. The
     * local row keeps its state and the caller is told the truth.
     */
    return json({
      ok: true,
      verified: false,
      collected: false,
      reason: status === 'authorized' ? 'authorized_not_captured' : 'not_captured',
      provider_status: status,
      payment_status: local.status,
      payment_state: (order as { payment_state: string }).payment_state,
      order_status: (order as { status: string }).status,
      amount_paise: local.amount_paise,
      currency: local.currency,
      request_id: requestId,
    });
  }

  /* ------------------------------------------------------------ capture ---- */
  const nowIso = new Date().toISOString();
  const { error: captureError } = await admin
    .from('payments')
    .update({
      razorpay_payment_id: provider.id ?? body.razorpay_payment_id,
      razorpay_signature: body.razorpay_signature,
      status: 'captured',
      verified_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', local.id)
    .not('status', 'in', terminalStatusFilter());
  if (captureError) {
    return fail(500, 'INTERNAL_ERROR', `Payment update failed: ${captureError.message}`, requestId);
  }

  const { data: placedRows, error: orderUpdateError } = await admin
    .from('orders')
    .update({ status: 'placed', placed_at: nowIso, updated_at: nowIso })
    .eq('id', body.order_id)
    .in('status', ['created', 'payment_pending'])
    .select('id');
  if (orderUpdateError) {
    return fail(
      500,
      'INTERNAL_ERROR',
      `Order update failed: ${orderUpdateError.message}`,
      requestId,
    );
  }

  /*
   * Late capture: the customer paid after the order was cancelled or expired.
   * The money is real, the order is not resumable, so flag it for the
   * reconciliation desk instead of pretending the order is open.
   */
  if (!placedRows || placedRows.length === 0) {
    await admin
      .from('payments')
      .update({
        webhook_payload: {
          late_capture_reconciliation: true,
          verified_via: 'checkout_signature',
          order_status_at_capture: (order as { status: string }).status,
          request_id: requestId,
        },
        updated_at: nowIso,
      })
      .eq('id', local.id);
  }

  await admin.from('audit_logs').insert({
    actor_id: callerId,
    actor_role: 'customer',
    action: 'payment_verified',
    entity_type: 'payments',
    entity_id: local.id,
    old_data: { status: local.status },
    new_data: {
      status: 'captured',
      order_id: body.order_id,
      razorpay_payment_id: provider.id ?? body.razorpay_payment_id,
      razorpay_order_id: local.razorpay_order_id,
      amount_paise: local.amount_paise,
      currency: local.currency,
      method: provider.method ?? null,
      late_capture: !placedRows || placedRows.length === 0,
      request_id: requestId,
    },
  });

  const { data: fresh } = await admin
    .from('orders')
    .select('status, payment_state')
    .eq('id', body.order_id)
    .maybeSingle();

  return json({
    ok: true,
    verified: true,
    collected: true,
    reason: 'captured',
    payment_status: 'captured',
    payment_state: (fresh as { payment_state?: string } | null)?.payment_state ?? 'paid',
    order_status: (fresh as { status?: string } | null)?.status ?? 'placed',
    amount_paise: local.amount_paise,
    currency: local.currency,
    request_id: requestId,
  });
});
