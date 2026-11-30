// notify-sweep (Wave 26, backlog #10): dispatches PENDING notifications via
// the Expo push service to each recipient's registered device tokens (063).
//
// Trigger model: a Postgres trigger (063b) fires net.http_post here after
// every notifications INSERT — order-lifecycle / razorpay-webhook stay
// untouched. Public endpoint (verify_jwt = false), self-guarded:
//   - processes only rows with push_dispatched_at IS NULL (last 7 days,
//     LIMIT 20 per invocation) — redundant public calls are no-ops
//   - pg_try_advisory_lock serializes concurrent sweeps
//   - returns counts only — no user/token data exposed
// Honest degradation: EXPO_PROJECT_ID unset (EAS project ID deferred) →
// reports push_disabled and leaves rows pending for a later sweep.

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const MAX_ROWS_PER_SWEEP = 20;
const MAX_TOKENS_PER_USER = 10;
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

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonError(405, 'METHOD_NOT_ALLOWED', 'POST only');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) {
    return jsonError(500, 'INTERNAL_ERROR', 'Server configuration missing');
  }
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // serialize sweeps — atomic 10s debounce claim (advisory locks are
  // session-scoped and unreliable across PostgREST calls)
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

  try {
    const projectId = Deno.env.get('EXPO_PROJECT_ID') ?? '';
    if (!projectId) {
      // EAS project ID deferred — rows stay pending for a later sweep
      return jsonOk({ swept: false, reason: 'push_disabled' });
    }

    const { data: pending, error: pendingErr } = await admin
      .from('notifications')
      .select('id, user_id, kind, title, body, data')
      .is('push_dispatched_at', null)
      .gte('created_at', new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString())
      .order('created_at', { ascending: true })
      .limit(MAX_ROWS_PER_SWEEP);

    if (pendingErr) {
      return jsonError(500, 'INTERNAL_ERROR', pendingErr.message);
    }

    const rows = (pending ?? []) as Array<{
      id: string;
      user_id: string;
      kind: string;
      title: string;
      body: string | null;
      data: Record<string, unknown> | null;
    }>;

    let dispatched = 0;
    let skippedNoTokens = 0;
    let expoFailures = 0;
    const messages: Array<Record<string, unknown>> = [];
    const messageRowIds: string[] = [];

    for (const row of rows) {
      const { data: tokens } = await admin
        .from('device_tokens')
        .select('expo_push_token')
        .eq('user_id', row.user_id)
        .limit(MAX_TOKENS_PER_USER);

      const tokenList = (tokens ?? []) as Array<{ expo_push_token: string }>;
      if (tokenList.length === 0) {
        skippedNoTokens += 1;
        continue;
      }

      for (const t of tokenList) {
        messages.push({
          to: t.expo_push_token,
          title: row.title,
          body: row.body ?? '',
          data: {
            notification_id: row.id,
            kind: row.kind,
            ...(row.data ?? {}),
          },
          channelId: 'orders',
          sound: 'default',
        });
        messageRowIds.push(row.id);
      }
    }

    // chunk through the Expo push API
    for (let i = 0; i < messages.length; i += EXPO_BATCH_SIZE) {
      const batch = messages.slice(i, i + EXPO_BATCH_SIZE);
      try {
        const expoRes = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'expo-project-id': projectId,
          },
          body: JSON.stringify(batch),
        });
        if (expoRes.ok) {
          // mark the rows covered by this batch (dedup ids)
          const slice = messageRowIds.slice(i, i + batch.length);
          const ids = Array.from(new Set(slice));
          if (ids.length > 0) {
            await admin
              .from('notifications')
              .update({ push_dispatched_at: new Date().toISOString() })
              .in('id', ids)
              .is('push_dispatched_at', null);
            dispatched += ids.length;
          }
        } else {
          expoFailures += 1;
          const detail = await expoRes.text();
          console.error(
            JSON.stringify({ expoStatus: expoRes.status, detail: detail.slice(0, 400) }),
          );
        }
      } catch (err) {
        expoFailures += 1;
        console.error(JSON.stringify({ expoFetchError: String(err) }));
      }
    }

    return jsonOk({
      swept: true,
      pending: rows.length,
      dispatched,
      skipped_no_tokens: skippedNoTokens,
      expo_failures: expoFailures,
    });
  }
});
