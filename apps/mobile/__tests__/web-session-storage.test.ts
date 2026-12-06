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
  assert.match(source, /memoryStore\.set\(/, 'setItem must write to the in-memory Map');
  assert.match(source, /memoryStore\.get\(/, 'getItem must fall back to the in-memory Map');
  assert.match(source, /memoryStore\.delete\(/, 'removeItem must clear the in-memory Map');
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
    source,
    /if \(stored != null\) \{[\s\S]{0,120}memoryStore\.delete\(key\)/,
    'a persisted value must evict any mirrored copy — a stale mirror is a session that outlives a sign-out',
  );
  assert.match(
    source,
    /setItem\(key, value\);\s*\n\s*memoryStore\.delete\(key\);/,
    'a successful persist must empty the mirror',
  );
  assert.match(
    source,
    /if \(!storageBlocked\) return null;/,
    'the mirror must only be read once persistence has been seen to fail',
  );
});

test('native still keeps tokens in the platform keystore', () => {
  assert.match(source, /expo-secure-store/, 'native must keep using SecureStore — encrypted at rest');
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
