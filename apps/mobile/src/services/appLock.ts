import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

/**
 * Optional biometric app lock (MASVS-AUTH, audit 2026-12-02).
 *
 * WHY THIS EXISTS
 * The session JWT already sits in the Keychain / Android Keystore
 * (services/supabase.ts), so a stolen unlocked phone is the realistic threat —
 * not a stolen database dump. Merchant settlement, khata, rider COD and the
 * Z-Wallet are all visible after a single tap on an unlocked device.
 *
 * DESIGN RULES
 *  - OFF BY DEFAULT. This is a convenience/privacy layer, never a gate that can
 *    lock a user out of their own orders. `isAppLockEnabled()` returns false
 *    unless the user opted in AND the hardware supports it.
 *  - FAIL OPEN on the *lock*, FAIL CLOSED on the *data*. If the sensor is
 *    unavailable or enrollment is empty, we skip the lock rather than trapping
 *    the user — the server-side RLS is still what protects the data.
 *  - Never store a key material here. The biometric result only flips an
 *    in-memory boolean for the current foreground session.
 *  - Web: not applicable. `available()` returns false so callers no-op.
 *
 * Not wired into RootNavigator yet on purpose: shipping the module + policy
 * first keeps this change reviewable, and a lock-over-everything overlay is a
 * UX decision the founder should make with a real device in hand.
 * See docs/security/APP_LOCK.md.
 */

const OPT_IN_STORAGE_KEY = 'zaff-app-lock-opt-in';

export type LockAvailability = {
  /** Hardware + enrollment are both present, and we are on a native platform. */
  available: boolean;
  /** true when the device has a fingerprint/face sensor at all. */
  hasHardware: boolean;
  /** true when at least one biometric is enrolled. */
  enrolled: boolean;
  /** 'fingerprint' | 'face' | 'iris' | 'none' */
  kind: 'fingerprint' | 'face' | 'iris' | 'none';
};

/** Reads hardware + enrollment state without prompting the user. */
export async function getLockAvailability(): Promise<LockAvailability> {
  if (Platform.OS === 'web') {
    return { available: false, hasHardware: false, enrolled: false, kind: 'none' };
  }
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      return { available: false, hasHardware: false, enrolled: false, kind: 'none' };
    }
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const kind = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
      ? 'face'
      : types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
        ? 'fingerprint'
        : types.includes(LocalAuthentication.AuthenticationType.IRIS)
          ? 'iris'
          : 'none';
    return { available: enrolled, hasHardware: true, enrolled, kind };
  } catch {
    // A thrown hardware probe must never keep the user out of the app.
    return { available: false, hasHardware: false, enrolled: false, kind: 'none' };
  }
}

/**
 * Prompts for biometrics. Resolves true only on a successful match.
 * `reason` is shown by the OS dialog — keep it short and specific.
 */
export async function authenticateForAppLock(
  reason = 'Unlock Zaff-It',
): Promise<boolean> {
  const { available } = await getLockAvailability();
  if (!available) return false;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      // Allow PIN/pattern fallback: the threat is a bystander, not a forensics
      // lab, and a device-credential fallback keeps lockouts recoverable.
      disableDeviceFallback: false,
      cancelLabel: 'Cancel',
      fallbackLabel: 'Use device PIN',
    });
    return result.success === true;
  } catch {
    return false;
  }
}

/** Opt-in flag is a plain preference (not a secret) — caller supplies storage. */
export async function isAppLockEnabled(
  getItem: (key: string) => Promise<string | null>,
): Promise<boolean> {
  const raw = await getItem(OPT_IN_STORAGE_KEY);
  if (raw !== 'true') return false;
  const { available } = await getLockAvailability();
  return available;
}

export const APP_LOCK_STORAGE_KEY = OPT_IN_STORAGE_KEY;
