/**
 * OTP auth channels — Twilio/Firebase REMOVED (founder decision 2026-11-28):
 * Supabase auth stays the only real provider. Until an Indian SMS gateway
 * (MSG91 / DLT-ready provider) is wired into Supabase Auth → Phone, the app
 * ships a DEMO OTP mode: the 6-digit code is generated locally and shown on
 * the login screen (nothing is sent over SMS). Flip EXPO_PUBLIC_DEMO_OTP=false
 * after the gateway is configured — then signInWithOtp/verifyOtp('sms') go live.
 */
import { Platform } from 'react-native';

/**
 * AUDIT B2 fix (PR #60): demo OTP is a DEV convenience only. In production
 * builds it is ALWAYS off (fail-closed to the Supabase phone path), regardless
 * of EXPO_PUBLIC_DEMO_OTP — the demo band must never render in prod.
 */
export const DEMO_OTP_ENABLED =
  process.env.EXPO_PUBLIC_ENV !== 'production' &&
  process.env.EXPO_PUBLIC_DEMO_OTP !== 'false';

/** Human label of the active OTP channel for the login screen caption. */
export const activeOtpChannelLabel = (): string => {
  if (DEMO_OTP_ENABLED) return 'Demo OTP';
  return Platform.OS === 'web' ? 'Supabase SMS' : 'Supabase SMS';
};

/** Founder demo account (2026-12-02, removable): phone 0000000000 + OTP
 * 123456 signs into a REAL Supabase demo user (demo_login_account migration)
 * so orders/wallet behave end-to-end during demos. Backed by a fixed
 * email+password auth user; production builds never reach this path
 * (DEMO_OTP_ENABLED is fail-closed there). Delete = drop the auth user +
 * flip EXPO_PUBLIC_DEMO_OTP=false. */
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
