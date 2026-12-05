/**
 * Marwari's key is `mwr`, and a customer who picked it before Pass 11 must not
 * lose their language.
 *
 * The rename from `mr` to `mwr` touched every layer at once — locale file,
 * picker, dictionary, phrase tuples, FAQ answers, DB check constraint. The
 * failure mode that worries me is not a compile error (tsc catches those) but
 * the *stored* string: someone on an older build has `"mr"` in AsyncStorage,
 * `getTranslation('mr')` misses, and the store falls back to English. They open
 * the app one day and their language is gone, with nothing in the UI to explain
 * it and no way to know it happened.
 *
 * So this file pins three things: the tag mapping (old and new codes both
 * resolve), the store migration (the literal string is rewritten), and the fact
 * that all four shipped codes still have a locale behind them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const SRC = new URL('../src/', import.meta.url);

test('every way a device can say "Marwari" resolves to the mwr key', async () => {
  const { languageForLocale } = await import('../src/i18n/detect.ts');

  /* What our own picker stores now. */
  assert.equal(languageForLocale('mwr'), 'mwr');
  /* What a phone in Makrana actually reports. */
  assert.equal(languageForLocale('mr-IN'), 'mwr');
  assert.equal(languageForLocale('mr'), 'mwr');
  assert.equal(languageForLocale('MR-in'), 'mwr');
  /* Seen in the wild in a couple of Android vendor builds. */
  assert.equal(languageForLocale('marwari'), 'mwr');

  /* And nothing else drifts into it. */
  assert.equal(languageForLocale('hi-IN'), 'hi');
  assert.equal(languageForLocale('en-IN'), 'en');
  assert.equal(languageForLocale('ta-IN'), 'en');
});

test('the cache treats mr and mwr as the same question', async () => {
  const { cacheHash, normaliseLanguageTag } = await import(
    '../../../supabase/functions/_shared/answerCache.ts'
  );

  assert.equal(normaliseLanguageTag('mr'), 'mwr');
  assert.equal(normaliseLanguageTag('mr-IN'), 'mwr');
  assert.equal(normaliseLanguageTag('marwari'), 'mwr');
  assert.equal(normaliseLanguageTag('mwr'), 'mwr');
  assert.equal(normaliseLanguageTag('hi'), 'hi');
  assert.equal(normaliseLanguageTag(null), 'en');

  /*
   * The important one: an old client sending `mr` must hit the row a new client
   * wrote as `mwr`. If these hashes differed, every pre-Pass-11 install would
   * re-buy every cached answer until it updated.
   */
  const q = 'delivery charge kitna hai';
  assert.equal(cacheHash(q, 'mr', 'customer'), cacheHash(q, 'mwr', 'customer'));
  assert.notEqual(cacheHash(q, 'mr', 'customer'), cacheHash(q, 'hi', 'customer'));
});

test('the store migration rewrites a stored "mr" instead of dropping it', () => {
  /*
   * A static check rather than a runtime one: the store module imports
   * AsyncStorage and expo modules, so it cannot be loaded under `node --test`.
   * What must not regress is that the migration still exists and still names the
   * old value — deleting either silently resets the language of every existing
   * Marwari customer to English.
   */
  const store = readFileSync(new URL('store/useAppStore.ts', SRC), 'utf8');

  assert.match(store, /version:\s*3/, 'the version must be bumped or migrate() never runs');
  assert.match(
    store,
    /language:\s*p\.language === 'mr' \? 'mwr'/,
    'the mr → mwr rewrite is what keeps an existing Marwari customer in Marwari',
  );
});

test('all four shipped codes have a locale, and Marwari is not Hindi', async () => {
  const { LAUNCHED_LANGUAGES } = await import('../src/i18n/languages.ts');
  assert.deepEqual([...LAUNCHED_LANGUAGES], ['en', 'hi', 'mwr', 'hi-Latn']);

  const i18n = await import('../src/i18n/types.ts');
  for (const code of LAUNCHED_LANGUAGES) {
    assert.ok(i18n.LANGUAGE_LABELS[code], `${code} has no picker label`);
  }
  assert.equal(i18n.LANGUAGE_LABELS.mwr.native, 'मारवाड़ी');
  /* The old key must be gone from the type, not merely deprecated. */
  assert.equal(i18n.LANGUAGE_LABELS.mr, undefined);
});
