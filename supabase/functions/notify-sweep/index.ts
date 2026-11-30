// notify-sweep v3 (Wave 26, backlog #10): dispatches PENDING notifications
// via the Expo push service to each recipient's registered device tokens.
//
// Security (CWE-306 fix, CR round-1): public endpoint (verify_jwt = false —
// same exemption class as razorpay-webhook) with a scoped shared secret:
// callers MUST send `Authorization: Bearer $NOTIFY_SWEEP_SECRET`, verified
// BEFORE the debounce claim and before any service-role read. The trigger
// (063c) and the cron kick read the same secret from the private schema
// (never exposed to clients); the value lives in edge-function env + private
// schema only — never in git.
//
// Correctness (CR round-1):
//   - per-token ledger `notification_dispatches` → idempotency per device,
//     not per notification; re-sweeps only resend to devices not yet
//     accepted
//   - Expo per-message tickets are parsed; a notification is marked
//     push_dispatched_at ONLY when every eligible token's ticket is 'ok';
//     rejected devices stay retryable within the 7-day window
//   - selection runs the token-eligibility filter BEFORE the row limit, so
//     rows without any eligible token can never starve the queue; they stay
//     pending and retryable (a later token registration revives them)
//   - per-minute cron kick (`notify-sweep-kick`, 063c) drains rows that the
//     10s debounce rejected, plus any backlog beyond one batch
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

    // 4. select eligible rows: pending (7-day window), ordered oldest first,
    //    filtered to rows that still have at least one token not yet
    //    ledgered — eligibility filter runs BEFORE the row limit
    const selected: PendingRow[] = [];
    const eligibleByRow = new Map<string, string[]>();
    const ledgeredByRow = new Map<string, Set<string>>();
    const tokensAllByRow = new Map<string, string[]>();

    for (let page = 0; page < MAX_PENDING_PAGES && selected.length < MAX_ROWS_PER_SWEEP; page++) {
      const { data: pending, error: pendingErr } = await admin
        .from('notifications')
        .select('id, user_id, kind, title, body, data')
        .is('push_dispatched_at', null)
        .gte(
          'created_at',
          new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
        )
        .order('created_at', { ascending: true })
        .range(page * PENDING_PAGE_SIZE, (page + 1) * PENDING_PAGE_SIZE - 1);
      if (pendingErr) {
        return jsonError(500, 'INTERNAL_ERROR', pendingErr.message);
      }
      const rows = (pending ?? []) as PendingRow[];
      if (rows.length === 0) break;

      const rowIds = rows.map((r) => r.id);
      const userIds = Array.from(new Set(rows.map((r) => r.user_id)));

      const [{ data: ledgerRows }, { data: tokenRows }] = await Promise.all([
        admin
          .from('notification_dispatches')
          .select('notification_id, expo_push_token')
          .in('notification_id', rowIds),
        admin
          .from('device_tokens')
          .select('user_id, expo_push_token')
          .in('user_id', userIds)
          .order('updated_at', { ascending: false }),
      ]);

      const tokensByUser = new Map<string, string[]>();
      for (const t of (tokenRows ?? []) as Array<{
        user_id: string;
        expo_push_token: string;
      }>) {
        const list = tokensByUser.get(t.user_id) ?? [];
        if (list.length < MAX_TOKENS_PER_USER) list.push(t.expo_push_token);
        tokensByUser.set(t.user_id, list);
      }
      const ledgerByNotif = new Map<string, Set<string>>();
      for (const l of (ledgerRows ?? []) as Array<{
        notification_id: string;
        expo_push_token: string;
      }>) {
        const set = ledgerByNotif.get(l.notification_id) ?? new Set<string>();
        set.add(l.expo_push_token);
        ledgerByNotif.set(l.notification_id, set);
      }

      for (const row of rows) {
        if (selected.length >= MAX_ROWS_PER_SWEEP) break;
        const already = ledgerByNotif.get(row.id) ?? new Set<string>();
        const eligible = (tokensByUser.get(row.user_id) ?? []).filter(
          (t) => !already.has(t),
        );
        if (eligible.length === 0) continue; // no deliverable token: stays
        // pending and retryable, but never blocks the queue
        selected.push(row);
        eligibleByRow.set(row.id, eligible);
        ledgeredByRow.set(row.id, already);
        tokensAllByRow.set(
          row.id,
          tokensByUser.get(row.user_id) ?? [],
        );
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
      });
    }

    // 5. build per-device messages
    const tasks: DispatchTask[] = [];
    for (const row of selected) {
      for (const token of eligibleByRow.get(row.id) ?? []) {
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

    // 6. send in Expo batches; parse per-message tickets
    let ticketsOk = 0;
    let ticketsError = 0;
    let expoFailures = 0;
    const accepted: Array<{ notification_id: string; expo_push_token: string }> = [];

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
          }
        }
      } catch (err) {
        expoFailures += 1;
        console.error(JSON.stringify({ expoFetchError: String(err) }));
      }
    }

    // 7. ledger accepted devices (PK dedup → per-token idempotency)
    if (accepted.length > 0) {
      await admin
        .from('notification_dispatches')
        .upsert(accepted, { onConflict: 'notification_id,expo_push_token' });
    }

    // 8. complete a notification only when EVERY token it can reach is
    //    ledgered (previously accepted ∪ accepted this sweep) — anything
    //    rejected stays retryable and the marker stays unset
    let completed = 0;
    for (const row of selected) {
      const allTokens = tokensAllByRow.get(row.id) ?? [];
      if (allTokens.length === 0) continue;
      const delivered = new Set(ledgeredByRow.get(row.id) ?? []);
      for (const a of accepted) {
        if (a.notification_id === row.id) delivered.add(a.expo_push_token);
      }
      const fullyDelivered = allTokens.every((t) => delivered.has(t));
      if (fullyDelivered) {
        const { error: markErr } = await admin
          .from('notifications')
          .update({ push_dispatched_at: new Date().toISOString() })
          .eq('id', row.id)
          .is('push_dispatched_at', null);
        if (!markErr) completed += 1;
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
    });
  } catch (err) {
    console.error(JSON.stringify({ sweepFatal: String(err) }));
    return jsonError(500, 'INTERNAL_ERROR', 'Sweep failed');
  }
});
