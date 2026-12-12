// health — the one endpoint an uptime checker can ping.
//
// Why it exists: on launch day the first message is "app nahi chal rahi", and today
// nobody can answer it in under a minute. This returns the three facts that decide the
// answer — is the function runtime alive, is the database answering, and how slow —
// so Uptime Kuma (or curl, or the founder's phone) gets a verdict instead of a guess.
//
// Deployed with --no-verify-jwt on purpose: an uptime monitor has no session, and a
// health check that needs a token is a health check that silently stops working the day
// the token rotates.
//
// It answers GET and HEAD as well as POST, because every monitor defaults to GET and
// most do a HEAD first.
//
// Deliberately absent: version of Postgres, table names, row counts, environment
// values. A public endpoint that describes the system is a reconnaissance endpoint.
// `db: 'down'` is all an attacker learns, and all an operator needs.

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
};

/** 503 when the database is unreachable: a monitor must see a failing status code. */
function respond(body: Record<string, unknown>, init: { status: number; head: boolean }): Response {
  return new Response(init.head ? null : JSON.stringify(body), {
    status: init.status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const head = request.method === 'HEAD';
  const started = Date.now();

  const url = Deno.env.get('SUPABASE_URL')?.trim();
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!url || !key) {
    // Misconfiguration is not "down": say so plainly, so nobody debugs the database
    // when the actual problem is a missing secret.
    return respond(
      { ok: false, service: 'zaff-it', db: 'unconfigured', error: 'missing_env' },
      { status: 503, head },
    );
  }

  // The cheapest question that proves Postgres is answering queries, not just that the
  // connection pool accepted a socket. `head: true` means no rows travel.
  let db: 'up' | 'down' = 'down';
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { error } = await supabase
      .from('stores')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    db = error ? 'down' : 'up';
  } catch {
    db = 'down';
  }

  const latencyMs = Date.now() - started;
  return respond(
    {
      ok: db === 'up',
      service: 'zaff-it',
      db,
      latency_ms: latencyMs,
      checked_at: new Date().toISOString(),
    },
    { status: db === 'up' ? 200 : 503, head },
  );
});
