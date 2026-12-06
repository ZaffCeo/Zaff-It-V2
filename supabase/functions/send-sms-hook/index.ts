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

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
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
  console.error(
    JSON.stringify({
      event,
      err: name,
      detail: redacted,
      phone: phone10 ? `${phone10.slice(0, 2)}******${phone10.slice(-2)}` : undefined,
    }),
  );
}

const sendViaFast2Sms = async (phone10: string, otp: string): Promise<void> => {
  const apiKey = Deno.env.get('FAST2SMS_API_KEY')?.trim();
  if (!apiKey) throw new Error('FAST2SMS_API_KEY is not set');

  const templateId = Deno.env.get('FAST2SMS_OTP_TEMPLATE')?.trim();
  const route = (Deno.env.get('FAST2SMS_ROUTE')?.trim() || (templateId ? 'otp' : 'q')).toLowerCase();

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
  try {
    const parsed = JSON.parse(text) as { return?: boolean; message?: unknown };
    if (parsed.return === false) ok = false;
  } catch {
    // non-JSON reply — rely on HTTP status
  }
  if (!ok) {
    throw new Error(`Fast2SMS rejected the send (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
};

Deno.serve(async (req: Request) => {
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
