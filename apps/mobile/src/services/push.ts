/**
 * Push registration (Wave 26, backlog #10): registers the device's Expo push
 * token into `device_tokens` (063) for logged-in users.
 *
 * Honest degradation — every failure path returns a status and never crashes:
 *   - demo build / web            → skip (no supabase)
 *   - placeholder EAS projectId   → skip until founder sets the real project id
 *   - permission denied           → skip (user choice respected)
 *   - no session                  → skip (registration is for logged-in users)
 *   - missing native module       → 'failed' (DOM harnesses, Expo Go limits)
 */
import { Platform } from 'react-native';

import Constants from 'expo-constants';
import type * as NotificationsNS from 'expo-notifications';

import { isSupabaseConfigured, supabase } from '@/services/supabase';

const PLACEHOLDER_PROJECT_ID = 'your-expo-eas-project-uuid';

/**
 * expo-notifications pulls native modules (ExpoApplication etc.) at import
 * time, which DOM harnesses and web don't provide — so the require stays
 * inside a guarded helper instead of module top-level.
 */
let notificationsNS: typeof NotificationsNS | null = null;
function getNotifications(): typeof NotificationsNS | null {
  if (notificationsNS) return notificationsNS;
  try {
    notificationsNS = require('expo-notifications') as typeof NotificationsNS;
    return notificationsNS;
  } catch {
    return null;
  }
}

let handlerConfigured = false;

/** Registered this session — reused at sign-out so cleanup doesn't need an
 * Expo round-trip (bounded sign-out path, CR round-2). */
let lastRegisteredToken: string | null = null;

/** Bounds a promise; resolves `fallback` if `ms` elapses first. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Foreground presentation: banner + sound + badge on the 'orders' channel. */
function configureForegroundHandler(): void {
  const Notifications = getNotifications();
  if (!Notifications || handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

async function ensureAndroidChannel(): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications || Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('orders', {
    name: 'Order updates',
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#FFC703',
  });
}

export type PushRegistrationStatus =
  | 'disabled_no_supabase'
  | 'unconfigured_project_id'
  | 'permission_denied'
  | 'no_session'
  | 'registered'
  | 'failed';

/**
 * Removes this installation's push token at sign-out (CWE-613, CR round-1):
 * must run while the session is still alive so RLS lets the delete through
 * (via the security-definer RPC). Best-effort — never blocks sign-out.
 */
export async function unregisterPushToken(): Promise<boolean> {
  try {
    if (Platform.OS === 'web' || !isSupabaseConfigured()) return false;
    const Notifications = getNotifications();
    if (!Notifications) return false;

    const extra = Constants.expoConfig?.extra as
      | { eas?: { projectId?: string } }
      | undefined;
    const projectId = extra?.eas?.projectId;
    if (!projectId || projectId === PLACEHOLDER_PROJECT_ID) return false;

    // serialize with an in-flight registration (CR r1, PR #82): a register
    // started before sign-out must settle BEFORE the token cleanup runs
    if (registrationInFlight) {
      await withTimeout(registrationInFlight.catch(() => null), 4000, null);
    }

    // Prefer the token cached from registration (no Expo round-trip); fall
    // back to fetching it, both bounded so sign-out never hangs on Expo.
    let token = lastRegisteredToken;
    if (!token) {
      const fetched = await withTimeout(
        Notifications.getExpoPushTokenAsync({ projectId }),
        2500,
        null,
      );
      token = fetched?.data ?? null;
    }
    if (!token) return false;

    const rpcCall = supabase.rpc('unregister_device_token', {
      p_expo_push_token: token,
    }) as unknown as Promise<{ error: { message: string } | null }>;
    // timeout fallback resolves as a FAILURE — a bounded cleanup must not
    // report success (and must not clear the cached token) on a timeout
    const { error } = await withTimeout(rpcCall, 2500, {
      error: { message: 'unregister timeout' },
    });
    if (!error) lastRegisteredToken = null;
    return !error;
  } catch {
    return false;
  }
}

async function doRegister(): Promise<PushRegistrationStatus> {
  try {
    if (Platform.OS === 'web' || !isSupabaseConfigured()) {
      return 'disabled_no_supabase';
    }
    const Notifications = getNotifications();
    if (!Notifications) return 'failed';

    const extra = Constants.expoConfig?.extra as
      | { eas?: { projectId?: string } }
      | undefined;
    const projectId = extra?.eas?.projectId;
    if (!projectId || projectId === PLACEHOLDER_PROJECT_ID) {
      // Founder must run `eas init` (EAS project ID deferred) — nothing to
      // register against Expo's push service yet.
      return 'unconfigured_project_id';
    }

    configureForegroundHandler();
    await ensureAndroidChannel();

    const existing = await Notifications.getPermissionsAsync();
    const granted =
      existing.granted ||
      (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return 'permission_denied';

    const { data: sess } = await supabase.auth.getSession();
    if (!sess.session?.user?.id) return 'no_session';

    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId,
    });
    if (!token) return 'failed';
    lastRegisteredToken = token;

    // Ownership-aware registration (CR round-1, CWE-613): the
    // security-definer RPC stamps user_id from auth.uid() and takes over a
    // row previously owned by another account on this device, so switching
    // accounts never fails RLS and old owners stop receiving pushes.
    const { error } = await supabase.rpc('register_device_token', {
      p_expo_push_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
      p_app_version: Constants.expoConfig?.version ?? null,
    });
    if (error) return 'failed';

    return 'registered';
  } catch {
    return 'failed';
  }
}

/**
 * Serialized registration (CR r1, PR #82): a registration started before
 * sign-out can never commit after sign-out's token cleanup — sign-out awaits
 * this same promise before unlinking. Concurrent calls share one promise.
 */
let registrationInFlight: Promise<PushRegistrationStatus> | null = null;

export function registerPushToken(): Promise<PushRegistrationStatus> {
  if (registrationInFlight) return registrationInFlight;
  registrationInFlight = doRegister().finally(() => {
    registrationInFlight = null;
  });
  return registrationInFlight;
}
