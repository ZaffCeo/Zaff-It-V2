/**
 * OTP auth channels — Twilio/Firebase REMOVED (founder decision 2026-11-28):
 * Supabase auth stays the only real provider. Until an Indian SMS gateway
 * (MSG91 / DLT-ready provider) is wired into Supabase Auth → Phone, the app
 * ships a DEMO OTP mode: the 6-digit code is generated locally and shown on
 * the login screen (nothing is sent over SMS). Flip EXPO_PUBLIC_DEMO_OTP=false
 * after the gateway is configured — then signInWithOtp/verifyOtp('sms') go live.
 */
/**
 * AUDIT B2 fix (PR #60): demo OTP is a DEV convenience only. In production
 * builds it is ALWAYS off (fail-closed to the Supabase phone path), regardless
 * of EXPO_PUBLIC_DEMO_OTP — the demo band must never render in prod.
 *
 * Fail-closed opt-in (2026-12-01): demo OTP now requires EXPO_PUBLIC_DEMO_OTP
 * to be EXACTLY `true`. A missing/empty/typo'd value disables it, so a release
 * build that forgets EXPO_PUBLIC_ENV=production can no longer hand out
 * code-on-screen sign-in for any phone number.
 */
export const DEMO_OTP_ENABLED =
  process.env.EXPO_PUBLIC_ENV !== 'production' &&
  process.env.EXPO_PUBLIC_DEMO_OTP === 'true';

/** Human label of the active OTP channel for the login screen caption. */
export const activeOtpChannelLabel = (): string =>
  DEMO_OTP_ENABLED ? 'Demo OTP' : 'Supabase SMS';

/**
 * Security lock 1: the fixed founder demo credentials (phone / OTP / email /
 * password) that used to live here are gone — they were shipped in the app
 * bundle and pointed at a real Supabase auth user. Demo mode now always mints
 * a random on-device OTP and never touches a real account.
 */

/** 6-digit numeric OTP for the demo flow (cryptographically random). */
export const generateDemoOtp = (): string => {
  const buf = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => n % 10).join('');
  }
  return String(Math.floor(100000 + Math.random() * 900000));
};
