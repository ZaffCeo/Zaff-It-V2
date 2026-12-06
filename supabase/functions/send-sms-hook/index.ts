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
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-send-test-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });

/** "+919876543210" / "919876543210" / "9876543210" → "9876543210" */
const toIndianDigits = (phone: string): string =>
  phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').slice(-10);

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
  console.error(
    JSON.stringify({
      event,
      err: name,
      detail: redacted,
      diagnostic: diagnostic?.replace(/\b\d{4,8}\b/g, '«redacted»'),
      phone: phone10 ? `${phone10.slice(0, 2)}******${phone10.slice(-2)}` : undefined,
    }),
  );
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
  try {
    const parsed = JSON.parse(text) as { return?: boolean; message?: unknown };
    if (parsed.return === false) ok = false;
    upstreamMessage = Array.isArray(parsed.message)
      ? parsed.message.join(' ')
      : String(parsed.message ?? '');
  } catch {
    // non-JSON reply — rely on HTTP status
  }
  if (!ok) {
    /**
     * Fast2SMS answers 200 with `return:false` and a `message` array for most
     * failures (bad key, no wallet balance, DND number, invalid route), so the
     * HTTP status alone is useless in the logs. The reason travels in an error
     * that carries a `diagnostic` field — safeLog prints the diagnostic verbatim
     * because `message` here is Fast2SMS's own text, never the OTP.
     */
    const err = new Error(`Fast2SMS rejected the send (HTTP ${res.status})`);
    (err as Error & { diagnostic?: string }).diagnostic =
      `status=${res.status} route=${route} reason=${upstreamMessage || '(no message)'}`;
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
  const hookSecretShape = {
    present: Boolean(hookSecret),
    rawLength: hookSecret.length,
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
      headers: { authorization: apiKey, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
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
      reason = Array.isArray(parsed.message) ? parsed.message.join(' ') : String(parsed.message ?? '');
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
      result.verdict = funded === false
        ? 'key is valid but the Fast2SMS wallet is EMPTY — recharge, then retry the OTP'
        : 'key accepted by Fast2SMS; if sends still 502 the reason is in the delivery log';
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
    return json({ error: 'Invalid signature' }, 401);
  }

  const phone = payload.user?.phone ?? '';
  const otp = payload.sms?.otp ?? '';
  if (!phone || !otp) return json({ error: 'Missing phone or otp in hook payload' }, 400);

  const phone10 = toIndianDigits(phone);
  if (!/^\d{10}$/.test(phone10)) return json({ error: 'Unsupported phone number' }, 400);

  if (isDryRun()) {
    console.log(`send-sms-hook: DRY RUN — would send OTP to ${phone10.slice(0, 2)}******${phone10.slice(-2)}`);
    return json({});
  }

  try {
    await sendViaFast2Sms(phone10, otp);
    console.log(`send-sms-hook: OTP delivered to ${phone10.slice(0, 2)}******${phone10.slice(-2)}`);
    return json({});
  } catch (err) {
    safeLog('delivery_failed', err, phone10);
    return json({ error: 'SMS delivery failed' }, 502);
  }
});
