/**
 * OTP auth channel.
 *
 * ## History, because the deletions matter
 *
 * This file used to carry a DEMO OTP mode: the 6-digit code was generated
 * on-device and shown on the login screen because no Indian SMS gateway was
 * wired into Supabase Auth yet. Audit CRIT-1 (2026-12-02) found it reachable in
 * a production deployment and it was gated behind three conditions
 * (`__DEV__` + non-production env + explicit opt-in).
 *
 * It is now **gone**, not gated:
 *
 *   - `DEMO_OTP_ENABLED`, `generateDemoOtp`, `DEMO_LOGIN_PHONE`,
 *     `DEMO_LOGIN_OTP` and the `?role=` dev session switch are removed.
 *   - The login screen has exactly one path: `signInWithOtp({ phone })` →
 *     `verifyOtp({ type: 'sms' })` against Supabase, which is the only provider
 *     (founder decision 2026-11-28).
 *
 * Why delete instead of keeping a gated dev path: demo code that renders a
 * working sign-in for any phone number is one env var away from being a
 * production auth bypass. The gate was correct, but a gate can only protect
 * code that exists — and the code was inlined into every public bundle. Local
 * development signs in with a real account like everybody else.
 *
 * ## What this file still owns
 *
 * The channel label for the login screen caption. With one channel it is a
 * constant, but it stays a function so the caption does not have to change if a
 * second provider (MSG91 / DLT route, or email fallback) is added later.
 */

/** Display name of the OTP channel shown under the phone field. */
export const activeOtpChannelLabel = (): string => 'Supabase SMS';
