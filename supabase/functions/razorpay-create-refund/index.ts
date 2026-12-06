import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

// Called from the app (web build included), so browser CORS applies. Auth is a
// Bearer JWT, never a cookie, so `*` is safe here.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function jsonError(
  status: number,
  code: string,
  message: string,
  requestId: string,
): Response {
  return jsonResponse(status, { error: { code, message, request_id: requestId } });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReturnRow = {
  id: string;
  order_id: string;
  status: string;
  refund_mode: string | null;
  refund_amount_paise: number | null;
  reason: string;
};

type OrderRow = {
  id: string;
  order_number: string;
  customer_id: string;
  payment_method: string;
  total_paise: number;
};

type PaymentRow = {
  id: string;
  amount_paise: number;
  currency: string;
  status: string;
  razorpay_payment_id: string | null;
};

type RefundRow = {
  id: string;
  status: string;
  razorpay_refund_id: string | null;
  amount_paise: number;
};

type RazorpayRefundResponse = {
  id?: string;
  error?: { description?: string; code?: string; reason?: string };
};

Deno.serve(async (req: Request): Promise<Response> => {
  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') {
    return jsonError(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID');
  const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
  if (!supabaseUrl || !anonKey || !serviceKey || !razorpayKeyId || !razorpayKeySecret) {
    return jsonError(500, 'INTERNAL_ERROR', 'Server configuration missing', requestId);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
  }

  // --- Authn/authz: caller must be a signed-in admin -----------------------
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return jsonError(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }
  const adminUser = authData.user;

  const { data: isAdminData, error: roleErr } = await userClient.rpc('is_admin');
  if (roleErr) {
    return jsonError(500, 'INTERNAL_ERROR', 'Role check failed', requestId);
  }
  if (isAdminData !== true) {
    return jsonError(403, 'FORBIDDEN', 'Admin access required', requestId);
  }

  let body: { return_id?: unknown };
  try {
    body = (await req.json()) as { return_id?: unknown };
  } catch {
    return jsonError(400, 'VALIDATION_ERROR', 'Malformed JSON payload', requestId);
  }
  const returnId = typeof body.return_id === 'string' ? body.return_id.trim() : '';
  if (!UUID_RE.test(returnId)) {
    return jsonError(400, 'VALIDATION_ERROR', 'return_id must be a UUID', requestId);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const nowIso = new Date().toISOString();

  const { data: retData, error: retErr } = await adminClient
    .from('return_requests')
    .select('id, order_id, status, refund_mode, refund_amount_paise, reason')
    .eq('id', returnId)
    .maybeSingle();
  if (retErr) {
    return jsonError(500, 'INTERNAL_ERROR', `Return lookup failed: ${retErr.message}`, requestId);
  }
  const ret = retData as ReturnRow | null;
  if (!ret) return jsonError(404, 'NOT_FOUND', 'Return request not found', requestId);
  if (ret.refund_mode !== 'razorpay_refund') {
    return jsonError(409, 'VALIDATION_ERROR', 'Return is not a Razorpay refund', requestId);
  }
  if (ret.status !== 'approved' && ret.status !== 'refund_initiated') {
    return jsonError(
      409,
      'VALIDATION_ERROR',
      `Return must be approved before refund (now: ${ret.status})`,
      requestId,
    );
  }

  if (ret.status === 'refund_initiated') {
    // Already handed to Razorpay: never send a second refund from a replay.
    const { data: openClaim } = await adminClient
      .from('refunds')
      .select('id, status, razorpay_refund_id, amount_paise')
      .eq('idempotency_key', `ret_${ret.id}`)
      .maybeSingle();
    const claim = openClaim as RefundRow | null;
    if (!claim) {
      return jsonError(
        409,
        'VALIDATION_ERROR',
        'Return is marked refund_initiated but no refund record exists',
        requestId,
      );
    }
    return jsonResponse(200, {
      ok: true,
      deduplicated: true,
      return_id: ret.id,
      razorpay_refund_id: claim.razorpay_refund_id,
      amount_paise: claim.amount_paise,
    });
  }

  const { data: orderData, error: orderErr } = await adminClient
    .from('orders')
    .select('id, order_number, customer_id, payment_method, total_paise')
    .eq('id', ret.order_id)
    .maybeSingle();
  if (orderErr) {
    return jsonError(500, 'INTERNAL_ERROR', `Order lookup failed: ${orderErr.message}`, requestId);
  }
  const order = orderData as OrderRow | null;
  if (!order) return jsonError(404, 'NOT_FOUND', 'Order not found', requestId);
  if (order.payment_method !== 'razorpay') {
    return jsonError(409, 'VALIDATION_ERROR', 'Order was not paid via Razorpay', requestId);
  }

  const { data: payData, error: payErr } = await adminClient
    .from('payments')
    .select('id, amount_paise, currency, status, razorpay_payment_id')
    .eq('order_id', order.id)
    .maybeSingle();
  if (payErr) {
    return jsonError(500, 'INTERNAL_ERROR', `Payment lookup failed: ${payErr.message}`, requestId);
  }
  const payment = payData as PaymentRow | null;
  if (!payment || !payment.razorpay_payment_id) {
    return jsonError(409, 'VALIDATION_ERROR', 'No captured Razorpay payment for this order', requestId);
  }
  if (payment.status !== 'captured') {
    return jsonError(
      409,
      'VALIDATION_ERROR',
      `Payment is not refundable (now: ${payment.status})`,
      requestId,
    );
  }
  if (payment.currency !== 'INR') {
    return jsonError(409, 'VALIDATION_ERROR', 'Payment currency must be INR', requestId);
  }

  const amountPaise = ret.refund_amount_paise ?? order.total_paise;
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    return jsonError(409, 'VALIDATION_ERROR', 'Refund amount is invalid', requestId);
  }
  if (amountPaise > payment.amount_paise) {
    return jsonError(409, 'VALIDATION_ERROR', 'Refund amount exceeds the paid amount', requestId);
  }

  // --- Claim-first idempotency (050 uq_refunds_idem) -----------------------
  // Razorpay refunds are not natively idempotent: the DB claim is the guard.
  // One refund row per return, keyed ret_<return_id>.
  const idempotencyKey = `ret_${returnId}`;
  let refund: RefundRow | null = null;
  let deduplicated = false;

  const { data: inserted, error: insertErr } = await adminClient
    .from('refunds')
    .insert({
      payment_id: payment.id,
      order_id: order.id,
      amount_paise: amountPaise,
      reason: `return:${ret.reason}`,
      status: 'pending',
      idempotency_key: idempotencyKey,
      initiated_by: adminUser.id,
    })
    .select('id, status, razorpay_refund_id, amount_paise')
    .maybeSingle();

  if (insertErr) {
    // Unique-key conflict = another delivery already claimed this refund.
    const { data: existingData, error: existingErr } = await adminClient
      .from('refunds')
      .select('id, status, razorpay_refund_id, amount_paise')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();
    if (existingErr) {
      return jsonError(500, 'INTERNAL_ERROR', `Refund claim lookup failed: ${existingErr.message}`, requestId);
    }
    refund = existingData as RefundRow | null;
    if (!refund) {
      return jsonError(500, 'INTERNAL_ERROR', `Refund claim failed: ${insertErr.message}`, requestId);
    }
    if (refund.status === 'processed' || refund.razorpay_refund_id) {
      // Already sent to Razorpay (or settled): never send a second refund.
      if (ret.status === 'approved') {
        await adminClient
          .from('return_requests')
          .update({ status: 'refund_initiated', updated_at: nowIso })
          .eq('id', ret.id)
          .eq('status', 'approved');
      }
      return jsonResponse(200, {
        ok: true,
        deduplicated: true,
        return_id: ret.id,
        razorpay_refund_id: refund.razorpay_refund_id,
        amount_paise: refund.amount_paise,
      });
    }
    // A previously failed attempt may be retried on the same claim row.
    deduplicated = true;
  } else {
    refund = inserted as RefundRow | null;
  }
  if (!refund) {
    return jsonError(500, 'INTERNAL_ERROR', 'Refund claim row missing', requestId);
  }

  // --- Razorpay refund API -------------------------------------------------
  const auth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
  let rzpStatus = 0;
  let rzpJson: RazorpayRefundResponse = {};
  try {
    const rzpRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpay_payment_id)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          speed: 'normal',
          notes: {
            return_id: ret.id,
            order_number: order.order_number,
            request_id: requestId,
          },
        }),
      },
    );
    rzpStatus = rzpRes.status;
    rzpJson = (await rzpRes.json().catch(() => ({}))) as RazorpayRefundResponse;
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Razorpay request failed';
    await adminClient
      .from('refunds')
      .update({ status: 'failed', updated_at: nowIso })
      .eq('id', refund.id);
    return jsonError(502, 'PAYMENT_PROVIDER_ERROR', `Razorpay unreachable: ${message}`, requestId);
  }

  const razorpayRefundId = typeof rzpJson.id === 'string' ? rzpJson.id : '';
  if (rzpStatus < 200 || rzpStatus >= 300 || !razorpayRefundId) {
    const providerMessage =
      rzpJson.error?.description ?? rzpJson.error?.reason ?? `Razorpay HTTP ${rzpStatus}`;
    await adminClient
      .from('refunds')
      .update({ status: 'failed', updated_at: nowIso })
      .eq('id', refund.id);
    await adminClient.from('audit_logs').insert({
      actor_id: adminUser.id,
      actor_role: 'admin',
      action: 'razorpay_refund_failed',
      entity_type: 'return_requests',
      entity_id: ret.id,
      old_data: { status: ret.status },
      new_data: {
        refund_id: refund.id,
        amount_paise: amountPaise,
        razorpay_status: rzpStatus,
        provider_error: providerMessage,
      },
      metadata: { request_id: requestId },
    });
    return jsonError(502, 'PAYMENT_PROVIDER_ERROR', providerMessage, requestId);
  }

  const { error: refundUpdateErr } = await adminClient
    .from('refunds')
    .update({ razorpay_refund_id: razorpayRefundId, status: 'pending', updated_at: nowIso })
    .eq('id', refund.id);
  if (refundUpdateErr) {
    // Money is already moving at Razorpay; surface loudly for ops reconciliation.
    return jsonError(
      500,
      'INTERNAL_ERROR',
      `Refund sent (${razorpayRefundId}) but local update failed: ${refundUpdateErr.message}`,
      requestId,
    );
  }

  // Webhook refund.processed flips the return to completed; 052-style guards
  // keep that idempotent.
  const { error: retUpdateErr } = await adminClient
    .from('return_requests')
    .update({ status: 'refund_initiated', updated_at: nowIso })
    .eq('id', ret.id)
    .eq('status', 'approved');
  if (retUpdateErr) {
    return jsonError(
      500,
      'INTERNAL_ERROR',
      `Refund sent (${razorpayRefundId}) but return update failed: ${retUpdateErr.message}`,
      requestId,
    );
  }

  await adminClient.from('audit_logs').insert({
    actor_id: adminUser.id,
    actor_role: 'admin',
    action: 'razorpay_refund_initiated',
    entity_type: 'return_requests',
    entity_id: ret.id,
    old_data: { status: ret.status },
    new_data: {
      refund_id: refund.id,
      razorpay_refund_id: razorpayRefundId,
      amount_paise: amountPaise,
      order_number: order.order_number,
    },
    metadata: { request_id: requestId },
  });

  return jsonResponse(200, {
    ok: true,
    deduplicated,
    return_id: ret.id,
    razorpay_refund_id: razorpayRefundId,
    amount_paise: amountPaise,
  });
});
