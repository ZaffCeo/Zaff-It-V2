/**
 * OTP auth channels — Twilio/Firebase REMOVED (founder decision 2026-11-28):
 * Supabase auth stays the only real provider. Until an Indian SMS gateway
 * (MSG91 / DLT-ready provider) is wired into Supabase Auth → Phone, the app
 * ships a DEMO OTP mode: the 6-digit code is generated locally and shown on
 * the login screen (nothing is sent over SMS). Flip EXPO_PUBLIC_DEMO_OTP=false
 * after the gateway is configured — then signInWithOtp/verifyOtp('sms') go live.
 */

/**
 * AUDIT B2 fix (PR #60): demo OTP is a DEV convenience only.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SECURITY (audit 2026-12-02, finding CRIT-1) — why THREE gates, not one:
 *
 * The previous gate was `EXPO_PUBLIC_ENV !== 'production'`, i.e. fail-OPEN: a
 * build that simply never set EXPO_PUBLIC_ENV behaved exactly like a dev build.
 * Verified in production on 2026-12-02: the Vercel project `zaff-it` had no
 * EXPO_PUBLIC_ENV and no EXPO_PUBLIC_DEMO_OTP, yet demo mode was reachable
 * because demo constants are inlined into the public bundle and `?role=admin`
 * is honoured by LoginOtpScreen.
 *
 * Now a demo session requires ALL of:
 *   1. `__DEV__`                — true only for a Metro dev build; false in any
 *                                 release APK/IPA/web export. Not overridable
 *                                 by an env var, so a forgotten
 *                                 EXPO_PUBLIC_ENV cannot re-open this.
 *   2. EXPO_PUBLIC_ENV           a dev/staging value, never 'production'.
 *   3. EXPO_PUBLIC_DEMO_OTP      exactly 'true' (fail-closed on typo/empty).
 *
 * Consequence: expo export / EAS release / EAS preview builds can no longer
 * hand out code-on-screen sign-in for any phone number, and the `?role=` dev
 * session switch in LoginOtpScreen is unreachable outside a dev build.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const DEMO_OTP_ENABLED = __DEV__ && isDemoOtpBuild();

function isDemoOtpBuild(): boolean {
  const env = process.env.EXPO_PUBLIC_ENV;
  // Fail closed: unset env means "not proven to be a demo build".
  if (env === undefined || env === 'production') return false;
  return process.env.EXPO_PUBLIC_DEMO_OTP === 'true';
}

/** Human label of the active OTP channel for the login screen caption. */
export const activeOtpChannelLabel = (): string =>
  DEMO_OTP_ENABLED ? 'Demo OTP' : 'Supabase SMS';

/** Founder demo account (2026-12-02, removable): phone 0000000000 + OTP
 * 123456 signs into a REAL Supabase demo user (demo_login_account migration)
 * so orders/wallet behave end-to-end during demos. Backed by a fixed
 * email+password auth user; unreachable in any release build because
 * DEMO_OTP_ENABLED requires `__DEV__` (see the gate above).
 *
 * DELETE CHECKLIST (founder, before public launch):
 *   1. drop the auth user `demo0000000000@demo.zaff-it.app`
 *   2. remove the four DEMO_LOGIN_* constants below + the signInWithPassword
 *      call in LoginOtpScreen (handleVerifyOtp, authMode === 'demo')
 *   3. confirm EXPO_PUBLIC_DEMO_OTP is unset in every build environment */
export const DEMO_LOGIN_PHONE = '0000000000';
export const DEMO_LOGIN_OTP = '123456';
export const DEMO_LOGIN_EMAIL = 'demo0000000000@demo.zaff-it.app';
export const DEMO_LOGIN_PASSWORD = '123456';

/** 6-digit numeric OTP for the demo flow (cryptographically random). */
export const generateDemoOtp = (): string => {
  const buf = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => n % 10).join('');
  }
  return String(Math.floor(100000 + Math.random() * 900000));
};
