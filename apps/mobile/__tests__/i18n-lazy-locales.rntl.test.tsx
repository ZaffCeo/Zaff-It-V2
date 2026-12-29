/**
 * Lazy locales — the caching and fallback rules, exercised with the real
 * dictionaries.
 *
 * The registry used to import all four languages statically: ~400 KB of Hindi,
 * Marwari and Hinglish copy parsed by every visitor, inside a 6.6 MB entry chunk.
 * Splitting them is only safe if three things stay true, and each fails silently
 * rather than loudly when it breaks:
 *
 *   1. `getTranslation` is never empty-handed. A language that has not loaded
 *      yet must answer with the *baseline dictionary*, not `undefined` — a
 *      missing dictionary paints blank text on every screen at once.
 *   2. Loading is cached. The pickers await it on tap, and three entry points
 *      (splash, login, account) must not mean three chunk requests.
 *   3. A failed chunk leaves the app readable — English — rather than blank, and
 *      can be retried rather than being cached as a permanent failure.
 *
 * The loaders are injected here instead of being the module's real `import()`
 * calls because `jest` cannot run a native dynamic import without
 * `--experimental-vm-modules`. Everything the module actually *decides* — the
 * residency check, the shared in-flight promise, the fallback, the retry — runs
 * for real; only the transport is a stand-in. That the real transport exists for
 * every launched language is asserted in `i18n-locale-splitting.test.ts`.
 */
import { en } from '../src/i18n/locales/en';
import { hi } from '../src/i18n/locales/hi';
import { mwr } from '../src/i18n/locales/mwr';
import { hiLatn } from '../src/i18n/locales/hi-Latn';
import { createLanguageRegistry } from '../src/i18n/index';

const DICTS = { hi, mwr, 'hi-Latn': hiLatn } as const;

function makeRegistry(overrides = {}) {
  const calls: Record<string, number> = { hi: 0, mwr: 0, 'hi-Latn': 0 };
  const registry = createLanguageRegistry(en, {
    hi: () => {
      calls.hi += 1;
      return Promise.resolve(DICTS.hi);
    },
    mwr: () => {
      calls.mwr += 1;
      return Promise.resolve(DICTS.mwr);
    },
    'hi-Latn': () => {
      calls['hi-Latn'] += 1;
      return Promise.resolve(DICTS['hi-Latn']);
    },
    ...overrides,
  });
  return { registry, calls };
}

test('only the baseline is resident before anything asks for more', () => {
  const { registry } = makeRegistry();
  expect(registry.isLanguageLoaded('en')).toBe(true);
  expect(registry.loadedLanguages()).toEqual(['en']);
  for (const language of ['hi', 'mwr', 'hi-Latn'] as const) {
    expect(registry.isLanguageLoaded(language)).toBe(false);
  }
});

test('an unloaded language answers with the baseline dictionary, never undefined', () => {
  const { registry } = makeRegistry();
  const fallback = registry.getTranslation('mwr');
  expect(fallback.cartSafeGuarantee).toBe(en.cartSafeGuarantee);
  // A partial dictionary would be the dangerous shape; this catches a refactor
  // that returns `{}` instead of the whole baseline.
  expect(Object.keys(fallback).length).toBe(Object.keys(en).length);
});

test('three concurrent loads of one language share a single fetch', async () => {
  const { registry, calls } = makeRegistry();
  await Promise.all([
    registry.loadLanguage('hi'),
    registry.loadLanguage('hi'),
    registry.loadLanguage('hi'),
  ]);
  expect(calls.hi).toBe(1);
  expect(registry.isLanguageLoaded('hi')).toBe(true);
  expect(registry.getTranslation('hi')).toBe(hi);
  expect(registry.getTranslation('hi').cartSafeGuarantee).not.toBe(en.cartSafeGuarantee);
});

test('loading the baseline is free and calls no loader', async () => {
  const { registry, calls } = makeRegistry();
  await registry.loadLanguage('en');
  expect(calls).toEqual({ hi: 0, mwr: 0, 'hi-Latn': 0 });
  expect(registry.loadedLanguages()).toEqual(['en']);
});

test('every language loads to its own dictionary', async () => {
  const { registry } = makeRegistry();
  await Promise.all([
    registry.loadLanguage('hi'),
    registry.loadLanguage('mwr'),
    registry.loadLanguage('hi-Latn'),
  ]);
  expect([...registry.loadedLanguages()].sort()).toEqual(['en', 'hi', 'hi-Latn', 'mwr']);
  for (const language of ['en', 'hi', 'mwr', 'hi-Latn'] as const) {
    expect(registry.getTranslation(language)).toBe(language === 'en' ? en : DICTS[language]);
  }
});

test('a failed chunk leaves English readable and can be retried', async () => {
  let attempt = 0;
  const { registry } = makeRegistry({
    mwr: () => {
      attempt += 1;
      return attempt === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(DICTS.mwr);
    },
  });

  await registry.loadLanguage('mwr');
  expect(registry.isLanguageLoaded('mwr')).toBe(false);
  expect(registry.getTranslation('mwr')).toBe(en);

  // The failure is not cached as a failure: a reconnect gets a real attempt.
  await registry.loadLanguage('mwr');
  expect(attempt).toBe(2);
  expect(registry.getTranslation('mwr')).toBe(mwr);
});
