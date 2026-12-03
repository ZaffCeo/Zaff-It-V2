// auth-otp-guard — pre-login attempt budget + lockout for OTP verification.
//
// WHY THIS EXISTS (security lock 8)
// OTP verification happens inside Supabase Auth (`supabase.auth.verifyOtp`), so
// the app cannot count attempts there on its own. The login screen therefore
// asks this endpoint for a token-free "may I try?" before every verify:
//   * 5 verify attempts per phone number per 15 minutes  -> lockout
//   * 30 verify attempts per caller IP per 15 minutes    -> burst control
// The counters live in public.rate_limit_events via the service-role-only
// check_rate_limit() RPC, so they survive function restarts and cold starts.
//
// FAIL-CLOSED: if the limiter is unreachable we answer 503 and the client does
// not call verifyOtp. Phone numbers are hashed before they become a rate-limit
// key, so the events table never stores raw PII.
//
// Auth: pre-login, so there is no user JWT — the Supabase gateway still
// requires the project's anon key as apikey/Authorization (verify_jwt default).

import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';
import { z } from 'npm:zod@^4.6.7';

const MAX_ATTEMPTS_PER_PHONE = 5;
const MAX_ATTEMPTS_PER_IP = 30;
const LOCKOUT_SECONDS = 900; // 15 minutes

// CORS origin allowlist (security lock 10): no wildcard. Native apps send no
// Origin header; only a browser needs Access-Control-Allow-Origin.
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://zaff-it.in,https://www.zaff-it.in')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const CORS_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resolveAllowedOrigin(req: Request): string {
  const origin = req.headers.get('origin');
  return origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
}

const bodySchema = z.object({
  phone: z.string().trim().min(8).max(20),
});

function jsonResponse(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
      Vary: 'Origin',
      'Content-Type': 'application/json',
    },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** "+91 98765 43210" / "919876543210" -> "919876543210" */
const normalizePhone = (phone: string): string => phone.replace(/\D/g, '').slice(-15);

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...CORS_HEADERS, 'Access-Control-Allow-Origin': resolveAllowedOrigin(req) },
    });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { ok: false, code: 'VALIDATION_ERROR', message: 'POST only' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(req, 500, { ok: false, code: 'INTERNAL_ERROR', message: 'Server configuration missing' });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return jsonResponse(req, 400, { ok: false, code: 'VALIDATION_ERROR', message: 'Invalid JSON body' });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonResponse(req, 400, { ok: false, code: 'VALIDATION_ERROR', message: 'Invalid phone payload' });
  }

  const phone = normalizePhone(parsed.data.phone);
  if (phone.length < 8) {
    return jsonResponse(req, 400, { ok: false, code: 'VALIDATION_ERROR', message: 'Invalid phone payload' });
  }

  const clientIp =
    (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const phoneKey = `otp_verify:${await sha256Hex(phone)}`;
  const ipKey = `otp_verify_ip:${await sha256Hex(clientIp)}`;

  const [phoneResult, ipResult] = await Promise.all([
    admin.rpc('check_rate_limit', {
      p_key: phoneKey,
      p_max: MAX_ATTEMPTS_PER_PHONE,
      p_window_sec: LOCKOUT_SECONDS,
    }),
    admin.rpc('check_rate_limit', {
      p_key: ipKey,
      p_max: MAX_ATTEMPTS_PER_IP,
      p_window_sec: LOCKOUT_SECONDS,
    }),
  ]);

  // Fail closed: a limiter error must never read as "allowed".
  if (phoneResult.error || ipResult.error) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'RATE_LIMIT_UNAVAILABLE',
      message: 'Verification is temporarily unavailable. Please retry in a moment.',
    });
  }

  if (phoneResult.data !== true || ipResult.data !== true) {
    return jsonResponse(req, 429, {
      ok: false,
      code: 'LOCKED',
      message: `Too many verification attempts. Try again in ${Math.round(LOCKOUT_SECONDS / 60)} minutes.`,
      retry_after_seconds: LOCKOUT_SECONDS,
    });
  }

  return jsonResponse(req, 200, { ok: true });
});
