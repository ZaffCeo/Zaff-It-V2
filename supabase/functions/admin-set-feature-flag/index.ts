/**
 * admin-set-feature-flag — the write path for the kill switch.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * `set_zone_feature_flag` is granted to `service_role` only, on purpose: a
 * customer's phone must never be able to turn a payment method off for a town.
 * But that left no way to flip a switch from a console without opening the SQL
 * editor, and the migration's own promise — "every change is audited" — needs a
 * caller that carries the operator's identity.
 *
 * This endpoint is that caller, and it is deliberately tiny: authenticate the
 * caller, prove they are an admin, validate the shape, call the one function that
 * owns the write. All the rules (precedence, absence-means-on, audit trigger) stay
 * in SQL, where 125 and 126 already prove them.
 *
 * ── THE TWO THINGS IT MUST NOT DO ───────────────────────────────────────────
 *   * Trust a role claim from the request. The gate reads `user_roles`, the same
 *     table the assistant and the RPCs use, because an approved admin has a row
 *     there and nothing in the JWT.
 *   * Accept a flag name the app cannot honour. Unknown names are rejected here
 *     with the known list, so a typo in a console is an error rather than a
 *     silently inert row.
 *
 * Request  : POST { flag, enabled, zoneId?, note? }
 *            `enabled: null` (with a zoneId) CLEARS the zone override, so the zone
 *            follows the platform switch again. Without this a zone override is a
 *            one-way door — see clear_zone_feature_flag() in migration 126.
 * Response : { ok: true, flag, enabled, scope, zoneId }
 */
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^3.24.0';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/**
 * The flags the app can honour.
 *
 * Kept in step with `apps/mobile/src/core/flags/flagNames.ts`; the test that reads
 * both files fails when they drift, because a switch the app cannot honour is a
 * row that changes nothing.
 */
const KNOWN_FLAGS = [
  'payments.cod',
  'zaffy.chat',
  'orders.substitutions',
  'catalog.flash_sales',
] as const;

const Body = z.object({
  flag: z.string().trim().min(3).max(64),
  /* null = remove the zone override (inherit the platform switch again). */
  enabled: z.boolean().nullable(),
  zoneId: z.string().uuid().nullish(),
  note: z.string().trim().max(200).nullish(),
});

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

Deno.serve(async (req: Request): Promise<Response> => {
  const requestId = `req_${crypto.randomUUID().slice(0, 12)}`;

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return fail(405, 'VALIDATION_ERROR', 'Method not allowed', requestId);

  const supabaseUrl = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = env('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return fail(500, 'INTERNAL_ERROR', 'Server configuration missing', requestId);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return fail(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header', requestId);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData?.user) {
    return fail(401, 'UNAUTHORIZED', 'Invalid or expired Supabase JWT', requestId);
  }
  const callerId = authData.user.id;

  const { data: roles, error: roleError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', callerId)
    .eq('is_active', true);
  if (roleError) {
    return fail(500, 'INTERNAL_ERROR', `Role lookup failed: ${roleError.message}`, requestId);
  }
  if (!(roles ?? []).some((row: { role?: string }) => row.role === 'admin')) {
    return fail(403, 'FORBIDDEN', 'Admin access required', requestId);
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail(400, 'VALIDATION_ERROR', 'Invalid flag payload', requestId);
  }
  const { flag, enabled, zoneId, note } = parsed.data;

  if (enabled === null && !zoneId) {
    return fail(
      400,
      'VALIDATION_ERROR',
      'Clearing needs a zone: the platform row is the decision itself, not an override',
      requestId,
    );
  }

  if (!(KNOWN_FLAGS as readonly string[]).includes(flag)) {
    return fail(
      400,
      'VALIDATION_ERROR',
      `Unknown flag '${flag}'. The app can honour: ${KNOWN_FLAGS.join(', ')}`,
      requestId,
    );
  }

  /* The database owns the write: 125's ON CONFLICT upsert or 126's clear, and 126's
   * AFTER trigger that records operator, direction, previous value and the reason
   * in `audit_logs`. Nothing here duplicates either. */
  const { error: writeError } =
    enabled === null
      ? await admin.rpc('clear_zone_feature_flag', {
          p_flag: flag,
          p_zone_id: zoneId,
          p_note: note ?? null,
        })
      : await admin.rpc('set_zone_feature_flag', {
          p_flag: flag,
          p_enabled: enabled,
          p_zone_id: zoneId ?? null,
          p_note: note ?? null,
        });
  if (writeError) {
    return fail(500, 'INTERNAL_ERROR', `Flag write failed: ${writeError.message}`, requestId);
  }

  return json({
    ok: true,
    flag,
    enabled,
    scope: zoneId ? 'zone' : 'platform',
    zoneId: zoneId ?? null,
    cleared: enabled === null,
  });
});
