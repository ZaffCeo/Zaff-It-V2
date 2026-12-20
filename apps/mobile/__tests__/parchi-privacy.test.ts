/**
 * The parchi privacy line is only allowed to stay while it is true.
 *
 * The sheet tells the customer: _"The photo is read and then dropped — we keep the
 * items, not the image."_ That is a statement about two files, not about anyone's
 * intentions:
 *
 *   * `supabase/functions/parchi-ocr/index.ts` must not write, store or log the image;
 *   * `features/home/hooks/useParchi.ts` must keep the base64 in memory and send it
 *     once, never persist it.
 *
 * The day somebody adds `storage.from(...).upload(...)` to the OCR function — for a
 * "recent scans" feature, say — this test fails with the sentence that has to change
 * with it. A privacy promise that lives only in the dictionary is marketing; one that
 * is checked against the code is a promise.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** Comments explain history; only code can break a promise. */
function withoutComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const OCR_FN = withoutComments(read('supabase/functions/parchi-ocr/index.ts'));
const PARCHI_HOOK = withoutComments(read('apps/mobile/src/features/home/hooks/useParchi.ts'));
const SHEET = withoutComments(read('apps/mobile/src/screens/customer/home/ParchiSheet.tsx'));

test('the OCR function stores nothing: no bucket, no table, no insert', () => {
  const writes = [
    ['.storage', 'a Storage bucket call'],
    ['.from(', 'a PostgREST table call'],
    ['.insert(', 'an insert'],
    ['.upload(', 'an upload'],
    ['.upsert(', 'an upsert'],
  ] as const;
  for (const [marker, what] of writes) {
    assert.equal(
      OCR_FN.includes(marker),
      false,
      `parchi-ocr contains ${what} (${marker}) — the sheet promises the photo is not kept, ` +
        'so either remove the write or change homeParchiPhonePrivacy in all four locales',
    );
  }
});

test('the OCR function does not log the image', () => {
  /* Any console call at all is too close to one that would print the base64: the
     function is 267 lines and needs none of them. */
  assert.equal(
    /console\.(log|info|debug|error|warn)/.test(OCR_FN),
    false,
    'parchi-ocr logs — a logged base64 string is a stored photo in a log drain',
  );
});

test('the image travels as a request body and nothing else', () => {
  /* It is read from the body exactly once, into a local that is never assigned to
     anything that outlives the response. */
  const occurrences = OCR_FN.split('image_base64').length - 1;
  assert.ok(occurrences >= 1, 'the function no longer accepts an image at all');
  assert.equal(
    /image_base64[\s\S]{0,200}?\b(await\s+)?(admin|supabase)\b/.test(OCR_FN),
    false,
    'the base64 image is passed to a database client',
  );
});

test('the app keeps the photo only in memory', () => {
  assert.equal(
    /\.storage\s*\n?\s*\.from\(/.test(PARCHI_HOOK),
    false,
    'useParchi uploads the image somewhere — the sheet promises it does not',
  );
  assert.equal(
    /AsyncStorage|SecureStore|FileSystem/.test(PARCHI_HOOK),
    false,
    'useParchi writes the photo to device storage — it is meant to be in memory only',
  );
});

test('the sentence is on the screen, in all four languages, and says the same thing', async () => {
  assert.match(
    SHEET,
    /t\.homeParchiPhonePrivacy/,
    'ParchiSheet stopped rendering the privacy line',
  );

  const [en, hi, hiLatn, mwr] = await Promise.all([
    import('../src/i18n/locales/en.ts'),
    import('../src/i18n/locales/hi.ts'),
    import('../src/i18n/locales/hi-Latn.ts'),
    import('../src/i18n/locales/mwr.ts'),
  ]);
  const dicts: Record<string, Record<string, string>> = {
    en: en.en as never,
    hi: hi.hi as never,
    'hi-Latn': hiLatn.hiLatn as never,
    mwr: mwr.mwr as never,
  };

  for (const [locale, dict] of Object.entries(dicts)) {
    const line = dict.homeParchiPhonePrivacy;
    assert.ok(
      typeof line === 'string' && line.trim().length > 20,
      `${locale}: the privacy line is missing or a stub`,
    );
    if (locale !== 'en') {
      assert.notEqual(
        line,
        dicts.en.homeParchiPhonePrivacy,
        `${locale}: the line is still English`,
      );
    }
  }

  /* The English line must name both things that are true: what we do not keep, and
     who does the reading. A vague line is the thing this test exists to prevent. */
  const english = dicts.en.homeParchiPhonePrivacy.toLowerCase();
  assert.match(english, /not the image|don't keep|do not keep/);
  assert.match(english, /google/);
  assert.match(english, /cloudflare/);
});
