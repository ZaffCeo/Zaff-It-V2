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

export async function registerPushToken(): Promise<PushRegistrationStatus> {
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

    const { error } = await supabase.from('device_tokens').upsert(
      {
        expo_push_token: token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        app_version: Constants.expoConfig?.version ?? null,
      },
      { onConflict: 'expo_push_token' },
    );
    if (error) return 'failed';

    return 'registered';
  } catch {
    return 'failed';
  }
}
