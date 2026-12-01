// notify-sweep v6 (Wave 26, backlog #10): dispatches PENDING notifications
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
//     accepted; reconcile path re-marks rows whose marker update previously
//     failed, without re-sending

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const MAX_ROWS_PER_SWEEP = 20;
const EXPO_BATCH_SIZE = 100;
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

interface CandidateToken {
  token: string;
  updated_at: string;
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
}

async function persistAccepted(
  admin: ReturnType<typeof createClient>,
  rows: Array<{ notification_id: string; expo_push_token: string }>,
): Promise<boolean> {
  let ok = false;
  for (let attempt = 0; attempt < 2 && !ok; attempt++) {
    const { error } = await admin
      .from('notification_dispatches')
      .upsert(
        rows.map((a) => ({ ...a, status: 'accepted', lease_id: null })),
        { onConflict: 'notification_id,expo_push_token' },
      );
    ok = !error;
  }
  return ok;
}

function isDeviceNotRegistered(ticket: { message?: string; details?: { error?: string } }): boolean {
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
    console.error(JSON.stringify({ expoFetchError: String(err) }));
    return { failed: true };
  }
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

    // 4. fair, starvation-free candidate selection (SQL-side eligibility:
    //    live session + a token neither accepted nor freshly leased)
    const { data: candData, error: candErr } = await admin.rpc(
      'select_sweep_candidates',
      { p_limit: MAX_ROWS_PER_SWEEP },
    );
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
      const { error: markErr } = await admin
        .from('notifications')
        .update({ push_dispatched_at: new Date().toISOString() })
        .eq('id', row.id)
        .is('push_dispatched_at', null);
      if (!markErr) reconciled += 1;
    }

    const deliverable = candidates.deliverable ?? [];
    if (deliverable.length === 0) {
      return jsonOk({
        swept: true,
        pending: 0,
        messages_sent: 0,
        tickets_ok: 0,
        tickets_error: 0,
        completed: 0,
        reconciled,
        retired_tokens: 0,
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
    const { data: acquiredData, error: claimRpcErr } = await admin.rpc(
      'claim_dispatch_pairs',
      { p_pairs: candidatePairs },
    );
    if (claimRpcErr) {
      return jsonError(500, 'INTERNAL_ERROR', 'pair claim failed: ' + claimRpcErr.message);
    }
    const acquired = (acquiredData ?? []) as AcquiredPair[];
    const rowById = new Map(deliverable.map((r) => [r.id, r]));
    const tokenSnapshots = new Map<string, string>();
    for (const row of deliverable) {
      for (const t of row.tokens ?? []) {
        tokenSnapshots.set(t.token, t.updated_at);
      }
    }

    const tasks: DispatchTask[] = acquired.map((a) => {
      const row = rowById.get(a.notification_id);
      return {
        ...a,
        message: {
          to: a.expo_push_token,
          title: row?.title,
          body: row?.body ?? '',
          data: {
            notification_id: a.notification_id,
            kind: row?.kind,
            ...(row?.data ?? {}),
          },
          channelId: 'orders',
          sound: 'default',
        },
      };
    });

    // fair-selection attempt stamp for every deliverable row
    await admin
      .from('notifications')
      .update({ push_last_attempt_at: new Date().toISOString() })
      .in('id', deliverable.map((r) => r.id));

    if (tasks.length === 0) {
      return jsonOk({
        swept: true,
        pending: deliverable.length,
        messages_sent: 0,
        tickets_ok: 0,
        tickets_error: 0,
        completed: 0,
        reconciled,
        retired_tokens: 0,
        ledger_persist_failed: false,
      });
    }

    // 6. send in batches: renew leases → send → isolate failures → checkpoint
    let ticketsOk = 0;
    let ticketsError = 0;
    let expoFailures = 0;
    let retiredTokens = 0;
    let ledgerPersistFailed = false;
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

    const stopAndReleaseRemaining = async (fromIndex: number): Promise<void> => {
      ledgerPersistFailed = true;
      stopFurtherBatches = true;
      const remaining = tasks.slice(fromIndex);
      if (remaining.length > 0) {
        await admin.rpc('release_dispatch_claims', {
          p_releases: remaining.map((t) => ({
            notification_id: t.notification_id,
            expo_push_token: t.expo_push_token,
            lease_id: t.lease_id,
          })),
        });
      }
    };

    const handleTickets = async (
      slice: DispatchTask[],
      tickets: Array<{ status?: string; message?: string; details?: { error?: string } }>,
    ): Promise<boolean> => {
      const okRows: Array<{ notification_id: string; expo_push_token: string }> = [];
      for (let j = 0; j < tickets.length; j++) {
        const pair = slice[j];
        if (tickets[j]?.status === 'ok') {
          ticketsOk += 1;
          okRows.push({
            notification_id: pair.notification_id,
            expo_push_token: pair.expo_push_token,
          });
          delivered.get(pair.notification_id)?.add(pair.expo_push_token);
        } else {
          ticketsError += 1;
          console.error(
            JSON.stringify({ ticketError: tickets[j]?.message?.slice(0, 200) }),
          );
          if (isDeviceNotRegistered(tickets[j] ?? {})) {
            // retire the registration unless it was refreshed/replaced
            const snap = tokenSnapshots.get(pair.expo_push_token);
            const { data: alive } = await admin
              .from('device_tokens')
              .select('id')
              .eq('expo_push_token', pair.expo_push_token)
              .eq('updated_at', snap ?? '')
              .limit(1);
            if (alive && alive.length > 0) {
              await admin
                .from('device_tokens')
                .delete()
                .eq('expo_push_token', pair.expo_push_token)
                .eq('updated_at', snap ?? '');
              retiredTokens += 1;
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
      // durable checkpoint BEFORE the next batch is sent (CR r1)
      const persisted = await persistAccepted(admin, okRows);
      if (!persisted) {
        console.error(JSON.stringify({ ledgerPersistFailed: okRows.length }));
        return false;
      }
      return true;
    };

    for (let i = 0; i < tasks.length && !stopFurtherBatches; i += EXPO_BATCH_SIZE) {
      const slice = tasks.slice(i, i + EXPO_BATCH_SIZE);
      // lease renewal before THIS request: lease covers claim → request end
      await admin.rpc('renew_dispatch_claims', {
        p_leases: slice.map((t) => ({
          notification_id: t.notification_id,
          expo_push_token: t.expo_push_token,
          lease_id: t.lease_id,
        })),
      });

      const { res, failed, status } = await sendExpoBatch(
        projectId,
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
        console.error(JSON.stringify({ expoStatus: status, detail }));
        // mixed-project/invalid-token batch rejection: isolate via singles so
        // valid pairs still proceed (CR r1 CWE-20)
        if (status === 400 && slice.length > 1) {
          let singlesPersisted = true;
          for (const single of slice) {
            const s = await sendExpoBatch(projectId, [single.message]);
            if (s.failed || !s.res!.ok) {
              expoFailures += 1;
              errored.push(single);
              continue;
            }
            const payload = (await s.res!.json().catch(() => null)) as {
              data?: Array<{ status?: string; message?: string; details?: { error?: string } }>;
            } | null;
            const tickets = payload?.data;
            if (!Array.isArray(tickets) || tickets.length !== 1) {
              expoFailures += 1;
              errored.push(single);
              continue;
            }
            const persisted = await handleTickets([single], tickets);
            if (!persisted) {
              singlesPersisted = false;
              break;
            }
          }
          if (!singlesPersisted) {
            await stopAndReleaseRemaining(i + EXPO_BATCH_SIZE);
          }
          continue;
        }
        errored.push(...slice);
        continue;
      }
      const payload = (await res!.json().catch(() => null)) as {
        data?: Array<{ status?: string; message?: string; details?: { error?: string } }>;
      } | null;
      const tickets = payload?.data;
      if (!Array.isArray(tickets) || tickets.length !== slice.length) {
        expoFailures += 1;
        console.error(
          JSON.stringify({ expoTicketShapeMismatch: tickets?.length, expected: slice.length }),
        );
        errored.push(...slice);
        continue;
      }
      const persisted = await handleTickets(slice, tickets);
      if (!persisted) {
        // in-memory acceptance is NOT a durable checkpoint: stop sending
        // further batches this sweep — remaining pairs released lease-safe
        await stopAndReleaseRemaining(i + EXPO_BATCH_SIZE);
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
      pending: deliverable.length,
      messages_sent: tasks.length,
      tickets_ok: ticketsOk,
      tickets_error: ticketsError,
      expo_failures: expoFailures,
      completed,
      reconciled,
      retired_tokens: retiredTokens,
      ledger_persist_failed: ledgerPersistFailed,
    });
  } catch (err) {
    console.error(JSON.stringify({ sweepFatal: String(err) }));
    return jsonError(500, 'INTERNAL_ERROR', 'Sweep failed');
  }
});
