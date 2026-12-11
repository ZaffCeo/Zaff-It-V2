/**
 * The web session must survive a page reload.
 *
 * `expo-secure-store` has no web implementation. Its calls throw, and the
 * adapter in `core/api/supabase.ts` catches everything on purpose (a simulator
 * without a keychain must not crash the app). The two facts together meant a
 * web sign-in worked exactly once: `getItem` returned null on the next load, so
 * the session was never restored and the user was silently logged out. No log,
 * no error, because every failure was "handled".
 *
 * This test is a textual guard, deliberately: the bug is not in behaviour that a
 * unit test can reach (there is no browser here), it is in which storage the
 * client is wired to. So it asserts the wiring itself —
 *
 *   1. the module branches on Platform.OS === 'web'
 *   2. a browser storage adapter exists and touches localStorage
 *   3. the client's `storage` option is the branch, not the SecureStore adapter
 *      unconditionally
 *   4. the native path still uses SecureStore (we must not trade one bug for a
 *      plaintext token on Android)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, '..', 'src', 'core', 'api', 'supabase.ts'), 'utf8');
const storeSource = readFileSync(
  join(here, '..', 'src', 'core', 'api', 'webSessionStore.ts'),
  'utf8',
);

/**
 * A stand-in for `localStorage`.
 *
 * `blocked` reproduces Safari private mode / "block all cookies" / a partitioned
 * iframe, where the write throws. `shared` is the same object two "tabs" can
 * point at, which is what makes the cross-tab sign-out case testable.
 */
const fakeStorage = (opts: { blocked?: boolean } = {}) => {
  const data = new Map<string, string>();
  const store = {
    blocked: opts.blocked ?? false,
    getItem: (k: string) => {
      if (store.blocked) throw new Error('storage blocked');
      return data.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (store.blocked) throw new Error('storage blocked');
      data.set(k, v);
    },
    removeItem: (k: string) => {
      if (store.blocked) throw new Error('storage blocked');
      data.delete(k);
    },
  };
  return store;
};

test('the web build persists its session (SecureStore has no web implementation)', () => {
  assert.match(
    source,
    /Platform\.OS === 'web'/,
    'supabase.ts must branch on the platform — without it the web build has no session storage at all',
  );

  assert.match(source, /localStorage/, 'the web branch must use localStorage');

  assert.match(
    source,
    /storage:\s*isWeb\s*\?\s*webStore\s*:\s*ExpoSecureStoreAdapter/,
    'auth.storage must be the platform branch; an unconditional SecureStore adapter logs the web build out on every reload',
  );
});

test('a browser that blocks storage still keeps the session for the tab', () => {
  // The memory fallback is the difference between "login works, reload loses it"
  // and "login never works at all". Safari private mode and 'block all cookies'
  // both throw on setItem.
  assert.match(storeSource, /memoryStore\.set\(/, 'setItem must write to the in-memory Map');
  assert.match(storeSource, /memoryStore\.get\(/, 'getItem must fall back to the in-memory Map');
  assert.match(storeSource, /memoryStore\.delete\(/, 'removeItem must clear the in-memory Map');
  assert.match(
    source,
    /isWebStorageBlocked/,
    'the blocked state must be observable — a silent boolean is how this bug hid',
  );
});

test('a sign-out in another tab cannot come back from the mirror', () => {
  // localStorage is shared between tabs, the Map is not. If the mirror survived a
  // successful write, tab B would keep serving the token tab A just revoked.
  assert.match(
    storeSource,
    /if \(stored != null\) \{[\s\S]{0,140}memoryStore\.delete\(key\)/,
    'a persisted value must evict any mirrored copy — a stale mirror is a session that outlives a sign-out',
  );
  assert.match(
    storeSource,
    /setItem\(key, value\);\s*\n\s*memoryStore\.delete\(key\);/,
    'a successful persist must empty the mirror',
  );
  assert.match(
    storeSource,
    /if \(!storageBlocked\) return null;/,
    'the mirror must only be read once persistence has been seen to fail',
  );
});

test('native still keeps tokens in the platform keystore', () => {
  assert.match(
    source,
    /expo-secure-store/,
    'native must keep using SecureStore — encrypted at rest',
  );
  assert.match(
    source,
    /SecureStore\.(getItemAsync|setItemAsync|deleteItemAsync)/,
    'the native adapter must call SecureStore directly',
  );
  assert.doesNotMatch(
    source,
    /storage:\s*webStore\s*,/,
    'localStorage must never be the only storage — that would put Android tokens in plaintext',
  );
});

// ---------------------------------------------------------------------------
// Behaviour, not source patterns. Verified by mutation: each of these fails if
// the store regresses to a version it has actually shipped.
//
//   mirror survives a successful write   -> the cross-tab test fails
//   getItem returns null before the mirror -> 2 tests fail (Safari private mode
//                                            and the same-tab read-back)
//   removeItem leaves persistence alone   -> 2 tests fail
//
// That is the property the source regexes never had: they passed against every
// broken version above. The factory takes its storage, so a refused
// write and a second tab are ordinary inputs.
// ---------------------------------------------------------------------------

test('a normal write is readable back from persistence', async () => {
  const { createWebStore } = await import('../src/core/api/webSessionStore.ts');
  const storage = fakeStorage();
  const store = createWebStore(storage);

  store.setItem('sb-session', 'token');
  assert.equal(storage.getItem('sb-session'), 'token', 'the value must reach persistence');
  assert.equal(store.getItem('sb-session'), 'token');
  assert.equal(store.isStorageBlocked(), false);
});

test('a refused write still reads back in the same tab', async () => {
  const { createWebStore } = await import('../src/core/api/webSessionStore.ts');
  const store = createWebStore(fakeStorage({ blocked: true }));

  store.setItem('sb-session', 'token');
  // This is the whole point of the mirror: sign-in must not bounce back to the
  // login screen because Safari said no.
  assert.equal(store.getItem('sb-session'), 'token');
  assert.equal(store.isStorageBlocked(), true);
});

test("a sign-out in another tab cannot be undone by this tab's mirror", async () => {
  const { createWebStore } = await import('../src/core/api/webSessionStore.ts');
  const shared = fakeStorage();

  const tabA = createWebStore(shared);
  const tabB = createWebStore(shared);

  // Both tabs write, and B writes LAST — so B's own mirror is the one that could
  // betray it. If a successful write left anything in the mirror, A's removeItem
  // would clear A's mirror but not B's, and B would hand the token back.
  tabA.setItem('sb-session', 'token-a');
  tabB.setItem('sb-session', 'token-b');
  assert.equal(tabB.getItem('sb-session'), 'token-b', 'B sees its own write');

  tabA.removeItem('sb-session');
  assert.equal(tabB.getItem('sb-session'), null, 'the revoked session must not come back');
});

test('removeItem clears the mirror when storage is blocked', async () => {
  const { createWebStore } = await import('../src/core/api/webSessionStore.ts');
  const storage = fakeStorage({ blocked: true });
  const store = createWebStore(storage);

  store.setItem('sb-session', 'token');
  store.removeItem('sb-session');
  assert.equal(store.getItem('sb-session'), null);
});

test('removeItem clears persistence when storage works', async () => {
  const { createWebStore } = await import('../src/core/api/webSessionStore.ts');
  // Unblocked on purpose: the blocked case above cannot see a broken persistent
  // removal, because nothing was ever written to persistence to remove.
  const storage = fakeStorage();
  const store = createWebStore(storage);

  store.setItem('sb-session', 'token');
  assert.equal(storage.getItem('sb-session'), 'token', 'it was written');

  store.removeItem('sb-session');
  assert.equal(storage.getItem('sb-session'), null, 'the persisted copy must be gone too');
  assert.equal(store.getItem('sb-session'), null);
});
