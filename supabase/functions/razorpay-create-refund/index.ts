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
 * ── SINCE 093: THE CANCELLATION EXECUTOR ────────────────────────────────────
 * `POST { order_id }` executes the refund for a prepaid order that the customer
 * cancelled. `cancel_order_and_release_stock` writes the claim (`ord_<order>`)
 * in the same transaction as the cancellation, so this endpoint only has to run
 * it. The completion is one database call (`complete_refund`) for both entry
 * points, together with the seller's `refund_debit`.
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
  /* S-5/H-6: per-user DB rate limit before any heavy work. check_rate_limit
     is authoritative; a transient error fails open (mirrors zaffy-ai-assistant). */
  const { data: rlAllowed, error: rlError } = await admin.rpc('check_rate_limit', {
    p_key: 'refund:${callerId}',
    p_max: 10,
    p_window_sec: 60,
  });
  if (!rlError && rlAllowed === false) {
    return fail(429, 'RATE_LIMITED', 'Too many refund requests. Try again shortly.', requestId);
  }

  /*
   * Two entry points, one executor:
   *   { return_id } — an approved prepaid return. Behaviour unchanged.
   *   { order_id }  — 093: a prepaid order the customer cancelled. The
   *                   cancellation already wrote the claim row (key
   *                   'ord_<order_id>'), so this call executes it. Because the
   *                   claim exists before this request, a claim left `pending`
   *                   is also the retry path after a crash.
   */
  const parsed = z
    .union([
      z.object({ return_id: z.string().uuid() }),
      z.object({ order_id: z.string().uuid() }),
    ])
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'VALIDATION_ERROR', 'Invalid refund payload', requestId);
  const body = parsed.data;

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

  let paymentRow: { id: string; amount_paise: number; razorpay_payment_id: string | null };
  let amountPaise: number;
  let refundId: string;
  let idempotencyKey: string;
  let orderId: string;
  let previousStatus: string;
  let deduplicated = false;

  if ('order_id' in body) {
    /* ------------------------------------------------------ cancellation --
     * The database owns this decision. `claim_order_refund` refuses a non
     * refund_pending order, refuses a payment with no captured Razorpay id, and
     * returns the existing claim when one is already held.
     */
    orderId = body.order_id;
    const { data: claim, error: claimErr } = await admin.rpc('claim_order_refund', {
      p_order_id: orderId,
    });
    if (claimErr) {
      return fail(409, 'INVALID_STATE', `Refund claim failed: ${claimErr.message}`, requestId);
    }
    const claimRow = claim as {
      refund_id: string;
      payment_id: string;
      amount_paise: number;
      status: string;
      razorpay_payment_id: string | null;
    };
    if (claimRow.status === 'processed') {
      return json({
        ok: true,
        deduplicated: true,
        refund_id: claimRow.refund_id,
        status: 'processed',
        request_id: requestId,
      });
    }
    if (!claimRow.razorpay_payment_id) {
      return fail(409, 'INVALID_STATE', 'Payment has no Razorpay id on record', requestId);
    }
    deduplicated = true;   // the claim existed before this call
    idempotencyKey = `ord_${orderId}`;
    refundId = claimRow.refund_id;
    amountPaise = claimRow.amount_paise;
    previousStatus = 'refund_pending';
    paymentRow = {
      id: claimRow.payment_id,
      amount_paise: claimRow.amount_paise,
      razorpay_payment_id: claimRow.razorpay_payment_id,
    };
  } else {
    const returnId = body.return_id;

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

    // 048 writes 'razorpay_refund'; older rows used 'razorpay'. Both are prepaid.
    const PREPAID_REFUND_MODES = new Set(['razorpay', 'razorpay_refund']);
    if (row.refund_mode === null || !PREPAID_REFUND_MODES.has(row.refund_mode)) {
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
    const returnAmountPaise = row.refund_amount_paise ?? 0;
    if (returnAmountPaise <= 0) {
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

    const returnPayment = payment as { id: string; amount_paise: number; razorpay_payment_id: string | null };
    /*
     * 142: the limit is the REFUNDABLE BALANCE, not the original amount. A
     * payment of ₹500 that already returned ₹300 has ₹200 left; comparing this
     * return against ₹500 would let two 60% returns through. The number comes
     * from the database (pending claims count, failed ones do not), so this
     * check and the refunds-table trigger can never disagree.
     */
    const { data: balanceData, error: balanceError } = await admin.rpc('payment_refundable_paise', {
      p_payment_id: returnPayment.id,
    });
    if (balanceError) {
      return fail(500, 'INTERNAL_ERROR', `Refundable balance lookup failed: ${balanceError.message}`, requestId);
    }
    const refundablePaise = Number(balanceData ?? 0);
    if (refundablePaise <= 0) {
      return fail(
        409,
        'INVALID_STATE',
        'This payment has no refundable balance left (already fully refunded, or still claimed)',
        requestId,
      );
    }
    if (returnAmountPaise > refundablePaise) {
      return fail(
        400,
        'VALIDATION_ERROR',
        `Refund ${inr(returnAmountPaise)} exceeds the refundable balance ${inr(refundablePaise)} of a ${inr(returnPayment.amount_paise ?? 0)} payment`,
        requestId,
      );
    }
    if (!returnPayment.razorpay_payment_id) {
      return fail(409, 'INVALID_STATE', 'Payment has no Razorpay id on record', requestId);
    }

    /* -------------------------------------------------------------- claim --
     * INSERT, not upsert: the unique index is the guard. A duplicate key here
     * means another admin (or a double tap) already claimed this return, and the
     * correct answer is the existing row, not a second API call.
     */
    const returnKey = `ret_${returnId}`;
    let retryFailedClaim = false;
    const { data: claimed, error: claimError } = await admin
      .from('refunds')
      .insert({
        payment_id: returnPayment.id,
        order_id: row.order_id,
        amount_paise: returnAmountPaise,
        reason: `Return ${returnId} — approved refund`,
        /*
         * 'pending', not an invented status. refunds_status_check allows exactly
         * pending | processed | failed, and the webhook moves pending →
         * processed/failed on refund.processed/refund.failed. A claimed row is
         * pending with a null razorpay_refund_id — which is also the marker for
         * "claimed, outcome unknown" if this process dies.
         */
        status: 'pending',
        idempotency_key: returnKey,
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
          .eq('idempotency_key', returnKey)
          .maybeSingle();
        const held = existing as { id: string; razorpay_refund_id: string | null; status: string } | null;
        /*
         * A definitively refused attempt is marked failed and moved no money,
         * so it is retryable: reset the same claim row to pending and fall
         * through to Razorpay with the same idempotency key. Returning
         * "deduplicated" here (the old behaviour) stranded the return forever.
         * A pending/processed claim is a real duplicate and returns as before.
         */
        if (held?.status === 'failed' && held.id) {
          const { error: resetErr } = await admin
            .from('refunds')
            .update({
              status: 'pending',
              razorpay_refund_id: null,
              initiated_by: callerId,
              updated_at: new Date().toISOString(),
            })
            .eq('id', held.id)
            .eq('status', 'failed');
          if (resetErr) {
            return fail(500, 'INTERNAL_ERROR', `Refund claim reset failed: ${resetErr.message}`, requestId);
          }
          retryFailedClaim = true;
          idempotencyKey = returnKey;
          refundId = held.id;
          amountPaise = returnAmountPaise;
          orderId = row.order_id;
          previousStatus = row.status;
          paymentRow = returnPayment;
        } else {
          return json({
            ok: true,
            deduplicated: true,
            refund_id: held?.id ?? null,
            razorpay_refund_id: held?.razorpay_refund_id ?? null,
            status: held?.status ?? 'pending',
            request_id: requestId,
          });
        }
      }
      return fail(500, 'INTERNAL_ERROR', `Refund claim failed: ${claimError.message}`, requestId);
    }

    if (!retryFailedClaim) {
      idempotencyKey = returnKey;
      refundId = (claimed as { id: string }).id;
      amountPaise = returnAmountPaise;
      orderId = row.order_id;
      previousStatus = row.status;
      paymentRow = returnPayment;
    }
  }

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
         * Razorpay's refunds API documents `X-Refund-Idempotency` (the generic
         * `X-Razorpay-Idempotency-Key` belongs to Orders/Payments and is ignored
         * here): "add the header X-Refund-Idempotency to the request and pass an
         * idempotency key against it… safely retry the transaction without risk
         * of double-refund". The header this function used to send was therefore
         * not a lock at all — the DB claim was the only one.
         */
        'X-Refund-Idempotency': idempotencyKey,
      },
      body: JSON.stringify({
        amount: amountPaise,
        speed: 'normal',
        /*
         * Razorpay also treats `receipt` as an idempotency key ("Duplicate
         * receipt found for this refund request"). `ret_<uuid>` and `ord_<uuid>`
         * are exactly 40 characters — the documented maximum.
         */
        receipt: idempotencyKey,
        notes: { order_id: orderId, initiated_by: callerId },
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
      .eq('id', refundId);
    return fail(
      502,
      'PAYMENT_GATEWAY_ERROR',
      `Razorpay did not answer (${e instanceof Error ? e.message : 'network error'}). Claim ${refundId} is held as 'pending' with no refund id — check the Razorpay dashboard before retrying.`,
      requestId,
    );
  }

  const rzpBody = (await rzpResponse.json().catch(() => null)) as
    | { id?: string; status?: string; error?: { description?: string; code?: string } }
    | null;

  if (!rzpResponse.ok || !rzpBody?.id) {
    const description = rzpBody?.error?.description ?? `HTTP ${rzpResponse.status}`;

    /*
     * 409 means "another request with this idempotency key is still being
     * processed" — not a refusal. The claim must stay `pending` so the retry (or
     * the webhook) can resolve it; marking it failed would invite a second,
     * real refund.
     */
    if (rzpResponse.status === 409) {
      await admin
        .from('refunds')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', refundId);
      return fail(
        409,
        'REFUND_IN_PROGRESS',
        `Razorpay still holds an in-flight request for this refund (${description}). Retry in a minute; the claim stays pending.`,
        requestId,
      );
    }

    /* A definite refusal (4xx with an error body) did not move money. */
    const definite = rzpResponse.status >= 400 && rzpResponse.status < 500;
    await admin
      .from('refunds')
      .update({ status: definite ? 'failed' : 'pending', updated_at: new Date().toISOString() })
      .eq('id', refundId);
    return fail(
      502,
      'PAYMENT_GATEWAY_ERROR',
      `Razorpay refused the refund: ${description}`,
      requestId,
    );
  }

  /* ----------------------------------------------------------- record ------ */
  /*
   * A `pending` Razorpay refund has been accepted, not settled. Recording it
   * as processed now would mark the payment/order refunded and post the seller
   * debit before the money moves — and a later refund.failed would be ignored
   * as a replay of a terminal row. Hold it pending with its Razorpay id; the
   * refund.processed webhook runs the same completion below when it settles.
   */
  if (rzpBody.status !== 'processed') {
    if (rzpBody.status === 'pending') {
      const { error: holdErr } = await admin
        .from('refunds')
        .update({
          razorpay_refund_id: rzpBody.id,
          status: 'pending',
          updated_at: new Date().toISOString(),
        })
        .eq('id', refundId);
      if (holdErr) {
        return fail(500, 'INTERNAL_ERROR', `Refund ${rzpBody.id} created at Razorpay but the pending record failed: ${holdErr.message}`, requestId);
      }
      return json({
        ok: true,
        deduplicated,
        refund_id: refundId,
        razorpay_refund_id: rzpBody.id,
        amount_paise: amountPaise,
        status: 'pending',
        request_id: requestId,
      });
    }
    await admin
      .from('refunds')
      .update({ razorpay_refund_id: rzpBody.id, status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', refundId);
    return fail(502, 'PAYMENT_GATEWAY_ERROR', `Razorpay returned refund status '${rzpBody.status ?? 'unknown'}' — recorded as failed`, requestId);
  }

  /*
   * 093: `complete_refund` is the one completion path, shared with the webhook.
   * It marks the refund processed, the payment refunded, the order refunded,
   * closes a 'ret_<uuid>' return, and writes the seller's `refund_debit` in the
   * same transaction. Doing that here with four PostgREST calls could stop half
   * way and leave a paid customer beside a still-credited seller.
   *
   * The money DID move by now. A failure here is reported, not retried by this
   * handler: the claim exists, so a retry collapses to `deduplicated`, and the
   * webhook runs the same call on refund.processed.
   */
  const { error: completeError } = await admin.rpc('complete_refund', {
    p_refund_id: refundId,
    p_razorpay_refund_id: rzpBody.id,
  });
  if (completeError) {
    return fail(
      500,
      'INTERNAL_ERROR',
      `Refund ${rzpBody.id} created at Razorpay but the record failed to update: ${completeError.message}`,
      requestId,
    );
  }

  /*
   * Audit is best-effort here — the refunds row is the authoritative record and
   * it is already written. But the failure is reported in the payload instead
   * of vanishing, because "no audit row" is itself something to chase.
   */
  const { error: auditError } = await admin.from('audit_logs').insert({
    actor_id: callerId,
    actor_role: 'admin',
    action: 'razorpay_refund_initiated',
    entity_type: 'orders',
    entity_id: orderId,
    old_data: { status: previousStatus },
    new_data: { refund_id: rzpBody.id, amount_paise: amountPaise, order_id: orderId },
  });

  return json({
    ok: true,
    deduplicated,
    refund_id: refundId,
    razorpay_refund_id: rzpBody.id,
    amount_paise: amountPaise,
    status: 'processed',
    ...(auditError ? { audit_warning: auditError.message } : {}),
    request_id: requestId,
  });
});
