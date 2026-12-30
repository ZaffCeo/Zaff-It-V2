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

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { extractPushNavigationTarget, type PushNavigationTarget } from './pushRouting';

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

/**
 * The Android channels the server routes into.
 *
 * `supabase/functions/_shared/pushChannels.ts` decides the channel for each push;
 * these are the other half of that contract, and `push-channels.test.ts` fails if
 * the two lists drift apart. The split exists because Android takes the sound from
 * the channel: one channel for everything meant a ₹40 promo buzzed exactly like
 * "your order was cancelled".
 *
 * `orders` is kept solely for an older deployed sweep that still names it — a
 * device that has it keeps working, and deleting the call would not remove the
 * channel from a phone anyway.
 */
const ANDROID_CHANNELS: ReadonlyArray<{
  id: string;
  name: string;
  importance: 'MAX' | 'HIGH' | 'DEFAULT';
  sound: 'default' | null;
  vibration?: readonly number[];
}> = [
  {
    /* The one notification whose whole value is that it is heard: the rider is at
     * the gate now. Reserved before the arrival event ships so it has a home. */
    id: 'rider_arrived',
    name: 'Rider has arrived',
    importance: 'MAX',
    sound: 'default',
    vibration: [0, 250, 150, 250],
  },
  { id: 'order_updates', name: 'Order and money updates', importance: 'HIGH', sound: 'default' },
  { id: 'quiet_updates', name: 'Offers, deals and tips', importance: 'DEFAULT', sound: null },
  { id: 'orders', name: 'Order updates', importance: 'HIGH', sound: 'default' },
];

async function ensureAndroidChannels(): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications || Platform.OS !== 'android') return;
  const importance = {
    MAX: Notifications.AndroidImportance.MAX,
    HIGH: Notifications.AndroidImportance.HIGH,
    DEFAULT: Notifications.AndroidImportance.DEFAULT,
  } as const;
  for (const channel of ANDROID_CHANNELS) {
    await Notifications.setNotificationChannelAsync(channel.id, {
      name: channel.name,
      importance: importance[channel.importance],
      sound: channel.sound,
      ...(channel.vibration ? { vibrationPattern: [...channel.vibration] } : {}),
      lightColor: BRAND_COLORS.goldenYellow,
    });
  }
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

    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    const projectId = extra?.eas?.projectId;
    if (!projectId || projectId === PLACEHOLDER_PROJECT_ID) return false;

    // serialize with an in-flight registration (CR r1, PR #82): a register
    // started before sign-out must settle BEFORE the token cleanup runs —
    // but ONLY the registration of the session being signed out (PR #83):
    // a promise started under another account is not ours to wait on
    if (activeReg) {
      const signingOutKey = await currentSessionKey();
      if (signingOutKey && activeReg.sessionKey === signingOutKey) {
        await withTimeout(
          activeReg.promise.catch(() => null),
          4000,
          null,
        );
      }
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

    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    const projectId = extra?.eas?.projectId;
    if (!projectId || projectId === PLACEHOLDER_PROJECT_ID) {
      // Founder must run `eas init` (EAS project ID deferred) — nothing to
      // register against Expo's push service yet.
      return 'unconfigured_project_id';
    }

    configureForegroundHandler();
    await ensureAndroidChannels();

    const existing = await Notifications.getPermissionsAsync();
    const granted = existing.granted || (await Notifications.requestPermissionsAsync()).granted;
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
    // The project id is recorded with the token (160): the two apps are two
    // Expo projects, and the sweep must know which one a token belongs to
    // before it can batch pushes (Expo rejects a mixed batch wholesale).
    const { error } = await supabase.rpc('register_device_token', {
      p_expo_push_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
      p_app_version: Constants.expoConfig?.version ?? null,
      p_expo_project_id: projectId,
    });
    if (error) return 'failed';

    return 'registered';
  } catch {
    return 'failed';
  }
}

/**
 * Session-scoped serialized registration (CR r1, PR #83): a registration
 * promise is bound to the account whose session started it. Another
 * account's concurrent call never reuses it (it would silently inherit the
 * first account's token binding), and sign-out awaits only the in-flight
 * registration that belongs to the session being signed out. Concurrent
 * calls under the SAME account still share one promise.
 */
interface ActiveRegistration {
  sessionKey: string;
  promise: Promise<PushRegistrationStatus>;
}
let activeReg: ActiveRegistration | null = null;

/** Current authenticated account id, or null (local storage read — fast). */
async function currentSessionKey(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export function registerPushToken(): Promise<PushRegistrationStatus> {
  return (async () => {
    const sessionKey = await currentSessionKey();
    if (!sessionKey) return 'no_session';
    // same account: share the in-flight promise (PR #82 serialization)
    if (activeReg && activeReg.sessionKey === sessionKey) return activeReg.promise;
    // different account (or previous registration settled): retire the old
    // shared handle — its outcome stays owned by its own session
    const promise = doRegister().finally(() => {
      if (activeReg && activeReg.promise === promise) activeReg = null;
    });
    activeReg = { sessionKey, promise };
    return promise;
  })();
}

export type { PushNavigationTarget };

/**
 * Subscribe to cold-start and runtime system push taps on native platforms and
 * forward resolved navigation targets to the active NavigationContainer.
 */
export function subscribePushResponses(
  onTarget: (target: PushNavigationTarget) => void,
): () => void {
  if (Platform.OS === 'web') return () => undefined;
  const Notifications = getNotifications();
  if (!Notifications) return () => undefined;

  let disposed = false;
  const handleResponse = (
    resp: {
      notification?: { request?: { content?: { data?: unknown; title?: string | null } } };
    } | null,
  ) => {
    if (disposed || !resp) return;
    const content = resp.notification?.request?.content;
    const target = extractPushNavigationTarget(content?.data, content?.title ?? null);
    if (target) onTarget(target);
  };

  void Notifications.getLastNotificationResponseAsync()
    .then((resp) => handleResponse(resp))
    .catch(() => undefined);

  const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
    handleResponse(resp);
  });

  return () => {
    disposed = true;
    sub?.remove();
  };
}
