/**
 * GoTrue passkey errors, translated into something a customer can act on.
 *
 * Extracted from `AccountComplianceScreen`; `LoginOtpScreen` used to carry its own
 * copy of this mapping, which drifted. One mapping, both screens. The raw messages are GoTrue codes
 * ("passkey_disabled") or WebAuthn DOMException names ("NotAllowedError"), which
 * mean nothing on screen. Kept as a pure function so the mapping is testable —
 * it is the only thing standing between a failed passkey and a confusing error.
 */

/** GoTrue code / WebAuthn error that means passkeys are switched off server-side. */
const DISABLED =
  /passkey_disabled|webauthn_disabled|passkeys?.*not.*enabled|webauthn.*not.*enabled/i;

/** This authenticator already holds a credential for the account. */
const DUPLICATE = /previously_registered|already.*registered|duplicate|credential.*exists/i;

/** The device or browser cannot do WebAuthn at all, or the user dismissed it. */
const UNSUPPORTED =
  /webauthn_not_supported|browser.*not.*support|not supported|unsupported|isSecureContext|NotAllowedError|SecurityError/i;

/**
 * Maps a raw error to a customer-facing line.
 *
 * Stable GoTrue codes are matched first, message text second — a code is part of
 * the API, a message can be reworded. Anything unrecognised keeps the server
 * text, because a wrong guess is worse than a technical one.
 */
export function friendlyPasskeyError(raw: string, code?: string | null): string {
  const key = `${code ?? ''} ${raw}`;
  if (DISABLED.test(key)) {
    return 'Passkeys are not enabled on Zaff-It yet. Use OTP to sign in.';
  }
  if (DUPLICATE.test(key)) {
    return 'This device already has a passkey for Zaff-It. Sign in with it or use OTP.';
  }
  if (UNSUPPORTED.test(key)) {
    return 'This device or browser cannot use passkeys right now. Use OTP to sign in.';
  }
  return raw;
}
