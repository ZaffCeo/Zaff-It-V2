/**
 * razorpay-reconcile — closing the gap between "we think" and "Razorpay says".
 *
 * ── WHY ─────────────────────────────────────────────────────────────────────
 * A webhook is a delivery, not a guarantee. If it never arrives — a deploy
 * window, a rotated secret, Razorpay disabling an endpoint after 24h of non-2xx
 * — the payment stays `created` and the order stays `payment_pending` while the
 * customer's money is gone from their account. Nothing in the system would ever
 * look again. This job does, every 30 minutes (pg_cron from 143 — no new paid
 * service).
 *
 * ── WHAT IT MAY AND MAY NOT DO ──────────────────────────────────────────────
 * READ the provider, WRITE only what the provider proves:
 *   * a captured payment whose order id, amount and currency all match → the
 *     same capture write the webhook performs (monotonic, never over a refund);
 *   * anything ambiguous (no attempts, authorized only, amount mismatch, two
 *     captured payments) → an `audit_logs` row and nothing else. Guessing here
 *     is how an unpaid order becomes "paid" or a paid one becomes revenue twice.
 *
 * It never creates a refund, never captures an `authorized` hold (that is a
 * business decision with a 3-day clock, surfaced for a human), and never touches
 * a payment that is already captured/refunded.
 *
 * ── AUTH ────────────────────────────────────────────────────────────────────
 * Two callers, both server-side:
 *   * the cron job, with `x-reconcile-token` equal to the token in
 *     `ops_payment_reconcile_token` (read from the database, never from env —
 *     one source of truth for the secret);
 *   * an admin JWT, for a manual re-run from the console.
 * Everyone else gets a 401, and the token is never echoed back.
 */
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^3.24.0';
import { amountsMatch, isCollectedStatus, normalizePaymentStatus, terminalStatusFilter } from '../_shared/razorpay.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-reconcile-token',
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

const env = (name: string) => Deno.env.get(name)?.trim() ?? '';

type ProviderPayment = {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  method?: string;
};

type WorkRow = {
  payment_id: string;
  order_id: string;
  razorpay_order_id: string;
  status: string;
  amount_paise: number;
  currency: string;
  created_at: string;
  reason: string;
};

type Outcome =
  | 'captured'
  | 'late_captured'
  | 'awaiting_payment'
  | 'authorized_only'
  | 'no_attempts'
  | 'amount_mismatch'
  | 'already_settled'
  | 'provider_error';

Deno.serve(async (req: Request): Promise<Response> => {
  const requestId = `rec_${crypto.randomUUID().slice(0, 12)}`;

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

  const admin = createClient(supabaseUrl, serviceKey);

  /* ------------------------------------------------------------- auth ---- */
  let actor: { kind: 'cron' } | { kind: 'admin'; id: string } | null = null;

  const tokenHeader = req.headers.get('x-reconcile-token');
  if (tokenHeader) {
    const { data: tokenRow, error: tokenError } = await admin
      .from('ops_payment_reconcile_token')
      .select('token_text')
      .eq('id', 1)
      .maybeSingle();
    if (tokenError) return fail(500, 'INTERNAL_ERROR', `Token lookup failed: ${tokenError.message}`, requestId);
    const expected = (tokenRow as { token_text?: string } | null)?.token_text ?? '';
    /* Constant-time compare: a shared secret is a credential like any other. */
    if (expected && tokenHeader.length === expected.length) {
      let diff = 0;
      for (let i = 0; i < expected.length; i += 1) diff |= tokenHeader.charCodeAt(i) ^ expected.charCodeAt(i);
      if (diff === 0) actor = { kind: 'cron' };
    }
    if (!actor) return fail(401, 'UNAUTHORIZED', 'Invalid reconcile token', requestId);
  } else {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return fail(401, 'UNAUTHORIZED', 'Reconciliation requires the cron token or an admin session', requestId);
    }
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData } = await userClient.auth.getUser();
    if (!authData?.user) return fail(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
    const { data: isAdmin } = await userClient.rpc('is_admin');
    if (isAdmin !== true) return fail(403, 'FORBIDDEN', 'Admin access required', requestId);
    actor = { kind: 'admin', id: authData.user.id };
  }

  const parsed = z
    .object({
      limit: z.number().int().min(1).max(100).optional(),
      dry_run: z.boolean().optional(),
    })
    .strict()
    .safeParse((await req.json().catch(() => ({}))) ?? {});
  if (!parsed.success) return fail(400, 'VALIDATION_ERROR', 'Invalid reconciliation payload', requestId);
  const limit = parsed.data.limit ?? 25;
  const dryRun = parsed.data.dry_run === true;

  /* --------------------------------------------------------- work list ---- */
  const { data: work, error: workError } = await admin.rpc('payments_needing_reconciliation', {
    p_limit: limit,
  });
  if (workError) {
    return fail(500, 'INTERNAL_ERROR', `Reconciliation query failed: ${workError.message}`, requestId);
  }

  const rows = (work ?? []) as WorkRow[];
  const outcomes: Record<Outcome, number> = {
    captured: 0,
    late_captured: 0,
    awaiting_payment: 0,
    authorized_only: 0,
    no_attempts: 0,
    amount_mismatch: 0,
    already_settled: 0,
    provider_error: 0,
  };
  const details: Array<{ payment_id: string; order_id: string; reason: string; outcome: Outcome; note?: string }> = [];

  const basicAuth = `Basic ${btoa(`${rzpKeyId}:${rzpKeySecret}`)}`;
  const nowIso = new Date().toISOString();

  for (const row of rows) {
    let items: ProviderPayment[] = [];
    try {
      const res = await fetch(`${RZP_API}/orders/${encodeURIComponent(row.razorpay_order_id)}/payments`, {
        headers: { Authorization: basicAuth },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        outcomes.provider_error += 1;
        await admin.from('audit_logs').insert({
          actor_id: null,
          actor_role: 'system',
          action: 'payment_reconciliation_provider_error',
          entity_type: 'payments',
          entity_id: row.payment_id,
          new_data: {
            order_id: row.order_id,
            razorpay_order_id: row.razorpay_order_id,
            http_status: res.status,
            request_id: requestId,
            dry_run: dryRun,
          },
        });
        details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'provider_error' });
        continue;
      }
      const payload = (await res.json().catch(() => null)) as { items?: ProviderPayment[] } | null;
      items = Array.isArray(payload?.items) ? payload!.items! : [];
    } catch (e) {
      outcomes.provider_error += 1;
      await admin.from('audit_logs').insert({
        actor_id: null,
        actor_role: 'system',
        action: 'payment_reconciliation_provider_error',
        entity_type: 'payments',
        entity_id: row.payment_id,
        new_data: {
          order_id: row.order_id,
          error: e instanceof Error ? e.message : 'network error',
          request_id: requestId,
          dry_run: dryRun,
        },
      });
      details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'provider_error' });
      continue;
    }

    const capturedItems = items.filter((i) => isCollectedStatus(i.status));

    if (row.status === 'captured') {
      /* Only the missing provider id can be fixed here — the money is already ours. */
      const match = capturedItems.find(
        (i) => amountsMatch({ amountPaise: row.amount_paise, currency: row.currency }, { amount: i.amount, currency: i.currency }).ok,
      );
      if (!match?.id) {
        outcomes.already_settled += 1;
        details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'already_settled' });
        continue;
      }
      if (!dryRun) {
        await admin
          .from('payments')
          .update({ razorpay_payment_id: match.id, verified_at: nowIso, updated_at: nowIso })
          .eq('id', row.payment_id)
          .is('razorpay_payment_id', null);
      }
      outcomes.captured += 1;
      details.push({
        payment_id: row.payment_id,
        order_id: row.order_id,
        reason: row.reason,
        outcome: 'captured',
        note: 'provider payment id backfilled',
      });
      continue;
    }

    if (capturedItems.length === 0) {
      const anyFailed = items.some((i) => normalizePaymentStatus(i.status) === 'failed');
      const anyAuthorized = items.some((i) => normalizePaymentStatus(i.status) === 'authorized');
      const outcome: Outcome = anyAuthorized ? 'authorized_only' : anyFailed ? 'awaiting_payment' : 'no_attempts';
      outcomes[outcome] += 1;
      details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome });
      continue;
    }

    if (capturedItems.length > 1) {
      /* Money arrived twice for one order. Never auto-pick; a human refunds one. */
      outcomes.amount_mismatch += 1;
      await admin.from('audit_logs').insert({
        actor_id: null,
        actor_role: 'system',
        action: 'payment_reconciliation_duplicate_captures',
        entity_type: 'payments',
        entity_id: row.payment_id,
        new_data: {
          order_id: row.order_id,
          razorpay_order_id: row.razorpay_order_id,
          captured_ids: capturedItems.map((i) => i.id ?? null),
          request_id: requestId,
          dry_run: dryRun,
        },
      });
      details.push({
        payment_id: row.payment_id,
        order_id: row.order_id,
        reason: row.reason,
        outcome: 'amount_mismatch',
        note: 'multiple captured payments for one order',
      });
      continue;
    }

    const providerPayment = capturedItems[0];
    const amounts = amountsMatch(
      { amountPaise: row.amount_paise, currency: row.currency },
      { amount: providerPayment.amount, currency: providerPayment.currency },
    );
    if (!amounts.ok) {
      outcomes.amount_mismatch += 1;
      await admin.from('audit_logs').insert({
        actor_id: null,
        actor_role: 'system',
        action: 'payment_reconciliation_mismatch',
        entity_type: 'payments',
        entity_id: row.payment_id,
        new_data: {
          order_id: row.order_id,
          razorpay_order_id: row.razorpay_order_id,
          razorpay_payment_id: providerPayment.id ?? null,
          reason: amounts.reason,
          detail: amounts.detail,
          request_id: requestId,
          dry_run: dryRun,
        },
      });
      details.push({
        payment_id: row.payment_id,
        order_id: row.order_id,
        reason: row.reason,
        outcome: 'amount_mismatch',
        note: amounts.detail,
      });
      continue;
    }

    if (dryRun) {
      outcomes.captured += 1;
      details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'captured', note: 'dry run' });
      continue;
    }

    // A capture that lands after the order expired/cancelled is refund money,
    // not revenue: move it to refund_pending and claim it, exactly like the
    // webhook's late-capture branch. Leaving it `captured` on a cancelled
    // order strands it — claim_order_refund requires refund_pending.
    const { data: orderBefore } = await admin
      .from('orders')
      .select('status')
      .eq('id', row.order_id)
      .maybeSingle();
    const orderStatusBefore = (orderBefore as { status?: string } | null)?.status ?? 'unknown';

    if (orderStatusBefore === 'cancelled') {
      const { error: latePayErr } = await admin
        .from('payments')
        .update({
          razorpay_payment_id: providerPayment.id ?? null,
          status: 'refund_pending',
          verified_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', row.payment_id)
        .not('status', 'in', terminalStatusFilter())
        .neq('status', 'refund_pending');
      if (latePayErr) {
        outcomes.provider_error += 1;
        details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'provider_error', note: latePayErr.message });
        continue;
      }
      await admin
        .from('orders')
        .update({ status: 'refund_pending', updated_at: nowIso })
        .eq('id', row.order_id)
        .eq('status', 'cancelled');
      const { error: claimErr } = await admin.rpc('claim_order_refund', { p_order_id: row.order_id });
      if (claimErr) {
        outcomes.provider_error += 1;
        details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'provider_error', note: claimErr.message });
        continue;
      }
      outcomes.late_captured += 1;
      details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'late_captured', note: 'cancelled order — refund claimed' });
      await admin.from('audit_logs').insert({
        actor_id: actor.kind === 'admin' ? actor.id : null,
        actor_role: actor.kind === 'admin' ? 'admin' : 'system',
        action: 'payment_reconciled_capture',
        entity_type: 'payments',
        entity_id: row.payment_id,
        old_data: { status: row.status },
        new_data: {
          status: 'refund_pending',
          order_id: row.order_id,
          razorpay_payment_id: providerPayment.id ?? null,
          amount_paise: row.amount_paise,
          currency: row.currency,
          late_capture: true,
          request_id: requestId,
        },
      });
      continue;
    }

    /*
     * The same monotonic capture the webhook performs. The guard is what makes
     * a race with a (late) real webhook harmless: whichever lands second is a
     * no-op, and a refunded payment is never revived.
     */
    const { error: captureError } = await admin
      .from('payments')
      .update({
        razorpay_payment_id: providerPayment.id ?? null,
        status: 'captured',
        verified_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', row.payment_id)
      .not('status', 'in', terminalStatusFilter())
      .neq('status', 'refund_pending');
    if (captureError) {
      outcomes.provider_error += 1;
      details.push({
        payment_id: row.payment_id,
        order_id: row.order_id,
        reason: row.reason,
        outcome: 'provider_error',
        note: captureError.message,
      });
      continue;
    }

    const { data: placedRows } = await admin
      .from('orders')
      .update({ status: 'placed', placed_at: nowIso, updated_at: nowIso })
      .eq('id', row.order_id)
      .in('status', ['created', 'payment_pending'])
      .select('id');

    const late = !placedRows || placedRows.length === 0;
    if (late) {
      const { data: cur } = await admin.from('orders').select('status').eq('id', row.order_id).maybeSingle();
      await admin
        .from('payments')
        .update({
          webhook_payload: {
            late_capture_reconciliation: true,
            reconciled_at: nowIso,
            order_status_at_capture: (cur as { status?: string } | null)?.status ?? 'unknown',
            request_id: requestId,
          },
          updated_at: nowIso,
        })
        .eq('id', row.payment_id);
      outcomes.late_captured += 1;
      details.push({
        payment_id: row.payment_id,
        order_id: row.order_id,
        reason: row.reason,
        outcome: 'late_captured',
        note: (cur as { status?: string } | null)?.status ?? 'unknown',
      });
    } else {
      outcomes.captured += 1;
      details.push({ payment_id: row.payment_id, order_id: row.order_id, reason: row.reason, outcome: 'captured' });
    }

    await admin.from('audit_logs').insert({
      actor_id: actor.kind === 'admin' ? actor.id : null,
      actor_role: actor.kind === 'admin' ? 'admin' : 'system',
      action: 'payment_reconciled_capture',
      entity_type: 'payments',
      entity_id: row.payment_id,
      old_data: { status: row.status },
      new_data: {
        status: 'captured',
        order_id: row.order_id,
        razorpay_payment_id: providerPayment.id ?? null,
        amount_paise: row.amount_paise,
        currency: row.currency,
        late_capture: late,
        request_id: requestId,
      },
    });
  }

  /* One row per run: the audit trail of the job itself, not just its effects. */
  await admin.from('audit_logs').insert({
    actor_id: actor.kind === 'admin' ? actor.id : null,
    actor_role: actor.kind === 'admin' ? 'admin' : 'system',
    action: 'payment_reconciliation_run',
    entity_type: 'payments',
    entity_id: null,
    new_data: {
      considered: rows.length,
      outcomes,
      dry_run: dryRun,
      request_id: requestId,
    },
  });

  return json({
    ok: true,
    request_id: requestId,
    dry_run: dryRun,
    considered: rows.length,
    outcomes,
    details,
  });
});
