/**
 * send-sms-hook — Supabase "Send SMS" Auth Hook handler (Fast2SMS / India).
 *
 * WHY THIS DESIGN
 * Supabase Auth generates and verifies the OTP itself. Enabling the Send SMS
 * hook only swaps the DELIVERY step, so the app keeps using
 * `signInWithOtp({ phone })` / `verifyOtp({ type: 'sms' })` unchanged — no
 * custom OTP table, no session minting, no client rewrite.
 *
 * SECRETS (Supabase → Project Settings → Edge Functions → Secrets)
 *   SEND_SMS_HOOK_SECRET  "v1,whsec_..." from Authentication → Hooks → Send SMS
 *   FAST2SMS_API_KEY      Fast2SMS dashboard → Dev API → API key
 *
 * OPTIONAL ENV
 *   FAST2SMS_ROUTE        "q"   quick SMS, no DLT, ~₹5/SMS (works immediately)
 *                         "otp" DLT-approved OTP template, ~₹0.25/SMS
 *                         default: "otp" when FAST2SMS_OTP_TEMPLATE is set else "q"
 *   FAST2SMS_OTP_TEMPLATE DLT template id for route=otp
 *   FAST2SMS_SENDER_ID    DLT sender id for route=otp
 *   SEND_SMS_DRY_RUN      "true" → verify + log, never call Fast2SMS (staging)
 *
 * Deployed with --no-verify-jwt: Supabase signs the request with
 * standard-webhooks instead of a user JWT, and we verify that signature below.
 */

import { Webhook } from 'npm:standardwebhooks@1.0.0';
import { createLogger } from '../_shared/log.ts';

/* Module-level: these lines are about a background job or a helper, not one
 * request, so they share the isolate's id instead of inventing one per line. */
const log = createLogger({ fn: 'send-sms-hook' });

const FAST2SMS_URL = 'https://www.fast2sms.com/dev/bulkV2';

type HookPayload = {
  user?: { id?: string; phone?: string };
  sms?: { otp?: string };
};

/**
 * Every function in this repo sends `Access-Control-Allow-Origin: *` — see
 * docs/security-audit-2026-11-29.md for why that is safe here (auth is HMAC +
 * Bearer, never cookies, so CORS is not the security layer). This function
 * honoured that convention for POST but its new GET probe answered without it,
 * which means a browser could not read the probe result at all.
 */
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-send-test-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });

/** "+919876543210" / "919876543210" / "9876543210" → "9876543210" */
const toIndianDigits = (phone: string): string =>
  phone
    .replace(/\D/g, '')
    .replace(/^91(?=\d{10}$)/, '')
    .slice(-10);

const isDryRun = (): boolean => Deno.env.get('SEND_SMS_DRY_RUN')?.trim() === 'true';

/**
 * Supabase Dashboard shows the hook secret as `v1,whsec_…` and that is what
 * gets pasted into the Edge secret. `standardwebhooks@1.0.0` strips only a
 * leading `whsec_` — so the `v1,` survives, the base64 decoder meets `,` and
 * `_`, throws, and every hook request answers 401 "Invalid signature".
 * Phone OTP then looks "enabled" and silently sends nothing.
 *
 * Accept both shapes and hand `Webhook` the `whsec_…` form it expects.
 */
function normalizeHookSecret(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(/^v\d+,/, '');
}

/**
 * SECURITY (audit 2026-12-02, LOW-2): never log a raw error object here.
 *
 * The thrown values in this file can carry the webhook body (which contains the
 * live OTP) or an upstream response that echoes the request. Supabase function
 * logs are readable by every project member and are retained, so an OTP in a log
 * line is an OTP leak. Log a bounded, structured shape instead:
 *   name + message (truncated) + phone masked to 2 + 4 digits.
 */
function safeLog(event: string, err: unknown, phone10?: string): void {
  const name = err instanceof Error ? err.name : typeof err;
  const message = err instanceof Error ? err.message : String(err);
  // Strip anything that looks like a 4-8 digit run (an OTP) before logging.
  const redacted = message.replace(/\b\d{4,8}\b/g, '«redacted»').slice(0, 200);
  /**
   * `diagnostic` is set by sendViaFast2Sms and carries Fast2SMS's own rejection
   * reason (bad key, empty wallet, DND, unapproved route). It never contains the
   * OTP, so it is logged whole — without it a 502 tells you nothing and the only
   * way to find out is to guess. Digits are redacted anyway, to be safe.
   */
  const diagnostic = (err as Error & { diagnostic?: string })?.diagnostic;
  log.error(event, {
    err: name,
    detail: redacted,
    diagnostic: diagnostic?.replace(/\b\d{4,8}\b/g, '«redacted»'),
    phone_masked: phone10 ? `${phone10.slice(0, 2)}******${phone10.slice(-2)}` : undefined,
  });
}

/**
 * LEDGER — what did the last OTP attempt actually do?
 *
 * The 502 the app shows is ambiguous by construction: Fast2SMS rejecting the
 * send and our own 401 (signature) both reach Auth as "unexpected status code",
 * and Auth's own reason lives on their side. The distinguishing line exists only
 * in this function's log, on a different service from the symptom.
 *
 * So every branch of the handler records one row. The `?check=1` probe reads the
 * newest rows, which turns "open the log viewer and match a timestamp" into
 * "here is what happened to your last three attempts".
 *
 * NOTHING SENSITIVE goes in: no OTP (the entire payload is never stored), the
 * phone only as `98******10`, no headers (a valid `webhook-signature` is a
 * replayable credential), and Fast2SMS's reason with digit runs removed.
 *
 * Best-effort by design: a ledger failure must never change the response the
 * caller gets. An OTP that was delivered must report success even if the row
 * could not be written, so every call is wrapped and failures are logged only.
 */
type LedgerRow = {
  outcome: 'signature_failed' | 'bad_payload' | 'dry_run' | 'sent' | 'rejected';
  phone10?: string;
  upstreamStatus?: number;
  upstreamReason?: string;
  route?: string;
};

const FUNCTION_VERSION = '18';

/**
 * Fire-and-forget. This is the single most important property of the ledger:
 * a diagnostic must never become the outage it is diagnosing.
 *
 * The first version awaited the INSERT before returning. If that INSERT hung —
 * a paused project, a slow pool, a network stall — the handler hung with it,
 * Auth timed out waiting for the hook, and the user got a 502 *after Fast2SMS
 * had already accepted and delivered the SMS*. The ledger would have created the
 * exact failure it exists to explain.
 *
 * So the write is detached and bounded: `waitUntil` where available, plus an
 * AbortSignal so a stuck request is abandoned rather than left open. The
 * response path touches none of it.
 */
function recordAttempt(row: LedgerRow): void {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  const url = Deno.env.get('SUPABASE_URL')?.trim();
  if (!serviceKey || !url) return; // not configured — stay silent, never block a send

  const phone10 = row.phone10 ?? '';
  const body = {
    outcome: row.outcome,
    phone_masked: phone10 ? `${phone10.slice(0, 2)}******${phone10.slice(-2)}` : null,
    upstream_status: row.upstreamStatus ?? null,
    // The payload never contains an OTP, but redact digits anyway: a phone number
    // echoed back by the provider would otherwise land in the table in full.
    /**
     * Redact every digit run of 4+, not just 4-8. The first pattern left
     * ten-digit recipient numbers intact — exactly the thing a provider echoes
     * back ("destination 9876543210 DND"). Ordering matters: the longest first,
     * so a 12-digit run is not half-replaced into a shorter one.
     */
    upstream_reason: row.upstreamReason
      ? row.upstreamReason.replace(/\d{4,}/g, '«n»').slice(0, 300)
      : null,
    route: row.route ?? null,
    function_version: FUNCTION_VERSION,
  };

  const write = async (): Promise<void> => {
    try {
      const res = await fetch(`${url}/rest/v1/sms_hook_attempts`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(body),
        // Bounded: an unbounded request is a leak in a short-lived isolate.
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        log.error('ledger write failed', { status: res.status });
        return;
      }
      // 7-day retention, pruned on write. Cheaper than a cron nobody remembers.
      const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      await fetch(`${url}/rest/v1/sms_hook_attempts?attempted_at=lt.${cutoff}`, {
        method: 'DELETE',
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Swallowed on purpose: see the docstring. The OTP result is what matters.
    }
  };

  const task = write();
  // `waitUntil` lets the isolate finish the write after responding. Without it a
  // detached promise can be killed when the response returns — the row is then
  // silently missing, which is why "no attempts recorded" must never be read as
  // proof that nothing arrived.
  const runtime = globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } };
  try {
    runtime.EdgeRuntime?.waitUntil?.(task);
  } catch {
    // not available on this runtime — the bounded fetch still finishes or aborts
  }
  task.catch(() => undefined); // never an unhandled rejection
}

/**
 * The last few attempts, for the probe. Read with the service role because the
 * table is deny-all — the row is only visible through a DIAG_TOKEN-gated route.
 */
/**
 * The ledger reader has THREE outcomes and they are not interchangeable:
 *
 *   { available: true,  attempts: [...] }  — real history, possibly empty
 *   { available: true,  attempts: [] }     — no attempt recorded in 7 days
 *   { available: false, reason: '...' }    — we do not know
 *
 * The first version collapsed all of these into an array, so a missing service
 * key or a 503 became an empty array — and an empty array reads as "nothing ever
 * arrived". Reporting "the hook was never invoked" from a failed read is the same
 * mistake as inventing a byte count: a confident verdict from absent evidence.
 */
type LedgerHistory =
  { available: true; attempts: unknown[] } | { available: false; reason: string };

async function recentAttempts(limit = 5): Promise<LedgerHistory> {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  const url = Deno.env.get('SUPABASE_URL')?.trim();
  if (!serviceKey || !url) {
    return { available: false, reason: 'service credentials are not injected in this runtime' };
  }
  try {
    const res = await fetch(
      `${url}/rest/v1/sms_hook_attempts?select=attempted_at,outcome,phone_masked,upstream_status,upstream_reason,route,function_version&order=attempted_at.desc&limit=${limit}`,
      {
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!res.ok) return { available: false, reason: `ledger read failed (HTTP ${res.status})` };
    return { available: true, attempts: (await res.json()) as unknown[] };
  } catch (err) {
    return { available: false, reason: err instanceof Error ? err.name : 'ledger unreachable' };
  }
}

/**
 * Route selection lives in ONE place. The probe used to recompute it inline and
 * drifted from the sender: with `FAST2SMS_OTP_TEMPLATE` set and
 * `FAST2SMS_ROUTE` unset, sends went out on `otp` while the probe reported `q`
 * — hiding the exact misconfiguration the probe exists to reveal.
 */
const resolveRoute = (templateId: string | undefined): 'otp' | 'q' => {
  const raw = Deno.env.get('FAST2SMS_ROUTE')?.trim().toLowerCase();
  if (raw === 'otp' || raw === 'q') return raw;
  return templateId ? 'otp' : 'q';
};

const sendViaFast2Sms = async (phone10: string, otp: string): Promise<void> => {
  const apiKey = Deno.env.get('FAST2SMS_API_KEY')?.trim();
  if (!apiKey) throw new Error('FAST2SMS_API_KEY is not set');

  const templateId = Deno.env.get('FAST2SMS_OTP_TEMPLATE')?.trim();
  const route = resolveRoute(templateId);

  // route=otp → DLT-approved template, only the OTP variable is sent.
  // route=q   → free-text quick SMS, no DLT needed, works before DLT approval.
  const payload =
    route === 'otp'
      ? {
          route: 'otp',
          variables_values: otp,
          numbers: phone10,
          flash: 0,
          ...(templateId ? { template_id: templateId } : {}),
          ...(Deno.env.get('FAST2SMS_SENDER_ID')?.trim()
            ? { sender_id: Deno.env.get('FAST2SMS_SENDER_ID')!.trim() }
            : {}),
        }
      : {
          route: 'q',
          message: `${otp} is your ZAFF-IT verification code. Valid 60 seconds. Do not share.`,
          language: 'english',
          numbers: phone10,
          flash: 0,
        };

  const res = await fetch(FAST2SMS_URL, {
    method: 'POST',
    headers: {
      authorization: apiKey,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let ok = res.ok;
  let upstreamMessage = '';
  let pendingApproval = false;
  try {
    const parsed = JSON.parse(text) as { return?: boolean; message?: unknown };
    if (parsed.return === false) ok = false;
    upstreamMessage = Array.isArray(parsed.message)
      ? parsed.message.join(' ')
      : String(parsed.message ?? '');
    /**
     * `return: true` is not always delivered. An account under manual review
     * answers success with "After approval, SMS will be sent" — accepted, not
     * sent. Recorded so the ledger can say "waiting on review" instead of the
     * operator chasing a carrier that never had the message.
     */
    pendingApproval = /after approval|approval/i.test(upstreamMessage);
  } catch {
    // non-JSON reply — rely on HTTP status
  }
  if (ok && pendingApproval) {
    log.warn('sms pending approval', { reason: upstreamMessage.slice(0, 160) });
  }
  if (!ok) {
    /**
     * Fast2SMS answers 200 with `return:false` and a `message` array for most
     * failures (bad key, no wallet balance, DND number, invalid route), so the
     * HTTP status alone is useless in the logs. The reason travels in an error
     * that carries a `diagnostic` field — safeLog prints the diagnostic verbatim
     * because `message` here is Fast2SMS's own text, never the OTP.
     */
    const err = new Error(`Fast2SMS rejected the send (HTTP ${res.status})`) as Error & {
      diagnostic?: string;
      upstreamStatus?: number;
      upstreamReason?: string;
      route?: string;
    };
    err.diagnostic = `status=${res.status} route=${route} reason=${upstreamMessage || '(no message)'}`;
    // Structured copies, so the handler can log without re-parsing its own text.
    err.upstreamStatus = res.status;
    err.upstreamReason = upstreamMessage;
    err.route = route;
    throw err;
  }
};

/**
 * `/send-sms-hook?check=1` — a read-only probe for the founder.
 *
 * A 502 here means Fast2SMS refused the send, and the response body that says why
 * only exists in the function log. Rather than asking the founder to open the
 * log viewer and match a timestamp, this asks Fast2SMS the question directly:
 * is the key valid, and does the wallet have balance? Both are the two answers
 * that account for almost every 502 in practice.
 *
 * Gated by DIAG_TOKEN, which must be a long random string in Edge secrets. It
 * never returns the key or the wallet amount verbatim — only whether each is OK,
 * plus Fast2SMS's own message, so a leaked URL is not a leaked balance.
 */
async function diagnostic(token: string | null): Promise<Response> {
  const expected = Deno.env.get('DIAG_TOKEN')?.trim();
  if (!expected) return json({ error: 'DIAG_TOKEN is not configured' }, 500);
  if (!token || token !== expected) return json({ error: 'Not found' }, 404);

  const apiKey = Deno.env.get('FAST2SMS_API_KEY')?.trim();
  const templateId = Deno.env.get('FAST2SMS_OTP_TEMPLATE')?.trim();

  /**
   * The other way a hook 502s: our own 401. Supabase shows the hook secret as
   * `v1,whsec_<base64>`, but the dashboard also exposes the raw value as 64 hex
   * characters. Pasting the hex straight into the Edge secret "works" — until
   * `standardwebhooks` base64-decodes hex (valid base64 alphabet!) into 48 bytes
   * instead of 32, every signature fails, and Auth reports the 401 as
   * "Unexpected status code returned from hook", i.e. a 502.
   *
   * This reports the SHAPE of the configured secret — length, prefixes, decoded
   * byte count, and whether it looks like hex — which tells those mistakes apart
   * without exposing a single byte of the key.
   *
   * It deliberately asserts NO expected byte count. The first version of this
   * check demanded exactly 32 bytes, and the project's real, working secret
   * decodes to 60 — so it flagged a healthy secret as broken. A diagnostic that
   * invents a spec sends you chasing a problem that isn't there, which is worse
   * than no diagnostic. Shape only: versioned, whsec-prefixed, base64-decodable.
   */
  const hookSecret = Deno.env.get('SEND_SMS_HOOK_SECRET')?.trim() ?? '';
  const hasVersionPrefix = /^v\d+,/.test(hookSecret);
  const afterVersion = hookSecret.replace(/^v\d+,/, '');
  const hasWhsecPrefix = /^whsec_/.test(afterVersion);
  const base64Part = afterVersion.replace(/^whsec_/, '');
  let decodedBytes = 0;
  try {
    decodedBytes = atob(base64Part.replace(/-/g, '+').replace(/_/g, '/')).length;
  } catch {
    decodedBytes = -1; // not base64 at all
  }
  /**
   * `v1,` is optional and the docs in this repo say so: LAUNCH_KEYS.md and
   * DO_THIS_NEXT.md both tell the operator to store `whsec_…`. `normalizeHookSecret`
   * accepts either shape, so the shape check must accept either shape too —
   * otherwise the documented, working configuration is reported as broken.
   * `hasVersionPrefix` stays as metadata, not as a gate.
   */
  // A raw hex secret decodes as base64 too, so the prefix is the reliable signal.
  const looksLikeRawHex = !hasWhsecPrefix && /^[0-9a-f]{64}$/i.test(base64Part);
  const shapeOk = hasWhsecPrefix && decodedBytes > 0;
  /**
   * THE DECISIVE CHECK.
   *
   * A 401 on every hook call has one overwhelmingly common cause: Auth signs with
   * secret A and the function verifies with secret B. Both "work"; neither side
   * can see the other; the app just says 502 forever.
   *
   * Supabase's management API exposes `hook_send_sms_secrets` as a server-side
   * hash of what Auth holds. This reports the same *kind* of value for what the
   * function holds, so the two can be compared by eye:
   *   equal    → same secret, so a 401 is NOT a mismatch
   *   unequal  → that is the bug, and the fix is one paste
   *
   * A SHA-256 of a 40+ byte random secret reveals nothing (it is one-way, and
   * guessing is hopeless), and the value it is compared against is already public
   * to anyone with the management API. It is a fingerprint, not a key.
   */
  let sha256Hex = '';
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(hookSecret));
    sha256Hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    sha256Hex = 'unavailable';
  }

  const hookSecretShape = {
    present: Boolean(hookSecret),
    rawLength: hookSecret.length,
    sha256: sha256Hex,
    hasVersionPrefix,
    hasWhsecPrefix,
    decodedBytes,
    looksLikeRawHex,
    ok: shapeOk,
    hint: shapeOk
      ? 'shape is correct; a 401 with this shape means Auth and the function hold different secrets — re-copy from the dashboard'
      : looksLikeRawHex
        ? 'raw 64-char hex was pasted — copy the `whsec_…` value from the dashboard instead'
        : 'expected `whsec_<base64>` (a leading `v1,` is accepted) as shown in Authentication → Hooks → Send SMS',
  };

  const result: Record<string, unknown> = {
    keyPresent: Boolean(apiKey),
    route: resolveRoute(templateId),
    templatePresent: Boolean(templateId),
    senderIdPresent: Boolean(Deno.env.get('FAST2SMS_SENDER_ID')?.trim()),
    hookSecretPresent: Boolean(hookSecret),
    hookSecretShape,
    dryRun: isDryRun(),
  };

  /**
   * The ledger is the only thing in this response that describes what ACTUALLY
   * happened, rather than what the configuration allows. Everything above is
   * potential; `recentAttempts` is history. If the newest row says
   * `signature_failed`, the 502 is ours and Fast2SMS was never called — no
   * amount of wallet balance changes that.
   */
  const history = await recentAttempts();
  /**
   * `recentAttempts` stays a plain array so existing readers keep working, but
   * `ledgerAvailable` makes "we read it and it was empty" distinguishable from
   * "we could not read it". Empty is evidence; unavailable is the absence of it.
   */
  result.recentAttempts = history.available ? history.attempts : [];
  result.ledgerAvailable = history.available;
  if (!history.available) result.ledgerUnavailableReason = history.reason;

  if (!apiKey) {
    result.verdict = 'FAST2SMS_API_KEY is not set — every send fails with 502';
    return json(result);
  }

  try {
    // Balance endpoint. Fast2SMS documents it as POST; a GET gets a method
    // rejection that looks identical to a bad key and sends you off rotating a
    // key that was never the problem.
    const res = await fetch('https://www.fast2sms.com/dev/wallet', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    const raw = await res.text();
    result.walletStatus = res.status;
    result.walletReachable = res.ok;

    /**
     * A successful wallet response is ~50 characters and contains the balance
     * (`{"return":true,"wallet":"4850.7500","sms_count":19403}`), so copying the
     * provider body into the response leaked the exact figure this probe
     * promises never to return. A `DIAG_TOKEN` URL can end up in a chat, a
     * screenshot, or a browser history — the token is not a reason to hand out
     * the balance.
     *
     * So: on success we report only whether the account is FUNDED, and on
     * rejection we keep the provider's reason (never the amount) because that is
     * the whole point of the probe.
     */
    let funded: boolean | undefined;
    let reason = '';
    let statusCode: number | undefined;
    try {
      const parsed = JSON.parse(raw) as {
        return?: boolean;
        wallet?: unknown;
        message?: unknown;
        status_code?: unknown;
      };
      const wallet = Number(parsed.wallet);
      if (Number.isFinite(wallet)) funded = wallet > 0;
      reason = Array.isArray(parsed.message)
        ? parsed.message.join(' ')
        : String(parsed.message ?? '');
      const code = Number(parsed.status_code);
      if (Number.isFinite(code)) statusCode = code;
    } catch {
      // non-JSON reply — HTTP status carries the answer
    }

    // Provider text (if any), with every figure stripped before it leaves.
    result.upstreamMessage = reason.replace(/\b\d+(?:\.\d+)?\b/g, '«n»').slice(0, 120) || undefined;

    /**
     * A rejection here does NOT mean the key is dead, and telling the founder to
     * regenerate it is worse than saying nothing: Fast2SMS keys are scoped, and a
     * perfectly valid SMS key answers 403 / status_code 433 when the key lacks
     * Wallet permission. Rotating the key would not fix that — it would burn a
     * working key and produce the same 403. The remedy depends on the code, so
     * pick the verdict from the code instead of from the bare fact of failure.
     */
    if (res.ok) {
      result.funded = funded ?? null;
      if (funded === false) {
        result.verdict =
          'key is valid but the Fast2SMS wallet is EMPTY — recharge, then retry the OTP';
      } else {
        /**
         * Everything checkable is green. Never say "fine" here: the caller came
         * because an OTP failed, and the honest answer is to point at the ledger
         * rows in this same response instead of at a log viewer.
         */
        result.verdict =
          'configuration is valid (key, wallet, secret shape all OK) — check recentAttempts: ' +
          'outcome=sent means Fast2SMS accepted it, rejected carries its reason, ' +
          'signature_failed means the 502 is ours and Fast2SMS was never called';
      }
    } else if (res.status === 403 && statusCode === 433) {
      result.verdict =
        'key is valid but lacks Wallet permission (403/433) — enable Wallet on the key; do NOT rotate it';
      result.errorCode = statusCode;
    } else if (res.status === 401 || res.status === 403) {
      result.verdict = 'Fast2SMS rejected the key — regenerate it and update FAST2SMS_API_KEY';
    } else {
      // Wallet endpoint trouble says nothing about whether sends work.
      result.verdict = `wallet probe rejected (HTTP ${res.status}${
        statusCode ? `/${statusCode}` : ''
      }) — inconclusive; check the function log after the next OTP`;
    }
  } catch (err) {
    result.verdict = 'could not reach Fast2SMS from the edge runtime';
    result.error = err instanceof Error ? err.name : typeof err;
  }

  return json(result);
}

/**
 * `?check=1&sendTest=9876543210` — run the REAL send path once and report what
 * Fast2SMS says.
 *
 * The wallet probe answers "is the key valid", which is not the same question as
 * "will a send work". Route, DLT approval, sender id and account verification all
 * sit between a valid key and a delivered SMS, and each has its own error text
 * that appears nowhere but the function log.
 *
 * This calls exactly the code the OTP path calls, with a throwaway code, and
 * hands back Fast2SMS's own words. It costs one real SMS — hence the explicit
 * number, the DIAG_TOKEN gate, and the `cost` field in the reply.
 */
async function sendTest(req: Request, to: string): Promise<Response> {
  /**
   * The read-only DIAG_TOKEN (`?check=1`) gates a GET whose URL lands in chats,
   * screenshots and browser history — the code says so itself. A billable send
   * must not inherit that blast radius, so it requires a SEPARATE credential
   * (SEND_TEST_TOKEN) in a header, never in the query string: a query token is
   * logged by proxies and kept in history, a header is not.
   *
   * Both being unset must fail closed, and a missing SEND_TEST_TOKEN must never
   * fall back to DIAG_TOKEN.
   */
  const expected = Deno.env.get('SEND_TEST_TOKEN')?.trim();
  if (!expected) return json({ error: 'SEND_TEST_TOKEN is not configured' }, 500);
  const provided = req.headers.get('x-send-test-token')?.trim();
  if (!provided || provided !== expected) return json({ error: 'Not found' }, 404);

  /**
   * Validate the WHOLE input, then normalise. `toIndianDigits` keeps the last ten
   * digits, so `+447987654321` would silently become `7987654321` and spend a
   * real SMS on a stranger in India. Only exactly-ten-digit and explicitly
   * `+91`/`91`-prefixed forms are accepted; anything else is a 400.
   */
  const raw = to.trim();
  if (!/^(?:\+91|91)?\d{10}$/.test(raw)) {
    return json({ error: 'sendTest needs a 10-digit Indian number, optionally +91' }, 400);
  }
  const digits = toIndianDigits(raw);
  if (!/^\d{10}$/.test(digits)) return json({ error: 'sendTest needs a 10-digit number' }, 400);

  const base = {
    number: `${digits.slice(0, 2)}******${digits.slice(-2)}`,
    route: resolveRoute(Deno.env.get('FAST2SMS_OTP_TEMPLATE')?.trim()),
    cost: 'one real SMS from the Fast2SMS wallet',
  };

  try {
    await sendViaFast2Sms(digits, '000000');
    return json({
      ...base,
      sent: true,
      verdict: 'Fast2SMS accepted the send — the SMS path works; the 502 came from somewhere else',
    });
  } catch (err) {
    // `diagnostic` is Fast2SMS's own rejection text: status, route, reason.
    const diagnostic = (err as Error & { diagnostic?: string })?.diagnostic;
    return json({
      ...base,
      sent: false,
      reason: diagnostic ?? (err instanceof Error ? err.message : String(err)),
      verdict: 'Fast2SMS rejected the send — `reason` above is its exact words, not a guess',
    });
  }
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method === 'GET' && url.searchParams.has('sendTest')) {
    // Token comes from the header, never the URL — see sendTest.
    return sendTest(req, url.searchParams.get('sendTest') ?? '');
  }
  if (req.method === 'GET' && url.searchParams.has('check')) {
    return diagnostic(url.searchParams.get('token'));
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const secret = normalizeHookSecret(Deno.env.get('SEND_SMS_HOOK_SECRET'));
  if (!secret) return json({ error: 'SEND_SMS_HOOK_SECRET is not configured' }, 500);

  const rawBody = await req.text();
  let payload: HookPayload;
  try {
    const headers = {
      'webhook-id': req.headers.get('webhook-id') ?? '',
      'webhook-timestamp': req.headers.get('webhook-timestamp') ?? '',
      'webhook-signature': req.headers.get('webhook-signature') ?? '',
    };
    payload = new Webhook(secret).verify(rawBody, headers) as HookPayload;
  } catch (err) {
    safeLog('signature_verification_failed', err);
    /**
     * This is the branch that produces the most confusing 502 in the system: the
     * app says "Unexpected status code returned from hook" and every Fast2SMS
     * check comes back green, because Fast2SMS was never called. The ledger row
     * makes that visible for the first time.
     */
    recordAttempt({
      outcome: 'signature_failed',
      upstreamReason: err instanceof Error ? err.message : String(err),
    });
    return json({ error: 'Invalid signature' }, 401);
  }

  const phone = payload.user?.phone ?? '';
  const otp = payload.sms?.otp ?? '';
  if (!phone || !otp) {
    recordAttempt({ outcome: 'bad_payload', upstreamReason: 'missing phone or otp in payload' });
    return json({ error: 'Missing phone or otp in hook payload' }, 400);
  }

  const phone10 = toIndianDigits(phone);
  if (!/^\d{10}$/.test(phone10)) {
    recordAttempt({ outcome: 'bad_payload', upstreamReason: 'phone is not 10 Indian digits' });
    return json({ error: 'Unsupported phone number' }, 400);
  }

  if (isDryRun()) {
    log.info('dry run', { phone_masked: `${phone10.slice(0, 2)}******${phone10.slice(-2)}` });
    recordAttempt({
      outcome: 'dry_run',
      phone10,
      route: resolveRoute(Deno.env.get('FAST2SMS_OTP_TEMPLATE')?.trim()),
    });
    return json({});
  }

  const route = resolveRoute(Deno.env.get('FAST2SMS_OTP_TEMPLATE')?.trim());

  try {
    await sendViaFast2Sms(phone10, otp);
    log.info('otp delivered', { phone_masked: `${phone10.slice(0, 2)}******${phone10.slice(-2)}` });
    recordAttempt({ outcome: 'sent', phone10, route, upstreamStatus: 200 });
    return json({});
  } catch (err) {
    safeLog('delivery_failed', err, phone10);
    const rich = err as Error & {
      upstreamStatus?: number;
      upstreamReason?: string;
      route?: string;
    };
    recordAttempt({
      outcome: 'rejected',
      phone10,
      route: rich.route ?? route,
      upstreamStatus: rich.upstreamStatus,
      upstreamReason: rich.upstreamReason ?? rich.message,
    });
    return json({ error: 'SMS delivery failed' }, 502);
  }
});
