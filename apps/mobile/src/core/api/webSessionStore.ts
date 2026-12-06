/**
 * The web half of the auth-session store.
 *
 * Kept out of `supabase.ts` on purpose: that module imports React Native and
 * `expo-secure-store`, so it cannot be loaded by `node --test` without a bundler.
 * This file imports nothing, which is what lets the behaviour below — a refused
 * write, a sign-out in another tab — be ordinary unit tests instead of source
 * regexes. The regexes are what let the first two versions of this fix ship a
 * hole: they passed whether or not the code worked.
 *
 * ## Why there are two stores
 *
 * `expo-secure-store` has no web implementation. Its calls throw and the native
 * adapter catches everything on purpose (a simulator without a keychain must not
 * crash the app), so on the web build the session was written nowhere: sign-in
 * worked once, and a reload logged the user straight back out with nothing in the
 * console. `localStorage` is the browser's answer to that.
 *
 * ## Why there is also a Map
 *
 * A browser can refuse the write — Safari private mode, "block all cookies", an
 * iframe with storage partitioned away. Then `localStorage` is useless and the
 * session must still survive for the life of the tab, or the login screen would
 * bounce the user back with no explanation. The Map carries that case.
 *
 * ## Why the Map is emptied on every successful write
 *
 * `localStorage` is shared between tabs; the Map is not. If the mirror outlived a
 * successful write, then signing out in tab A would remove the persisted key
 * while tab B's mirror kept handing back the token A had just revoked. Emptying
 * the mirror on success means one sign-out ends the session everywhere.
 */

export type SyncStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

type WebStore = {
  isStorageBlocked(): boolean;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function createWebStore(storage?: SyncStorage): WebStore {
  const memoryStore = new Map<string, string>();
  let storageBlocked = false;

  // Resolved per call: a browser can hand back undefined and later recover.
  const resolve = (): SyncStorage | undefined => storage ?? globalThis.localStorage ?? undefined;

  return {
    isStorageBlocked: (): boolean => storageBlocked,

    getItem: (key: string): string | null => {
      try {
        const stored = resolve()?.getItem(key) ?? null;
        if (stored != null) {
          // The persisted value wins; a mirror left by an earlier failure is stale.
          memoryStore.delete(key);
          return stored;
        }
        if (!storageBlocked) return null;
      } catch {
        // Reading threw: persistence is unavailable in this tab.
        storageBlocked = true;
      }
      // Only reachable when persistence was unavailable — see the header.
      return memoryStore.get(key) ?? null;
    },

    setItem: (key: string, value: string): void => {
      try {
        const store = resolve();
        if (!store) throw new Error('storage unavailable');
        store.setItem(key, value);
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
        resolve()?.removeItem(key);
      } catch {
        /* nothing to undo */
      }
    },
  };
}
