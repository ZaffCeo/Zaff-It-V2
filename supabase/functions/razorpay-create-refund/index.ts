/**
 * razorpay-create-refund — admin-only prepaid refund execution.
 *
 * ── WHY THIS FILE IS A REWRITE ──────────────────────────────────────────────
 * This function has been live since v1 (2026-11-29, `refund_exec_050`) and is
 * called by the admin approvals screen, but its source was never in the repo:
 * `git log --all` has no entry for it, so a CI deploy of the function tree
 * could not include it and a clean checkout could not rebuild it. The only
 * copy of the logic was inside a deployed bundle. That is the worst place for
 * money-movement code to live.
 *
 * The behaviour below is reconstructed from the three places that depend on it,
 * all of which were written against the original contract:
 *   * `infrastructure/database/050_refund_execution.sql` — claim-first
 *     idempotency via `uq_refunds_idem`, and `idempotency_key = 'ret_<uuid>'`;
 *   * `razorpay-webhook` — closes the return when `refund.processed` carries a
 *     refunds row whose key starts with `ret_`, guarded by
 *     `return_requests.status = 'refund_initiated'`;
 *   * `AdminApprovalsScreen` — POST `{ return_id }`, expects
 *     `{ ok, deduplicated?, razorpay_refund_id? }`.
 *
 * ── THE ORDER OF OPERATIONS IS THE SAFETY PROPERTY ──────────────────────────
 * Razorpay refunds are NOT idempotent: call twice, the customer is paid twice.
 * So the row is claimed (and committed) BEFORE the network call. If the process
 * dies between claim and call, the row stays `pending` with no
 * `razorpay_refund_id` — visible, and safe to retry by hand. The reverse order
 * would let a crash refund the money and leave no record of it.
 */
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^3.24.0';
import { inr } from '../_shared/money.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const RZP_API = 'https://api.razorpay.com/v1';

type Json = Record<string, unknown>;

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

  // Caller identity comes from the JWT, never from the body.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData?.user) {
    return fail(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }
  const callerId = authData.user.id;

  const parsed = z.object({ return_id: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'VALIDATION_ERROR', 'Invalid refund payload', requestId);
  const returnId = parsed.data.return_id;

  /*
   * Role gate, read from the database. `user_roles` is the same source the
   * assistant and the RPCs use; an `is_admin()` call here would be equivalent,
   * but this keeps the decision in one query the endpoint can point at.
   */
  const { data: roles, error: roleError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', callerId)
    .eq('is_active', true);
  if (roleError) return fail(500, 'INTERNAL_ERROR', `Role lookup failed: ${roleError.message}`, requestId);
  if (!(roles ?? []).some((r: Json) => r.role === 'admin')) {
    return fail(403, 'FORBIDDEN', 'Admin access required', requestId);
  }

  const { data: ret, error: retError } = await admin
    .from('return_requests')
    .select('id, order_id, customer_id, status, refund_mode, refund_amount_paise, decision_note')
    .eq('id', returnId)
    .maybeSingle();
  if (retError) return fail(500, 'INTERNAL_ERROR', `Return lookup failed: ${retError.message}`, requestId);
  if (!ret) return fail(404, 'NOT_FOUND', 'Return request not found', requestId);

  const row = ret as {
    id: string;
    order_id: string;
    status: string;
    refund_mode: string | null;
    refund_amount_paise: number | null;
  };

  if (row.refund_mode !== 'razorpay') {
    return fail(
      400,
      'VALIDATION_ERROR',
      `This return is not a prepaid (razorpay) refund — mode: ${row.refund_mode ?? 'unset'}. Use complete_manual_refund for COD.`,
      requestId,
    );
  }
  if (!['approved', 'refund_initiated'].includes(row.status)) {
    return fail(400, 'VALIDATION_ERROR', `Return must be approved before refunding (now: ${row.status})`, requestId);
  }
  const amountPaise = row.refund_amount_paise ?? 0;
  if (amountPaise <= 0) {
    return fail(400, 'VALIDATION_ERROR', 'Refund amount is missing on the return request', requestId);
  }

  /*
   * The payment being reversed. Exactly one captured payment per order is the
   * invariant the checkout functions maintain; ordering by created_at desc and
   * requiring `captured` makes a stray failed attempt harmless.
   */
  const { data: payment, error: payError } = await admin
    .from('payments')
    .select('id, order_id, razorpay_payment_id, amount_paise, status')
    .eq('order_id', row.order_id)
    .eq('status', 'captured')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (payError) return fail(500, 'INTERNAL_ERROR', `Payment lookup failed: ${payError.message}`, requestId);
  if (!payment) return fail(409, 'INVALID_STATE', 'No captured payment found for this order', requestId);

  const paymentRow = payment as { id: string; amount_paise: number; razorpay_payment_id: string | null };
  if (amountPaise > (paymentRow.amount_paise ?? 0)) {
    return fail(
      400,
      'VALIDATION_ERROR',
      `Refund ${inr(amountPaise)} exceeds the captured payment ${inr(paymentRow.amount_paise ?? 0)}`,
      requestId,
    );
  }
  if (!paymentRow.razorpay_payment_id) {
    return fail(409, 'INVALID_STATE', 'Payment has no Razorpay id on record', requestId);
  }

  /* ---------------------------------------------------------------- claim --
   * INSERT, not upsert: the unique index is the guard. A duplicate key here
   * means another admin (or a double tap) already claimed this return, and the
   * correct answer is the existing row, not a second API call.
   */
  const idempotencyKey = `ret_${returnId}`;
  const { data: claimed, error: claimError } = await admin
    .from('refunds')
    .insert({
      payment_id: paymentRow.id,
      order_id: row.order_id,
      amount_paise: amountPaise,
      reason: `Return ${returnId} — approved refund`,
      /*
       * 'pending', not an invented status. refunds_status_check allows exactly
       * pending | processed | failed, and the webhook moves pending →
       * processed/failed on refund.processed/refund.failed. A claimed row is
       * pending with a null razorpay_refund_id — which is also the marker for
       * "claimed, outcome unknown" if this process dies.
       */
      status: 'pending',
      idempotency_key: idempotencyKey,
      initiated_by: callerId,
    })
    .select('id, status, razorpay_refund_id')
    .single();

  if (claimError) {
    /* 23505 = unique_violation: somebody else holds the claim. */
    if (claimError.code === '23505') {
      const { data: existing } = await admin
        .from('refunds')
        .select('id, status, razorpay_refund_id')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      const held = existing as { id: string; razorpay_refund_id: string | null; status: string } | null;
      return json({
        ok: true,
        deduplicated: true,
        refund_id: held?.id ?? null,
        razorpay_refund_id: held?.razorpay_refund_id ?? null,
        status: held?.status ?? 'pending',
        request_id: requestId,
      });
    }
    return fail(500, 'INTERNAL_ERROR', `Refund claim failed: ${claimError.message}`, requestId);
  }

  const refundRow = claimed as { id: string };

  /* ----------------------------------------------------------- razorpay ---- */
  const auth = btoa(`${rzpKeyId}:${rzpKeySecret}`);
  let rzpResponse: Response;
  try {
    rzpResponse = await fetch(`${RZP_API}/payments/${paymentRow.razorpay_payment_id}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        /*
         * Razorpay honours this header itself, so even a repeated request from
         * a crashed-and-retried function collapses to one refund. The DB claim
         * and this header are two independent locks on the same mistake.
         */
        'X-Razorpay-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        amount: amountPaise,
        speed: 'normal',
        notes: { return_id: returnId, order_id: row.order_id, initiated_by: callerId },
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    /*
     * Unknown outcome. The claim stays `pending` on purpose: a human has to
     * check the Razorpay dashboard before retrying, because we cannot tell
     * whether the money moved. Marking it failed here would invite a second,
     * real refund.
     */
    await admin
      .from('refunds')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', refundRow.id);
    return fail(
      502,
      'PAYMENT_GATEWAY_ERROR',
      `Razorpay did not answer (${e instanceof Error ? e.message : 'network error'}). Claim ${refundRow.id} is held as 'pending' with no refund id — check the Razorpay dashboard before retrying.`,
      requestId,
    );
  }

  const rzpBody = (await rzpResponse.json().catch(() => null)) as
    | { id?: string; status?: string; error?: { description?: string; code?: string } }
    | null;

  if (!rzpResponse.ok || !rzpBody?.id) {
    const description = rzpBody?.error?.description ?? `HTTP ${rzpResponse.status}`;
    /* A definite refusal (4xx with an error body) did not move money. */
    const definite = rzpResponse.status >= 400 && rzpResponse.status < 500;
    await admin
      .from('refunds')
      .update({ status: definite ? 'failed' : 'pending', updated_at: new Date().toISOString() })
      .eq('id', refundRow.id);
    return fail(
      502,
      'PAYMENT_GATEWAY_ERROR',
      `Razorpay refused the refund: ${description}`,
      requestId,
    );
  }

  /* ----------------------------------------------------------- record ------ */
  const nowIso = new Date().toISOString();
  /*
   * refunds.razorpay_refund_id is UNIQUE in the live schema, so the row is only
   * claimed if no other row already points at this Razorpay refund. Losing that
   * race means another refunds row owns it — not a reason to fail this one, so
   * the update is reported rather than thrown.
   */
  const { error: updateError } = await admin
    .from('refunds')
    .update({ razorpay_refund_id: rzpBody.id, status: 'processed', processed_at: nowIso, updated_at: nowIso })
    .eq('id', refundRow.id);
  if (updateError) {
    /*
     * The money DID move. Returning 500 here would be honest but the client
     * would retry; the claim already exists, so a retry collapses to
     * `deduplicated` and this update is attempted again by the webhook.
     */
    return fail(
      500,
      'INTERNAL_ERROR',
      `Refund ${rzpBody.id} created at Razorpay but the record failed to update: ${updateError.message}`,
      requestId,
    );
  }

  /* The webhook does this too, on refund.processed — idempotent either way. */
  await admin
    .from('return_requests')
    .update({ status: 'refund_initiated', updated_at: nowIso })
    .eq('id', returnId)
    .eq('status', 'approved');

  /*
   * Audit is best-effort here — the refunds row is the authoritative record and
   * it is already written. But the failure is reported in the payload instead
   * of vanishing, because "no audit row" is itself something to chase.
   */
  const { error: auditError } = await admin.from('audit_logs').insert({
    actor_id: callerId,
    actor_role: 'admin',
    action: 'razorpay_refund_initiated',
    entity_type: 'return_requests',
    entity_id: returnId,
    old_data: { status: row.status },
    new_data: { refund_id: rzpBody.id, amount_paise: amountPaise, order_id: row.order_id },
  });

  return json({
    ok: true,
    deduplicated: false,
    refund_id: refundRow.id,
    razorpay_refund_id: rzpBody.id,
    amount_paise: amountPaise,
    status: 'processed',
    ...(auditError ? { audit_warning: auditError.message } : {}),
    request_id: requestId,
  });
});
