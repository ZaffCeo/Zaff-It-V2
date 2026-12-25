// notify-sweep v9 (Wave 26, backlog #10): dispatches PENDING notifications
// via the Expo push service to each recipient's registered device tokens.
//
// Security: public endpoint (verify_jwt = false — scoped shared secret
// `Authorization: Bearer $NOTIFY_SWEEP_SECRET` verified BEFORE any work; the
// secret lives in edge env + private schema only). Listed in the repo's
// --no-verify-jwt exception set alongside razorpay-webhook/catalog-ingest;
// functions:deploy carries the matching flag.
//
// Correctness (CR rounds 1–3 + PR #82 round):
//   - selection via select_sweep_candidates RPC: eligibility (live user
//     session + a token neither accepted nor freshly leased) applied in SQL
//     BEFORE the row limit — token-less rows can never starve the queue;
//     signed-out users are never selected (session-liveness server-side)
//   - claim_dispatch_pairs revalidates token→notification ownership at claim
//     time and returns a per-claim lease_id (lease generation)
//   - every provider request runs within a lease that is RENEWED before each
//     batch (lease > 60s request deadline, valid claim→request-end)
//   - accepted tickets are checkpointed to the ledger BEFORE the next batch
//     is sent; a twice-failing checkpoint stops further sends and releases
//     the remaining leases
//   - DeviceNotRegistered tickets retire that registration (guarded by the
//     token's updated_at snapshot — refreshed/replaced tokens survive);
//     transient errors stay retryable
//   - a whole-batch 400 falls back to single-message sends, isolating
//     incompatible (e.g. mixed-project) tokens so valid pairs proceed
//   - errored releases are generation-matched (release_dispatch_claims) —
//     a slow sweep can never delete a newer sweep's reclaimed lease
//   - failed debounce writes return HTTP 500 (sweep_in_progress only for a
//     successful claim attempt that matched no rows)
//   - a notification completes only when EVERY reachable token is durably
//     accepted; ONE atomic finalizer (finalize_push_delivery) rechecks
//     CURRENT registrations for both completion and reconcile paths, so a
//     token registered mid-sweep keeps the marker unset
//   - acceptance checkpoints are lease-generation gated (checkpoint_dispatch):
//     a former lease holder can never overwrite a newer holder's row
//   - sends happen only for pairs whose lease renewal actually succeeded; a
//     renewal RPC failure skips the batch
//   - sweep-wide time budget stops fallback singles and later batches before
//     the hosted-function timeout
//   - Expo receipts are correlated via persisted ticket IDs (version-guarded
//     DeviceNotRegistered retirement); the pass runs EVERY sweep (even with
//     zero dispatch work), oldest-first with a 24h terminal state so expired
//     receipts can never block the queue

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

import { batchesByProject } from '../_shared/pushBatches.ts';
import { pushRouting } from '../_shared/pushChannels.ts';
import { createLogger } from '../_shared/log.ts';

/* Module-level: these lines are about a background job or a helper, not one
 * request, so they share the isolate's id instead of inventing one per line. */
const log = createLogger({ fn: 'notify-sweep' });

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const MAX_ROWS_PER_SWEEP = 20;
const EXPO_BATCH_SIZE = 100;
const EXPO_REQUEST_DEADLINE_MS = 60 * 1000;
const RECONCILE_LIMIT_PER_SWEEP = 10;
// sweep-wide time budget (hosted function timeout is ~150s on the free plan):
// fallback singles and later batches stop before the budget is exhausted
const SWEEP_BUDGET_MS = 140 * 1000;
const MIN_REMAINING_FOR_SEND_MS = 70 * 1000;
// Expo removes receipts after 24 hours — older unchecked tickets are terminal
const EXPO_RECEIPT_WINDOW_MS = 24 * 60 * 60 * 1000;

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

// S-7: constant-time secret comparison (same shape as razorpay-webhook) —
// `a !== b` leaks the first divergent byte by timing.
function secretsEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

function jsonError(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

interface CandidateToken {
  token: string;
  updated_at: string;
  /** EAS project the token registered with (160); null = legacy row. */
  project_id?: string | null;
}

interface CandidateRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  tokens: CandidateToken[];
}

interface AcquiredPair {
  notification_id: string;
  expo_push_token: string;
  lease_id: string;
}

interface DispatchTask extends AcquiredPair {
  message: Record<string, unknown>;
  /** Project this token must be sent to; null falls back to EXPO_PROJECT_ID. */
  project_id: string | null;
}

interface CheckpointPair {
  notification_id: string;
  expo_push_token: string;
  lease_id: string;
  expo_ticket_id?: string;
  sent_token_updated_at?: string;
}

/**
 * Lease-generation-gated acceptance (CR r2): only the sweep whose lease still
 * owns the pair can mark it accepted; a pair reclaimed by another sweep comes
 * back as 'lost' and is NOT counted as delivered by this holder.
 */
/** Narrow RPC surface (CI deno check): the concrete SupabaseClient generic
 * infers `undefined` for dynamic RPC names — the helper only needs this. */
interface SweeperRpc {
  rpc(
    fn: 'checkpoint_dispatch',
    args: { p_pairs: Array<Record<string, unknown>> },
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  rpc(
    fn: 'renew_dispatch_claims',
    args: { p_leases: Array<Record<string, unknown>> },
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  rpc(
    fn: 'release_dispatch_claims',
    args: { p_releases: Array<Record<string, unknown>> },
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

function withTimeout<T>(p: PromiseLike<T>, ms: number, onTimeout: () => T): PromiseLike<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(onTimeout()), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(onTimeout());
      },
    );
  });
}

async function checkpointDispatch(
  admin: SweeperRpc,
  rows: CheckpointPair[],
): Promise<{ accepted: Set<string>; lostCount: number } | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await admin.rpc('checkpoint_dispatch', {
      p_pairs: rows.map((r) => ({
        notification_id: r.notification_id,
        expo_push_token: r.expo_push_token,
        lease_id: r.lease_id,
        expo_ticket_id: r.expo_ticket_id ?? null,
        sent_token_updated_at: r.sent_token_updated_at ?? null,
      })),
    });
    if (error) continue;
    const res = (data ?? {}) as {
      accepted: Array<{ notification_id: string; expo_push_token: string }>;
      lost: Array<{ notification_id: string; expo_push_token: string }>;
    };
    const accepted = new Set(
      (res.accepted ?? []).map((a) => `${a.notification_id}|${a.expo_push_token}`),
    );
    return { accepted, lostCount: (res.lost ?? []).length };
  }
  return null; // RPC failed twice — caller must stop sending further batches
}

function isDeviceNotRegistered(ticket: {
  message?: string;
  details?: { error?: string };
}): boolean {
  return (
    ticket.details?.error === 'DeviceNotRegistered' ||
    (ticket.message ?? '').includes('DeviceNotRegistered')
  );
}

async function sendExpoBatch(
  projectId: string,
  messages: Array<Record<string, unknown>>,
): Promise<{ res?: Response; failed: boolean; status?: number; detail?: string }> {
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'expo-project-id': projectId,
      },
      body: JSON.stringify(messages),
      // bounded deadline — each lease is renewed right before its batch, so
      // the lease always covers claim → this request's end
      signal: AbortSignal.timeout(EXPO_REQUEST_DEADLINE_MS),
    });
    return { res, failed: false, status: res.status };
  } catch (err) {
    log.error('expo fetch failed', { err: String(err) });
    return { failed: true };
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const sweepStart = Date.now();
  try {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method !== 'POST') {
      return jsonError(405, 'METHOD_NOT_ALLOWED', 'POST only');
    }

    // 1. scoped credential check — BEFORE any claim or data access.
    // S-7: constant-time comparison (same helper shape as razorpay-webhook);
    // `bearer !== sweepSecret` leaked the first divergent byte by timing.
    const sweepSecret = Deno.env.get('NOTIFY_SWEEP_SECRET') ?? '';
    const authHeader = req.headers.get('Authorization') ?? '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : '';
    if (!sweepSecret || !secretsEqual(bearer, sweepSecret)) {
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
      return jsonOk({ swept: false, reason: 'push_disabled' });
    }

    // 3. serialize sweeps — atomic 10s debounce claim
    const cutoff = new Date(Date.now() - 10 * 1000).toISOString();
    const { data: claimed, error: claimErr } = await admin
      .from('notify_sweep_state')
      .update({ last_run: new Date().toISOString() })
      .eq('id', 1)
      .lt('last_run', cutoff)
      .select('id');
    // a DB failure must surface as an error, not as a benign skip (CR r1)
    if (claimErr) {
      return jsonError(500, 'INTERNAL_ERROR', 'debounce claim failed: ' + claimErr.message);
    }
    if (!claimed || claimed.length === 0) {
      return jsonOk({ swept: false, reason: 'sweep_in_progress' });
    }

    let retiredTokens = 0;
    // receipt processing (CR r1/r2/r3): runs EVERY sweep — rotating cursor
    // (063l) so missing receipts can never permanently occupy the window,
    // deadline-bounded per row, 24h terminal state, version-guarded
    // retirement with confirmed-delete counting, DB-error-aware marking
    const RECEIPT_WINDOW = 100;
    const runReceiptPass = async (): Promise<void> => {
      if (Date.now() - sweepStart > SWEEP_BUDGET_MS - MIN_REMAINING_FOR_SEND_MS) return;
      const { data: curRow } = await admin
        .from('notify_sweep_state')
        .select('receipt_cursor')
        .eq('id', 1)
        .limit(1);
      const cursor = Math.max(0, Number((curRow ?? [])[0]?.receipt_cursor ?? 0));
      const { count: totalUnchecked, error: cntErr } = await admin
        .from('notification_dispatches')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'accepted')
        .not('expo_ticket_id', 'is', null)
        .is('receipt_checked_at', null);
      if (cntErr || totalUnchecked === null || totalUnchecked === 0) return;
      const safeOffset = totalUnchecked > 0 ? cursor % totalUnchecked : 0;
      const { data: receiptRows, error: recSelErr } = await admin
        .from('notification_dispatches')
        .select('expo_ticket_id, expo_push_token, sent_token_updated_at, dispatched_at')
        .eq('status', 'accepted')
        .not('expo_ticket_id', 'is', null)
        .is('receipt_checked_at', null)
        .order('dispatched_at', { ascending: true })
        .range(safeOffset, safeOffset + RECEIPT_WINDOW - 1);
      if (recSelErr) return;
      // advance the rotating cursor so the next sweep reaches newer tickets
      const nextCursor =
        totalUnchecked <= RECEIPT_WINDOW ? 0 : (safeOffset + RECEIPT_WINDOW) % totalUnchecked;
      await admin.from('notify_sweep_state').update({ receipt_cursor: nextCursor }).eq('id', 1);
      const recRows = (receiptRows ?? []) as Array<{
        expo_ticket_id: string;
        expo_push_token: string;
        sent_token_updated_at: string | null;
        dispatched_at: string;
      }>;
      if (recRows.length === 0) return;
      try {
        const recRes = await fetch(EXPO_RECEIPTS_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ids: recRows.map((r) => r.expo_ticket_id) }),
          signal: AbortSignal.timeout(30 * 1000),
        });
        if (!recRes.ok) return;
        const recPayload = (await recRes.json().catch(() => null)) as {
          data?: Record<
            string,
            { id?: string; status?: string; message?: string; details?: { error?: string } }
          >;
        } | null;
        const receipts = recPayload?.data ?? {};
        for (const r of recRows) {
          // deadline-bound each receipt row: remaining DB updates must fit
          // the sweep budget with dispatch headroom (CR r1)
          if (Date.now() - sweepStart > SWEEP_BUDGET_MS - MIN_REMAINING_FOR_SEND_MS) break;
          const rec = receipts[r.expo_ticket_id];
          if (!rec) {
            // missing receipt: Expo keeps them 24h — older than that is
            // terminal, newer stays unchecked for a later pass (CR r3)
            const age = Date.now() - new Date(r.dispatched_at).getTime();
            if (age > EXPO_RECEIPT_WINDOW_MS) {
              await admin
                .from('notification_dispatches')
                .update({ receipt_checked_at: new Date().toISOString() })
                .eq('expo_ticket_id', r.expo_ticket_id)
                .is('receipt_checked_at', null);
            }
            continue;
          }
          if (rec.status === 'error' && isDeviceNotRegistered(rec)) {
            // retire the registration only if unchanged since the send
            const { data: alive, error: aliveErr } = await admin
              .from('device_tokens')
              .select('id')
              .eq('expo_push_token', r.expo_push_token)
              .eq('updated_at', r.sent_token_updated_at ?? '')
              .limit(1);
            if (aliveErr) continue; // DB error: leave unchecked — retryable
            if (alive && alive.length > 0) {
              const { data: deleted, error: delErr } = await admin
                .from('device_tokens')
                .delete()
                .eq('expo_push_token', r.expo_push_token)
                .eq('updated_at', r.sent_token_updated_at ?? '')
                .select('id');
              if (delErr) continue; // DB error: leave unchecked — retryable
              if (deleted && deleted.length > 0) retiredTokens += 1;
              // zero matches = registration changed since send: complete normally
            }
          }
          await admin
            .from('notification_dispatches')
            .update({ receipt_checked_at: new Date().toISOString() })
            .eq('expo_ticket_id', r.expo_ticket_id)
            .is('receipt_checked_at', null);
        }
      } catch (err) {
        log.error('receipt pass failed', { err: String(err) });
      }
    };

    // 4. fair, starvation-free candidate selection (SQL-side eligibility:
    //    live session + a token neither accepted nor freshly leased)
    const { data: candData, error: candErr } = await admin.rpc('select_sweep_candidates', {
      p_limit: MAX_ROWS_PER_SWEEP,
    });
    if (candErr) {
      return jsonError(500, 'INTERNAL_ERROR', 'candidate selection failed: ' + candErr.message);
    }
    const candidates = (candData ?? {}) as {
      deliverable: CandidateRow[];
      reconcile: Array<{ id: string }>;
    };

    // 4a. reconcile: every reachable token durably accepted but the marker
    //     never set — retry the marker WITHOUT re-sending
    let reconciled = 0;
    for (const row of candidates.reconcile ?? []) {
      if (reconciled >= RECONCILE_LIMIT_PER_SWEEP) break;
      const { data: done } = await admin.rpc('finalize_push_delivery', {
        p_notification_id: row.id,
      });
      if (done === true) reconciled += 1;
    }

    const deliverable = candidates.deliverable ?? [];

    // 4b. receipt pass runs EVERY sweep — independent of dispatch work (CR r3)
    await runReceiptPass();

    if (deliverable.length === 0) {
      return jsonOk({
        swept: true,
        pending: 0,
        messages_sent: 0,
        tickets_ok: 0,
        tickets_error: 0,
        completed: 0,
        reconciled,
        retired_tokens: retiredTokens,
        ledger_persist_failed: false,
      });
    }

    // 5. atomic claim with ownership revalidation — only acquired pairs send
    const candidatePairs = deliverable.flatMap((row) =>
      (row.tokens ?? []).map((t) => ({
        notification_id: row.id,
        expo_push_token: t.token,
      })),
    );
    const { data: acquiredData, error: claimRpcErr } = await admin.rpc('claim_dispatch_pairs', {
      p_pairs: candidatePairs,
    });
    if (claimRpcErr) {
      return jsonError(500, 'INTERNAL_ERROR', 'pair claim failed: ' + claimRpcErr.message);
    }
    const acquired = (acquiredData ?? []) as AcquiredPair[];
    const rowById = new Map(deliverable.map((r) => [r.id, r]));
    const tokenSnapshots = new Map<string, string>();
    const tokenProjects = new Map<string, string | null>();
    for (const row of deliverable) {
      for (const t of row.tokens ?? []) {
        tokenSnapshots.set(t.token, t.updated_at);
        tokenProjects.set(t.token, t.project_id ?? null);
      }
    }

    let tasks: DispatchTask[] = acquired.map((a) => {
      const row = rowById.get(a.notification_id);
      /* Android picks the sound from the channel, not from the message, and a
       * channel is immutable once a device has it — so the routing decision is
       * made once, here, from the row's own kind and event. */
      const routing = pushRouting(row?.kind, row?.data);
      return {
        ...a,
        project_id: tokenProjects.get(a.expo_push_token) ?? null,
        message: {
          to: a.expo_push_token,
          title: row?.title,
          body: row?.body ?? '',
          data: {
            notification_id: a.notification_id,
            kind: row?.kind,
            ...(row?.data ?? {}),
          },
          channelId: routing.channelId,
          sound: routing.sound,
        },
      };
    });

    // fair-selection attempt stamp for every deliverable row
    await admin
      .from('notifications')
      .update({ push_last_attempt_at: new Date().toISOString() })
      .in(
        'id',
        deliverable.map((r) => r.id),
      );

    /*
     * Expo rejects a batch that mixes projects, so the sweep sends one project
     * at a time (160). `tasks` is re-ordered to the batched order: every
     * release/stop path below addresses it by index, and an index that does not
     * match the batch boundaries would release the wrong leases.
     */
    const batches = batchesByProject(tasks, projectId, EXPO_BATCH_SIZE);
    const batchEnds: number[] = [];
    for (const batch of batches) {
      batchEnds.push(batch.tasks.length + (batchEnds.at(-1) ?? 0));
    }
    tasks = batches.flatMap((batch) => batch.tasks);

    if (tasks.length === 0) {
      return jsonOk({
        swept: true,
        pending: deliverable.length,
        messages_sent: 0,
        tickets_ok: 0,
        tickets_error: 0,
        completed: 0,
        reconciled,
        retired_tokens: retiredTokens,
        ledger_persist_failed: false,
      });
    }

    // 6. send in batches: renew leases → send → isolate failures → checkpoint
    let ticketsOk = 0;
    let ticketsError = 0;
    let expoFailures = 0;
    let ledgerPersistFailed = false;
    let budgetStopped = false;
    let renewalFailed = false;
    let messagesSent = 0;
    let stopFurtherBatches = false;
    const errored: AcquiredPair[] = [];

    // seed per-row delivered sets with durably-accepted ledger rows from
    // earlier sweeps, so completion sees the full accepted picture
    const delivered = new Map<string, Set<string>>();
    for (const row of deliverable) delivered.set(row.id, new Set());
    const { data: ledgerSeed, error: ledgerSeedErr } = await admin
      .from('notification_dispatches')
      .select('notification_id, expo_push_token, status')
      .in(
        'notification_id',
        deliverable.map((r) => r.id),
      );
    if (!ledgerSeedErr) {
      for (const l of (ledgerSeed ?? []) as Array<{
        notification_id: string;
        expo_push_token: string;
        status: string;
      }>) {
        if (l.status === 'accepted') {
          delivered.get(l.notification_id)?.add(l.expo_push_token);
        }
      }
    }

    const releasePairs = async (pairs: AcquiredPair[]): Promise<void> => {
      if (pairs.length > 0) {
        await admin.rpc('release_dispatch_claims', {
          p_releases: pairs.map((t) => ({
            notification_id: t.notification_id,
            expo_push_token: t.expo_push_token,
            lease_id: t.lease_id,
          })),
        });
      }
    };
    // checkpoint-failure stop: durable checkpoints incomplete → skip completion
    const stopAndReleaseRemaining = async (fromIndex: number): Promise<void> => {
      ledgerPersistFailed = true;
      stopFurtherBatches = true;
      await releasePairs(tasks.slice(fromIndex));
    };
    // budget/renewal stop: NOT a checkpoint failure — report separately
    const releaseRemaining = async (fromIndex: number): Promise<void> => {
      stopFurtherBatches = true;
      await releasePairs(tasks.slice(fromIndex));
    };

    const handleTickets = async (
      slice: DispatchTask[],
      tickets: Array<{
        id?: string;
        status?: string;
        message?: string;
        details?: { error?: string };
      }>,
    ): Promise<boolean> => {
      const okRows: CheckpointPair[] = [];
      for (let j = 0; j < tickets.length; j++) {
        const pair = slice[j];
        if (tickets[j]?.status === 'ok') {
          ticketsOk += 1;
          okRows.push({
            notification_id: pair.notification_id,
            expo_push_token: pair.expo_push_token,
            lease_id: pair.lease_id,
            expo_ticket_id: tickets[j]?.id,
            sent_token_updated_at: tokenSnapshots.get(pair.expo_push_token),
          });
        } else {
          ticketsError += 1;
          log.error('ticket rejected', { detail: tickets[j]?.message?.slice(0, 200) });
          if (isDeviceNotRegistered(tickets[j] ?? {})) {
            // retire the registration unless it was refreshed/replaced;
            // count ONLY rows the versioned delete actually removed (CR r1)
            const snap = tokenSnapshots.get(pair.expo_push_token);
            const { data: alive, error: aliveErr } = await admin
              .from('device_tokens')
              .select('id')
              .eq('expo_push_token', pair.expo_push_token)
              .eq('updated_at', snap ?? '')
              .limit(1);
            if (!aliveErr && alive && alive.length > 0) {
              const { data: deleted, error: delErr } = await admin
                .from('device_tokens')
                .delete()
                .eq('expo_push_token', pair.expo_push_token)
                .eq('updated_at', snap ?? '')
                .select('id');
              if (!delErr && deleted && deleted.length > 0) retiredTokens += 1;
            }
            await admin
              .from('notification_dispatches')
              .delete()
              .eq('notification_id', pair.notification_id)
              .eq('expo_push_token', pair.expo_push_token)
              .eq('status', 'in_flight')
              .eq('lease_id', pair.lease_id);
          } else {
            errored.push(pair);
          }
        }
      }
      if (okRows.length === 0) return true;
      // durable checkpoint BEFORE the next batch is sent — generation-gated
      const result = await checkpointDispatch(admin, okRows);
      if (!result) {
        log.error('ledger checkpoint failed', { rows: okRows.length });
        return false;
      }
      for (const key of result.accepted) {
        const [nid, tok] = key.split('|');
        delivered.get(nid)?.add(tok);
      }
      if (result.lostCount > 0) {
        log.error('checkpoints lost to reclaim', { count: result.lostCount });
      }
      return true;
    };

    for (let bi = 0; bi < batches.length && !stopFurtherBatches; bi++) {
      const batch = batches[bi];
      const batchStart = bi === 0 ? 0 : batchEnds[bi - 1];
      const batchEnd = batchEnds[bi];
      // sweep-wide budget: stop before the hosted-function timeout, release
      // everything that has not started (generation-matched)
      if (Date.now() - sweepStart > SWEEP_BUDGET_MS - MIN_REMAINING_FOR_SEND_MS) {
        budgetStopped = true;
        await releaseRemaining(batchStart);
        break;
      }
      let slice = batch.tasks;
      // lease renewal before THIS request: lease covers claim → request end;
      // ONLY pairs whose renewal actually succeeded may be sent (CR r2) —
      // ownership/session-reassigned pairs drop out (063j/063k). The RPC is
      // deadline-bounded so admission + renewal + provider deadline always
      // fit inside the sweep budget (CR r1)
      const { data: renewedData, error: renewErr } = await withTimeout(
        admin.rpc('renew_dispatch_claims', {
          p_leases: slice.map((t) => ({
            notification_id: t.notification_id,
            expo_push_token: t.expo_push_token,
            lease_id: t.lease_id,
          })),
        }) as PromiseLike<{ data: unknown; error: { message: string } | null }>,
        15 * 1000,
        () => ({ data: null, error: { message: 'renewal deadline exceeded' } }),
      );
      if (renewErr) {
        // renewal failed: do not send the batch — release THIS and later
        // slices generation-matched (safe even if the renewal committed but
        // its response was lost) and report it (CR r1)
        renewalFailed = true;
        log.error('lease renewal failed', { detail: renewErr.message.slice(0, 200) });
        await releaseRemaining(batchStart);
        break;
      }
      const renewedKeys = new Set(
        ((renewedData ?? []) as Array<{ notification_id: string; expo_push_token: string }>).map(
          (r) => `${r.notification_id}|${r.expo_push_token}`,
        ),
      );
      const dropped = slice.filter(
        (t) => !renewedKeys.has(`${t.notification_id}|${t.expo_push_token}`),
      );
      if (dropped.length > 0) {
        log.error('leases reclaimed before send', { count: dropped.length });
      }
      slice = slice.filter((t) => renewedKeys.has(`${t.notification_id}|${t.expo_push_token}`));
      if (slice.length === 0) continue;
      // recheck AFTER renewal: admission + renewal must both fit the budget
      // before any provider request starts (CR r1)
      if (Date.now() - sweepStart > SWEEP_BUDGET_MS - MIN_REMAINING_FOR_SEND_MS) {
        budgetStopped = true;
        await releaseRemaining(batchStart);
        break;
      }
      messagesSent += slice.length;

      const { res, failed, status } = await sendExpoBatch(
        batch.projectId,
        slice.map((t) => t.message),
      );

      if (failed) {
        expoFailures += 1;
        errored.push(...slice);
        continue;
      }
      if (!res!.ok) {
        expoFailures += 1;
        const detail = (await res!.text().catch(() => '')).slice(0, 400);
        log.error('expo send failed', { status, detail });
        // mixed-project/invalid-token batch rejection: isolate via singles so
        // valid pairs still proceed (CR r1 CWE-20)
        if (status === 400 && slice.length > 1) {
          let stopState: 'budget' | 'checkpoint' | null = null;
          let stopSingleIdx = -1;
          for (let si = 0; si < slice.length; si++) {
            // sweep-wide budget applies to fallback singles too (CR r2)
            if (Date.now() - sweepStart > SWEEP_BUDGET_MS - MIN_REMAINING_FOR_SEND_MS) {
              stopState = 'budget';
              stopSingleIdx = si;
              break;
            }
            const single = slice[si];
            // ownership/session recheck right before EACH fallback send
            // (cached task — CR r1 CWE-367): a dropped pair is errored, not sent
            const { data: singleRenewed, error: singleRenewErr } = await withTimeout(
              admin.rpc('renew_dispatch_claims', {
                p_leases: [
                  {
                    notification_id: single.notification_id,
                    expo_push_token: single.expo_push_token,
                    lease_id: single.lease_id,
                  },
                ],
              }) as PromiseLike<{ data: unknown; error: { message: string } | null }>,
              10 * 1000,
              () => ({ data: null, error: { message: 'renewal deadline exceeded' } }),
            );
            const singleOk =
              !singleRenewErr &&
              ((singleRenewed ?? []) as Array<{ notification_id: string }>).length > 0;
            if (!singleOk) {
              renewalFailed = true;
              errored.push(single);
              continue;
            }
            messagesSent += 1;
            const s = await sendExpoBatch(batch.projectId, [single.message]);
            if (s.failed || !s.res!.ok) {
              expoFailures += 1;
              errored.push(single);
              continue;
            }
            const payload = (await s.res!.json().catch(() => null)) as {
              data?: Array<{
                id?: string;
                status?: string;
                message?: string;
                details?: { error?: string };
              }>;
            } | null;
            const tickets = payload?.data;
            if (!Array.isArray(tickets) || tickets.length !== 1) {
              expoFailures += 1;
              errored.push(single);
              continue;
            }
            const persisted = await handleTickets([single], tickets);
            if (!persisted) {
              stopState = 'checkpoint';
              stopSingleIdx = si;
              break;
            }
          }
          if (stopState !== null) {
            // budget stop ≠ checkpoint failure: report separately (CR r1)
            if (stopState === 'budget') budgetStopped = true;
            else ledgerPersistFailed = true;
            stopFurtherBatches = true;
            // identity-based release (CR r3): budget-stop releases the CURRENT
            // single too (nothing sent); checkpoint-stop releases from the
            // NEXT single (its lease belongs to the checkpoint outcome) —
            // plus every later batch
            const unsent =
              stopState === 'budget' ? slice.slice(stopSingleIdx) : slice.slice(stopSingleIdx + 1);
            await releasePairs([...unsent, ...tasks.slice(batchEnd)]);
          }
          continue;
        }
        errored.push(...slice);
        continue;
      }
      const payload = (await res!.json().catch(() => null)) as {
        data?: Array<{
          id?: string;
          status?: string;
          message?: string;
          details?: { error?: string };
        }>;
      } | null;
      const tickets = payload?.data;
      if (!Array.isArray(tickets) || tickets.length !== slice.length) {
        expoFailures += 1;
        log.error('expo ticket shape mismatch', {
          tickets: tickets?.length,
          expected: slice.length,
        });
        errored.push(...slice);
        continue;
      }
      const persisted = await handleTickets(slice, tickets);
      if (!persisted) {
        // in-memory acceptance is NOT a durable checkpoint: stop sending
        // further batches this sweep — remaining pairs released lease-safe
        await stopAndReleaseRemaining(batchEnd);
      }
    }

    // 7. release failed/rejected claims — generation-matched (CR r1)
    if (errored.length > 0) {
      await admin.rpc('release_dispatch_claims', {
        p_releases: errored.map((t) => ({
          notification_id: t.notification_id,
          expo_push_token: t.expo_push_token,
          lease_id: t.lease_id,
        })),
      });
    }

    // 8. complete a notification only when EVERY reachable token is durably
    //    accepted — rejected pairs stay retryable, marker stays unset
    let completed = 0;
    if (!ledgerPersistFailed) {
      for (const row of deliverable) {
        const allTokens = (row.tokens ?? []).map((t) => t.token);
        if (allTokens.length === 0) continue;
        const got = delivered.get(row.id) ?? new Set<string>();
        if (allTokens.every((t) => got.has(t))) {
          // authoritative atomic finalizer: rechecks CURRENT registrations —
          // a token registered after selection keeps the marker unset (CR r2)
          const { data: done } = await admin.rpc('finalize_push_delivery', {
            p_notification_id: row.id,
          });
          if (done === true) completed += 1;
        }
      }
    }

    return jsonOk({
      swept: true,
      pending: deliverable.length,
      messages_sent: messagesSent,
      tickets_ok: ticketsOk,
      tickets_error: ticketsError,
      expo_failures: expoFailures,
      completed,
      reconciled,
      retired_tokens: retiredTokens,
      ledger_persist_failed: ledgerPersistFailed,
      budget_stopped: budgetStopped,
      renewal_failed: renewalFailed,
    });
  } catch (err) {
    log.error('sweep failed', { err: String(err) });
    return jsonError(500, 'INTERNAL_ERROR', 'Sweep failed');
  }
});
