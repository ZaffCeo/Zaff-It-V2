import type { TranslationDictionary } from '@/i18n/types';

/**
 * Why email OTP failed, as a code — not as a sentence.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * The login screen used to render Supabase's raw `error.message` verbatim:
 *
 *   "Email address not authorized"
 *   "email rate limit exceeded"
 *   "Error sending confirmation email"
 *
 * All three are internal. A customer in Makrana reading "Email address not
 * authorized" has no idea whether they typed their address wrong, whether the
 * app is down, or whether they should try again — and the third one is what
 * actually happens, because the project's built-in mailer only delivers to
 * members of the Supabase organisation. Telling them "not authorized" makes
 * them think *they* are not allowed to use the app.
 *
 * ── WHY IT RETURNS A CODE ───────────────────────────────────────────────────
 * It used to return the sentence. That put the copy in a pure module with no
 * access to the dictionary, so the one screen a locked-out customer sees was the
 * one that answered in English — and `retryable` was the only part a caller could
 * reason about. The mapper's real job is classification; the wording belongs to
 * the language. `otpErrorCopy(reason, t)` below maps the classification to the
 * customer's language, and each reason's sentence lives in all four dictionaries.
 *
 * Unknown errors never leak the raw string either: they get `unknown`, and the
 * original goes to the console for whoever is on support that day.
 */
/** The failure classes a customer can be told apart from one another. */
export type OtpErrorReason =
  'not_authorized' | 'rate_limited' | 'send_failed' | 'bad_address' | 'offline' | 'unknown';

export interface OtpErrorCopy {
  /** What went wrong, in the only vocabulary the UI needs. */
  reason: OtpErrorReason;
  /**
   * True when saying "code is on its way" would be a lie — and, separately, when the
   * 60-second resend cooldown must not start, because waiting cannot fix this one.
   */
  retryable: boolean;
}

/**
 * Supabase returns a code (`error.code`) on newer versions and only a message on
 * older ones, so both are matched. The codes are the stable ones; the message
 * strings are the fallback and are matched case-insensitively.
 */
export function describeEmailOtpError(error: {
  message?: string | null;
  code?: string | null;
  status?: number | null;
}): OtpErrorCopy {
  const message = (error.message ?? '').toLowerCase();
  const code = (error.code ?? '').toLowerCase();
  const status = error.status ?? null;

  /*
   * Supabase's built-in mailer delivers only to members of the project's
   * Supabase organisation (`email_address_not_authorized`, HTTP 400 in most
   * SDKs). Every real customer hits this, so it is the first branch — and the
   * advice has to be honest without being alarming: it is our setup, not their
   * fault, and phone sign-in is the working path.
   */
  if (code.includes('email_address_not_authorized') || message.includes('not authorized')) {
    return { reason: 'not_authorized', retryable: false };
  }

  /* Throttled — either the project's hourly cap or the provider's. */
  if (
    code.includes('over_email_send_rate_limit') ||
    message.includes('rate limit') ||
    status === 429
  ) {
    return { reason: 'rate_limited', retryable: true };
  }

  /* Supabase could not hand the message to its mailer at all. */
  if (
    message.includes('error sending') ||
    code.includes('email_send_failed') ||
    message.includes('smtp')
  ) {
    return { reason: 'send_failed', retryable: true };
  }

  /* Malformed address the client-side regex let through (e.g. plus-only local part). */
  if (
    code.includes('email_address_invalid') ||
    message.includes('invalid email') ||
    /* Supabase's actual wording: "Unable to validate email address: invalid format" */
    message.includes('validate email address') ||
    message.includes('invalid format') ||
    status === 422
  ) {
    return { reason: 'bad_address', retryable: true };
  }

  /* Network dropped before the request reached Supabase. */
  if (
    message.includes('network') ||
    message.includes('failed to fetch') ||
    message.includes('timeout')
  ) {
    return { reason: 'offline', retryable: true };
  }

  return { reason: 'unknown', retryable: true };
}

/**
 * The sentence a customer reads, in their language.
 *
 * Kept next to the classifier so a new reason cannot be added without deciding what it
 * says — the switch has no `default`, so TypeScript refuses to compile a missing branch.
 */
export function otpErrorCopy(reason: OtpErrorReason, t: TranslationDictionary): string {
  switch (reason) {
    case 'not_authorized':
      return t.authOtpErrNotAuthorized;
    case 'rate_limited':
      return t.authOtpErrRateLimited;
    case 'send_failed':
      return t.authOtpErrSendFailed;
    case 'bad_address':
      return t.authOtpErrBadAddress;
    case 'offline':
      return t.authOtpErrOffline;
    case 'unknown':
      return t.authOtpErrUnknown;
  }
}

/**
 * The code box expects 8 digits on email because that is what Supabase's
 * default template sends (`{{ .Token }}` renders an 8-digit numeric for email,
 * 6 for SMS). If the template is ever changed in the dashboard this is the line
 * that has to change with it — which is why it is named, not inlined.
 */
export const EMAIL_OTP_LENGTH = 8;
export const SMS_OTP_LENGTH = 6;
