import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co';
const SUPABASE_ANON_KEY_VALUE =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key';

/**
 * Expo SecureStore adapter for Supabase Auth session persistence.
 * Keeps JWTs encrypted at rest on Android Keystore / iOS Keychain.
 *
 * WEB IS DIFFERENT — and this used to be a silent bug.
 *
 * `expo-secure-store` has no web implementation: every call throws, and the
 * `catch` blocks below swallow it. On the web build that meant `getItem`
 * always returned null, so a session could never be restored — signing in
 * worked once and a page reload logged the user straight back out. Nothing
 * logged, because the failure was "handled".
 *
 * Browsers get `localStorage` instead. It is not encrypted, so the web
 * dashboard needs its own session hygiene (idle timeout, TOTP for admin,
 * global sign-out) — see docs/APP_STRUCTURE_DECISION.md §5.
 */
const isWeb = Platform.OS === 'web';

/**
 * In-tab fallback for when the browser refuses `localStorage` (Safari private
 * mode, "block all cookies", an iframe with storage partitioned away).
 *
 * Without this the session is written nowhere at all: the login succeeds, the
 * write silently fails, and the very next read — in the same tab, milliseconds
 * later — returns null. That is a login that appears to work and then dumps the
 * user on the sign-in screen with nothing in the console.
 *
 * A Map keeps the session alive for the life of the tab. It will not survive a
 * reload, which is honest: persistence was not available.
 */
const memoryStore = new Map<string, string>();

let storageBlocked = false;

/**
 * True when the browser refused persistent storage and the session lives only in
 * this tab. Nothing in the app needs to branch on it yet, but the login screen
 * will want it ("you will be signed out when you close this tab") and a silent
 * boolean is how the original bug stayed invisible.
 */
export const isWebStorageBlocked = (): boolean => storageBlocked;

/**
 * `localStorage` is the source of truth whenever it works. The Map is a mirror
 * used only when a write is refused.
 *
 * The mirror is deliberately emptied on every successful write, and that is a
 * security property rather than tidiness. `localStorage` is shared between tabs;
 * the Map is not. Suppose the user signs out in tab A — the persisted key is
 * removed, but tab B's Map would still hold the old session and hand back an
 * access token the user just revoked. With the mirror emptied on success, tab B's
 * read finds nothing persisted and nothing mirrored, so one sign-out ends the
 * session everywhere.
 */
const webStore = {
  getItem: (key: string): string | null => {
    try {
      const stored = globalThis.localStorage?.getItem(key);
      if (stored != null) {
        // The persisted value wins; a mirror left from an earlier failure is stale.
        memoryStore.delete(key);
        return stored;
      }
      if (!storageBlocked) return null;
    } catch {
      // Reading threw: persistence is unavailable in this tab.
      storageBlocked = true;
    }
    // Only reached when persistence was unavailable — see the comment above.
    return memoryStore.get(key) ?? null;
  },
  setItem: (key: string, value: string): void => {
    try {
      globalThis.localStorage?.setItem(key, value);
      memoryStore.delete(key);
      return;
    } catch {
      // Refused (quota, private mode, partitioned iframe): this tab's Map carries it.
      storageBlocked = true;
      memoryStore.set(key, value);
    }
  },
  removeItem: (key: string): void => {
    memoryStore.delete(key);
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      /* nothing to undo */
    }
  },
};

const ExpoSecureStoreAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // SecureStore can fail on simulators without keychain; fail gracefully
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Ignore deletion errors
    }
  },
};

export const supabase: SupabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY_VALUE,
  {
    auth: {
      storage: isWeb ? webStore : ExpoSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

export const SUPABASE_ANON_KEY = SUPABASE_ANON_KEY_VALUE;

// Fail loudly instead of silently degrading to demo mode: a production build
// with missing/placeholder config is a release blocker, not a soft state.
if (process.env.EXPO_PUBLIC_ENV === 'production' && !isSupabaseConfigured()) {
  throw new Error(
    'ZAFF-IT misconfigured: EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY missing in a production build.',
  );
}
export const SUPABASE_FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;

export type FreshSession = {
  /** Valid access token: user JWT when a session exists (refreshed if near expiry), else the public anon key. */
  token: string;
  mode: 'user' | 'anon';
  /** True when the user WAS signed in but the refresh failed — caller should offer re-authentication. */
  needsReauth: boolean;
};

/**
 * Returns a guaranteed-fresh Supabase session token for edge-function calls.
 *
 * Root-cause fix for "Invalid or expired Supabase JWT": supabase-js
 * `getSession()` returns the PERSISTED token without refreshing it, so calls
 * made after the 1-hour access-token lifetime ship an expired bearer. This
 * helper refreshes proactively (expiry < 60s) and reports when the user must
 * re-authenticate instead of silently degrading.
 *
 * Falls back to the public anon key only for demo sessions (no user session
 * at all) — edge functions gate that behind ALLOW_ZAFFY_ANON separately.
 */
export async function ensureFreshSession(): Promise<FreshSession> {
  if (!isSupabaseConfigured()) {
    return { token: SUPABASE_ANON_KEY_VALUE, mode: 'anon', needsReauth: false };
  }
  let session = (await supabase.auth.getSession()).data.session;
  const expiresAtMs = (session?.expires_at ?? 0) * 1000;
  const needsRefresh = !session || expiresAtMs - Date.now() < 60_000;
  if (needsRefresh && session) {
    try {
      const { data: refreshed } = await supabase.auth.refreshSession();
      session = refreshed.session ?? session;
    } catch {
      // refresh failed — kept the stale session; needsReauth decided below
    }
  }
  if (session?.access_token) {
    const stillStale =
      ((session.expires_at ?? 0) * 1000) - Date.now() < 60_000 && needsRefresh;
    return { token: session.access_token, mode: 'user', needsReauth: stillStale };
  }
  // No session at all: genuine demo/anon mode (not a failed refresh of a user)
  return { token: SUPABASE_ANON_KEY_VALUE, mode: 'anon', needsReauth: false };
}

export function isSupabaseConfigured(): boolean {
  return (
    Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) &&
    !SUPABASE_URL.includes('your-project-ref') &&
    !SUPABASE_URL.includes('placeholder')
  );
}
