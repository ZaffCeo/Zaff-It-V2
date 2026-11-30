// notify-sweep v5 (Wave 26, backlog #10): dispatches PENDING notifications
// via the Expo push service to each recipient's registered device tokens.
//
// Atomic pair claiming (CR round-3): dispatch pairs are acquired through
// `claim_dispatch_pairs` (063e) — a conditional per-pair write that never
// flips an 'accepted' checkpoint and never steals a fresh in_flight lease;
// messages are built ONLY from pairs the call returns, and each Expo fetch
// carries a 60s deadline (lease is 120s — lease > deadline, consistent).
// via the Expo push service to each recipient's registered device tokens.
//
// Security (CR round-1): public endpoint (verify_jwt = false — same exemption
// class as razorpay-webhook) with a scoped shared secret: callers MUST send
// `Authorization: Bearer $NOTIFY_SWEEP_SECRET`, verified BEFORE the debounce
// claim and before any service-role read. The trigger (063c) and the cron
// kick read the same secret from the private schema (never exposed to
// clients); the value lives in edge-function env + private schema only.
//
// Correctness (CR rounds 1–3):
//   - per-token ledger `notification_dispatches` with status: pairs are
//     atomically claimed 'in_flight' via 063e RPC before the provider call
//     and become 'accepted' only on an ok Expo ticket — overlapping sweeps
//     cannot double-send (rounds 2–3); stale in_flight (>2 min, crashed
//     sweep) is reclaimable
//   - a failed ledger read aborts the sweep instead of dispatching on an
//     empty ledger (round-2)
//   - fair selection: notifications.push_last_attempt_at (063d) orders
//     never-attempted rows first, so repeatedly-rejected rows cannot
//     monopolize sweeps (round-2)
//   - accepted-ticket persistence is checked; completion marking is skipped
//     when the durable ledger write fails (round-2)
//   - fully-accepted rows whose marker update previously failed are
//     reconciled (marker retried) without re-sending (round-2)
//   - eligibility filter runs BEFORE the row limit, so token-less rows
//     never starve the queue; they stay pending and retryable
//   - per-minute cron kick (`notify-sweep-kick`, 063c, owner-only EXECUTE)
//     drains rows the 10s debounce rejected, plus backlog beyond one batch
//
// Honest degradation: EXPO_PROJECT_ID unset (EAS project ID deferred) →
// reports push_disabled and leaves rows pending for a later sweep.

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const MAX_ROWS_PER_SWEEP = 20;
const MAX_TOKENS_PER_USER = 10;
const MAX_PENDING_PAGES = 5;
const PENDING_PAGE_SIZE = 100;
const EXPO_BATCH_SIZE = 100;
const IN_FLIGHT_FRESH_MS = 2 * 60 * 1000;
// provider deadline must stay SHORTER than the in_flight lease (120s) so a
// claimed pair is never reclaimable while its request is still active
const EXPO_REQUEST_DEADLINE_MS = 60 * 1000;
const RECONCILE_LIMIT_PER_SWEEP = 10;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonOk(body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function jsonError(status: number, code: string, message: string): Response {
  return new Response(
    JSON.stringify({ error: { code, message } }),
    { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
  );
}

interface PendingRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
}

interface LedgerRow {
  notification_id: string;
  expo_push_token: string;
  status: string;
  dispatched_at: string;
}

interface DispatchTask {
  notificationId: string;
  token: string;
  message: Record<string, unknown>;
}

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method !== 'POST') {
      return jsonError(405, 'METHOD_NOT_ALLOWED', 'POST only');
    }

    // 1. scoped credential check — BEFORE any claim or data access
    const sweepSecret = Deno.env.get('NOTIFY_SWEEP_SECRET') ?? '';
    const authHeader = req.headers.get('Authorization') ?? '';
    const bearer = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : '';
    if (!sweepSecret || bearer !== sweepSecret) {
      return jsonError(401, 'UNAUTHORIZED', 'Missing or invalid sweep credential');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceKey) {
      return jsonError(500, 'INTERNAL_ERROR', 'Server configuration missing');
    }
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    // 2. honest gate first: without an EAS project we cannot dispatch
    const projectId = Deno.env.get('EXPO_PROJECT_ID') ?? '';
    if (!projectId) {
      // EAS project ID deferred — rows stay pending for a later sweep
      return jsonOk({ swept: false, reason: 'push_disabled' });
    }

    // 3. serialize sweeps — atomic 10s debounce claim (advisory locks are
    //    session-scoped and unreliable across PostgREST calls)
    const cutoff = new Date(Date.now() - 10 * 1000).toISOString();
    const { data: claimed, error: claimErr } = await admin
      .from('notify_sweep_state')
      .update({ last_run: new Date().toISOString() })
      .eq('id', 1)
      .lt('last_run', cutoff)
      .select('id');
    if (claimErr || !claimed || claimed.length === 0) {
      return jsonOk({ swept: false, reason: 'sweep_in_progress' });
    }

    // 4. select rows with fair ordering: never-attempted rows first, then
    //    oldest; eligibility (≥1 token not excluded by the ledger) is
    //    applied BEFORE the row limit so token-less rows can't starve
    //    the queue
    const selected: PendingRow[] = [];
    const eligibleByRow = new Map<string, string[]>();
    const ledgeredByRow = new Map<string, Map<string, LedgerRow>>();
    const tokensAllByRow = new Map<string, string[]>();
    let reconciled = 0;

    for (let page = 0; page < MAX_PENDING_PAGES && selected.length < MAX_ROWS_PER_SWEEP; page++) {
      const { data: pending, error: pendingErr } = await admin
        .from('notifications')
        .select('id, user_id, kind, title, body, data')
        .is('push_dispatched_at', null)
        .gte(
          'created_at',
          new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
        )
        .order('push_last_attempt_at', { ascending: true, nullsFirst: true })
        .order('created_at', { ascending: true })
        .range(page * PENDING_PAGE_SIZE, (page + 1) * PENDING_PAGE_SIZE - 1);
      if (pendingErr) {
        return jsonError(500, 'INTERNAL_ERROR', pendingErr.message);
      }
      const rows = (pending ?? []) as PendingRow[];
      if (rows.length === 0) break;

      const rowIds = rows.map((r) => r.id);
      const userIds = Array.from(new Set(rows.map((r) => r.user_id)));

      const [{ data: ledgerRows, error: ledgerErr }, { data: tokenRows, error: tokenErr }] =
        await Promise.all([
          admin
            .from('notification_dispatches')
            .select('notification_id, expo_push_token, status, dispatched_at')
            .in('notification_id', rowIds),
          admin
            .from('device_tokens')
            .select('user_id, expo_push_token')
            .in('user_id', userIds)
            .order('updated_at', { ascending: false }),
        ]);

      // a failed ledger read must stop the sweep — dispatching on an empty
      // ledger would duplicate already-accepted deliveries (round-2)
      if (ledgerErr) {
        return jsonError(500, 'INTERNAL_ERROR', 'ledger read failed: ' + ledgerErr.message);
      }
      if (tokenErr) {
        return jsonError(500, 'INTERNAL_ERROR', 'token read failed: ' + tokenErr.message);
      }

      const tokensByUser = new Map<string, string[]>();
      for (const t of (tokenRows ?? []) as Array<{
        user_id: string;
        expo_push_token: string;
      }>) {
        const list = tokensByUser.get(t.user_id) ?? [];
        if (list.length < MAX_TOKENS_PER_USER) list.push(t.expo_push_token);
        tokensByUser.set(t.user_id, list);
      }
      const ledgerByNotif = new Map<string, Map<string, LedgerRow>>();
      for (const l of (ledgerRows ?? []) as LedgerRow[]) {
        const map = ledgerByNotif.get(l.notification_id) ?? new Map<string, LedgerRow>();
        map.set(l.expo_push_token, l);
        ledgerByNotif.set(l.notification_id, map);
      }

      for (const row of rows) {
        const allTokens = tokensByUser.get(row.user_id) ?? [];
        const ledger = ledgerByNotif.get(row.id) ?? new Map<string, LedgerRow>();

        // reconcile: every reachable token durably accepted but the marker
        // never set (previous marker update failed) — retry the marker
        // without re-sending (round-2)
        const allAccepted =
          allTokens.length > 0 &&
          allTokens.every((t) => ledger.get(t)?.status === 'accepted');
        if (allAccepted && reconciled < RECONCILE_LIMIT_PER_SWEEP) {
          const { error: markErr } = await admin
            .from('notifications')
            .update({ push_dispatched_at: new Date().toISOString() })
            .eq('id', row.id)
            .is('push_dispatched_at', null);
          if (!markErr) reconciled += 1;
          continue;
        }

        if (selected.length >= MAX_ROWS_PER_SWEEP) continue;

        // exclusion: accepted tokens always; fresh in_flight tokens too
        // (another sweep owns that send) — stale in_flight is reclaimed
        const nowMs = Date.now();
        const excluded = new Set<string>();
        for (const [t, l] of ledger) {
          if (l.status === 'accepted') excluded.add(t);
          else if (
            l.status === 'in_flight' &&
            nowMs - new Date(l.dispatched_at).getTime() < IN_FLIGHT_FRESH_MS
          ) {
            excluded.add(t);
          }
        }
        const eligible = allTokens.filter((t) => !excluded.has(t));
        if (eligible.length === 0) continue; // nothing deliverable: stays
        // pending and retryable, but never blocks the queue

        selected.push(row);
        eligibleByRow.set(row.id, eligible);
        ledgeredByRow.set(row.id, ledger);
        tokensAllByRow.set(row.id, allTokens);
      }
    }

    if (selected.length === 0) {
      return jsonOk({
        swept: true,
        pending: 0,
        messages_sent: 0,
        tickets_ok: 0,
        tickets_error: 0,
        completed: 0,
        reconciled,
        ledger_persist_failed: false,
      });
    }

    // 5. atomic claim BEFORE the provider call (round-3): claim_dispatch_pairs
    //    (063e) acquires each pair conditionally — never flips 'accepted',
    //    never steals a fresh in_flight lease, reclaims stale leases — and
    //    returns ONLY the pairs this sweep owns
    const candidatePairs = selected.flatMap((row) =>
      (eligibleByRow.get(row.id) ?? []).map((token) => ({
        notification_id: row.id,
        expo_push_token: token,
      })),
    );
    const { data: acquiredData, error: claimErrRpc } = await admin.rpc(
      'claim_dispatch_pairs',
      { p_pairs: candidatePairs },
    );
    if (claimErrRpc) {
      return jsonError(
        500,
        'INTERNAL_ERROR',
        'pair claim failed: ' + claimErrRpc.message,
      );
    }
    const acquired = (acquiredData ?? []) as Array<{
      notification_id: string;
      expo_push_token: string;
    }>;
    const acquiredByRow = new Map<string, string[]>();
    for (const a of acquired) {
      const list = acquiredByRow.get(a.notification_id) ?? [];
      list.push(a.expo_push_token);
      acquiredByRow.set(a.notification_id, list);
    }

    // fair-selection attempt stamp for every selected row
    await admin
      .from('notifications')
      .update({ push_last_attempt_at: new Date().toISOString() })
      .in(
        'id',
        selected.map((r) => r.id),
      );

    // 6. build per-device messages — ONLY from acquired pairs
    const tasks: DispatchTask[] = [];
    for (const row of selected) {
      for (const token of acquiredByRow.get(row.id) ?? []) {
        tasks.push({
          notificationId: row.id,
          token,
          message: {
            to: token,
            title: row.title,
            body: row.body ?? '',
            data: {
              notification_id: row.id,
              kind: row.kind,
              ...(row.data ?? {}),
            },
            channelId: 'orders',
            sound: 'default',
          },
        });
      }
    }

    if (tasks.length === 0) {
      // every candidate pair is owned by another live sweep
      return jsonOk({
        swept: true,
        pending: selected.length,
        messages_sent: 0,
        tickets_ok: 0,
        tickets_error: 0,
        completed: 0,
        reconciled,
        ledger_persist_failed: false,
      });
    }

    // 7. send in Expo batches; parse per-message tickets
    let ticketsOk = 0;
    let ticketsError = 0;
    let expoFailures = 0;
    const accepted: Array<{ notification_id: string; expo_push_token: string }> = [];
    const errored: Array<{ notification_id: string; expo_push_token: string }> = [];

    for (let i = 0; i < tasks.length; i += EXPO_BATCH_SIZE) {
      const slice = tasks.slice(i, i + EXPO_BATCH_SIZE);
      try {
        const expoRes = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'expo-project-id': projectId,
          },
          body: JSON.stringify(slice.map((t) => t.message)),
          // bounded deadline (< the 120s in_flight lease): a claimed pair
          // cannot be reclaimed while its provider request is still active
          signal: AbortSignal.timeout(EXPO_REQUEST_DEADLINE_MS),
        });
        if (!expoRes.ok) {
          expoFailures += 1;
          const detail = await expoRes.text();
          console.error(
            JSON.stringify({
              expoStatus: expoRes.status,
              detail: detail.slice(0, 400),
            }),
          );
          errored.push(...slice.map((t) => ({ notification_id: t.notificationId, expo_push_token: t.token })));
          continue; // whole batch retryable on next sweep
        }
        const payload = (await expoRes.json().catch(() => null)) as {
          data?: Array<{ status?: string; message?: string }>;
        } | null;
        const tickets = payload?.data;
        if (!Array.isArray(tickets) || tickets.length !== slice.length) {
          // malformed/unexpected response: treat as batch failure, retryable
          expoFailures += 1;
          console.error(
            JSON.stringify({ expoTicketShapeMismatch: tickets?.length, expected: slice.length }),
          );
          errored.push(...slice.map((t) => ({ notification_id: t.notificationId, expo_push_token: t.token })));
          continue;
        }
        for (let j = 0; j < tickets.length; j++) {
          if (tickets[j]?.status === 'ok') {
            ticketsOk += 1;
            accepted.push({
              notification_id: slice[j].notificationId,
              expo_push_token: slice[j].token,
            });
          } else {
            ticketsError += 1;
            console.error(
              JSON.stringify({
                ticketError: tickets[j]?.message?.slice(0, 200),
              }),
            );
            errored.push({
              notification_id: slice[j].notificationId,
              expo_push_token: slice[j].token,
            });
          }
        }
      } catch (err) {
        expoFailures += 1;
        console.error(JSON.stringify({ expoFetchError: String(err) }));
        errored.push(...slice.map((t) => ({ notification_id: t.notificationId, expo_push_token: t.token })));
      }
    }

    // 8. persist outcomes: accepted tickets → 'accepted' (durable checkpoint
    //    with one retry — round-2); rejected/failed → release 'in_flight'
    let ledgerPersistFailed = false;
    if (accepted.length > 0) {
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok; attempt++) {
        const { error } = await admin
          .from('notification_dispatches')
          .upsert(
            accepted.map((a) => ({ ...a, status: 'accepted' })),
            { onConflict: 'notification_id,expo_push_token' },
          );
        ok = !error;
      }
      // in-memory acceptance is NOT proof of a durable checkpoint — if the
      // ledger write keeps failing, skip completion marking this sweep
      ledgerPersistFailed = !ok;
    }
    if (errored.length > 0) {
      // release the claims on rejected/failed pairs so the next sweep can
      // retry them (delete in_flight; accepted rows keep their checkpoint)
      for (const e of errored) {
        await admin
          .from('notification_dispatches')
          .delete()
          .eq('notification_id', e.notification_id)
          .eq('expo_push_token', e.expo_push_token)
          .eq('status', 'in_flight');
      }
    }

    // 9. complete a notification only when EVERY reachable token is durably
    //    accepted — rejected pairs stay retryable, marker stays unset
    let completed = 0;
    if (!ledgerPersistFailed) {
      for (const row of selected) {
        const allTokens = tokensAllByRow.get(row.id) ?? [];
        if (allTokens.length === 0) continue;
        const ledger = ledgeredByRow.get(row.id) ?? new Map<string, LedgerRow>();
        const delivered = new Set<string>();
        for (const [t, l] of ledger) {
          if (l.status === 'accepted') delivered.add(t);
        }
        for (const a of accepted) {
          if (a.notification_id === row.id) delivered.add(a.expo_push_token);
        }
        if (allTokens.every((t) => delivered.has(t))) {
          const { error: markErr } = await admin
            .from('notifications')
            .update({ push_dispatched_at: new Date().toISOString() })
            .eq('id', row.id)
            .is('push_dispatched_at', null);
          if (!markErr) completed += 1;
        }
      }
    }

    return jsonOk({
      swept: true,
      pending: selected.length,
      messages_sent: tasks.length,
      tickets_ok: ticketsOk,
      tickets_error: ticketsError,
      expo_failures: expoFailures,
      completed,
      reconciled,
      ledger_persist_failed: ledgerPersistFailed,
    });
  } catch (err) {
    console.error(JSON.stringify({ sweepFatal: String(err) }));
    return jsonError(500, 'INTERNAL_ERROR', 'Sweep failed');
  }
});
