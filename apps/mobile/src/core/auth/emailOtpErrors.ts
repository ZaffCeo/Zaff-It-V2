/**
 * What to tell a customer when email OTP fails.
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
 * The mapping below turns each known failure into one sentence a person can act
 * on. Unknown errors never leak the raw string either: they get the generic
 * "try again" line, and the original goes to the console for whoever is on
 * support that day.
 */

export interface OtpErrorCopy {
  /** What the customer reads. One sentence, no jargon, actionable. */
  message: string;
  /**
   * True when saying "code is on its way" would be a lie. The screen keeps the
   * email step open instead of advancing to the code box.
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
  const status = error.status ?? 0;

  /*
   * THE ONE THAT WAS BREAKING SIGN-IN.
   *
   * Supabase's built-in mailer delivers only to members of the project's
   * Supabase organisation (`email_address_not_authorized`, HTTP 400 in most
   * SDKs). Every real customer hits this, so it is the first branch — and the
   * copy has to be honest without being alarming: it is our setup, not their
   * fault, and phone sign-in is the working path.
   */
  if (code.includes('email_address_not_authorized') || message.includes('not authorized')) {
    return {
      message: 'Email sign-in is not available right now. Please sign in with your phone number.',
      retryable: false,
    };
  }

  /* Throttled — either the project's hourly cap or the provider's. */
  if (
    code.includes('over_email_send_rate_limit') ||
    message.includes('rate limit') ||
    status === 429
  ) {
    return {
      message:
        'Too many codes requested. Please wait a few minutes and try again, or use your phone number.',
      retryable: true,
    };
  }

  /* Supabase could not hand the message to its mailer at all. */
  if (
    message.includes('error sending') ||
    code.includes('email_send_failed') ||
    message.includes('smtp')
  ) {
    return {
      /* Deliberately leads with "Our email service" — a customer should never
       * read an outage line and wonder what they did wrong. */
      message:
        'Our email service could not send the code just now. Please try again in a minute, or use your phone number.',
      retryable: true,
    };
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
    return {
      message: 'That email address does not look right. Please check it and try again.',
      retryable: true,
    };
  }

  /* Network dropped before the request reached Supabase. */
  if (
    message.includes('network') ||
    message.includes('failed to fetch') ||
    message.includes('timeout')
  ) {
    return {
      message: 'No internet connection. Please check your network and try again.',
      retryable: true,
    };
  }

  return {
    message: 'We could not send the code. Please try again, or sign in with your phone number.',
    retryable: true,
  };
}

/**
 * The code box expects 8 digits on email because that is what Supabase's
 * default template sends (`{{ .Token }}` renders an 8-digit numeric for email,
 * 6 for SMS). If the template is ever changed in the dashboard this is the line
 * that has to change with it — which is why it is named, not inlined.
 */
export const EMAIL_OTP_LENGTH = 8;
export const SMS_OTP_LENGTH = 6;
