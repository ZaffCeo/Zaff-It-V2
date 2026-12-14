/**
 * Referral code entry — the half of the invite loop the app never had.
 *
 * ## The gap
 *
 * `InviteScreen` has always shown a rider... a *customer* their code, a share
 * sheet for WhatsApp and SMS, and the promise "you both get ₹50 in wallet coins on
 * your friend's first order". `apply_referral_code()` has been deployed in
 * `026_w4a_referrals_ladder.sql` the whole time — and nothing in the app ever
 * called it. So the friend could receive a code and had nowhere to type it: the
 * referrer's ₹50 was unreachable because the referee's side did not exist.
 *
 * ## What the client decides, and what it must not
 *
 * The code's *shape* is a client concern: strip the spaces people paste from
 * WhatsApp, uppercase it, and let the button enable only when it could plausibly
 * be a code. Everything else — does it exist, is it mine, have I used one already,
 * has this device already claimed — is enforced by the function, whose exceptions
 * are the only authority. This module maps those exceptions to copy keys; it never
 * "pre-validates" a code as real.
 *
 * Pure module: no React, no Supabase, so `node --test` can pin it.
 */

/** The server's exception texts, verbatim from `apply_referral_code`. */
export type ReferralErrorKey = 'invalid' | 'self' | 'already' | 'device' | 'generic';

/**
 * What a customer's typed code becomes before it is sent.
 *
 * Referral codes are printed, spoken and pasted: " za ff-123 " and "ZAFF123" must
 * be the same code. Only A-Z and 0-9 survive, capped at the schema's code length.
 */
export function normaliseReferralCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
}

/**
 * Whether the code is worth sending at all.
 *
 * Deliberately permissive — a wrong-but-plausible code must reach the server so
 * the customer gets the server's answer ("invalid code"), rather than a client
 * opinion about a code that was generated server-side.
 */
export function isPlausibleCode(code: string): boolean {
  return code.length >= 4 && code.length <= 16;
}

/**
 * Maps an `apply_referral_code` failure onto the sentence the customer reads.
 *
 * Matching is on substrings because Supabase wraps the exception in its own
 * message ("Invalid referral code" arrives inside a longer string) and the exact
 * wrapping differs between the RPC path and the edge-function path.
 */
export function referralErrorKey(message: string): ReferralErrorKey {
  const text = message.toLowerCase();
  if (text.includes('already used for this account')) return 'already';
  if (text.includes('device already used')) return 'device';
  if (text.includes('self-referral')) return 'self';
  if (text.includes('invalid referral code')) return 'invalid';
  return 'generic';
}

/** The friendly sentence for a failure, given the dictionary. */
export function referralErrorCopy(
  key: ReferralErrorKey,
  strings: { invalid: string; self: string; already: string; device: string; generic: string },
): string {
  return strings[key];
}
