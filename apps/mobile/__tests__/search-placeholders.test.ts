/**
 * The rotating search placeholder — logic, and the four dictionaries it reads.
 *
 * The logic half is plain functions, so it is `node --test` and not Jest: the
 * rotation rules (wrap, pause, reset) are the part that breaks silently, and they
 * break the same way in a browser as they do here.
 *
 * The data half reads the locale files as text. That is deliberate: importing
 * `i18n/locales/*.ts` drags the whole dictionary graph (and its legal copy) into a
 * test that only needs to know whether eight lines exist in four languages. A
 * regex over the file proves the same thing without a fake module graph.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  PLACEHOLDER_ROTATION_MS,
  SEARCH_PLACEHOLDER_KEYS,
  nextPlaceholderIndex,
  placeholderAt,
  placeholderLines,
  shouldRotate,
} from '../src/features/search/searchPlaceholders.ts';

const here = dirname(fileURLToPath(import.meta.url));

test('the beat is 2.8 s, as directed', () => {
  assert.equal(PLACEHOLDER_ROTATION_MS, 2800);
});

test('a complete dictionary yields eight lines in order', () => {
  const dictionary = Object.fromEntries(
    SEARCH_PLACEHOLDER_KEYS.map((key, i) => [key, `line ${i + 1}`]),
  );
  assert.deepEqual(placeholderLines(dictionary), [
    'line 1',
    'line 2',
    'line 3',
    'line 4',
    'line 5',
    'line 6',
    'line 7',
    'line 8',
  ]);
});

test('blank and missing lines are dropped, not rendered as an empty field', () => {
  assert.deepEqual(placeholderLines({ searchPlaceholder1: '  ', searchPlaceholder2: 'ok' }), [
    'ok',
  ]);
});

test('a dictionary with nothing at all still yields one line', () => {
  const lines = placeholderLines({});
  assert.equal(lines.length, 1);
  assert.ok(lines[0].length > 0);
});

test('placeholderAt wraps, tolerates a stale index and never returns empty', () => {
  const lines = ['a', 'b', 'c'];
  assert.equal(placeholderAt(lines, 0), 'a');
  assert.equal(placeholderAt(lines, 3), 'a');
  assert.equal(placeholderAt(lines, 7), 'b');
  assert.equal(placeholderAt(lines, -1), 'c');
  assert.equal(placeholderAt(lines, Number.NaN), 'a');
  assert.equal(placeholderAt([], 5).length > 0, true);
});

test('the index advances and wraps', () => {
  assert.equal(nextPlaceholderIndex(0, 8), 1);
  assert.equal(nextPlaceholderIndex(7, 8), 0);
  assert.equal(nextPlaceholderIndex(0, 1), 0);
  assert.equal(nextPlaceholderIndex(3, 0), 0);
});

test('rotation runs only when the field is empty, unfocused and animate-able', () => {
  const base = { value: '', focused: false, lineCount: 8, reducedMotion: false };
  assert.equal(shouldRotate(base), true);
  assert.equal(shouldRotate({ ...base, focused: true }), false);
  assert.equal(shouldRotate({ ...base, value: 'aam' }), false);
  assert.equal(shouldRotate({ ...base, value: '   ' }), true);
  assert.equal(shouldRotate({ ...base, reducedMotion: true }), false);
  assert.equal(shouldRotate({ ...base, lineCount: 1 }), false);
});

/**
 * The founder's list, verbatim. If a line is edited, this test is where the
 * decision gets recorded — a curated placeholder is copy, not a detail.
 */
const CURATED: Record<string, string[]> = {
  en: [
    'Search anything...',
    'Fresh fruits...',
    'Need something?',
    'Daily essentials...',
    'Fresh vegetables...',
    'Something tasty?',
    'Milk & dairy...',
    'Find your favourites...',
  ],
  hi: [
    'कुछ भी खोजें...',
    'ताज़े फल खोजें...',
    'कुछ चाहिए?',
    'रोज़ का सामान...',
    'ताज़ी सब्ज़ियाँ...',
    'कुछ चटपटा चाहिए?',
    'दूध और डेयरी...',
    'अपनी पसंद खोजें...',
  ],
  'hi-Latn': [
    'Kuch bhi khojo...',
    'Fresh fruits dhoondho...',
    'Kuch chahiye?',
    'Roz ka samaan...',
    'Taazi sabziyan...',
    'Kuch chatpata chahiye?',
    'Doodh aur dairy...',
    'Apni pasand dhoondho...',
  ],
  mwr: [
    'काई भी खोजो...',
    'ताजा फल खोजो...',
    'कांई चाहिजे?',
    'रोज़ रो सामान...',
    'ताजी सब्जी...',
    'कांई चटपटो चाहिजे?',
    'दूध अर डेयरी...',
    'थारी पसंद खोजो...',
  ],
};

for (const [locale, lines] of Object.entries(CURATED)) {
  test(`${locale}: all eight curated lines are in the dictionary`, () => {
    const source = readFileSync(join(here, `../src/i18n/locales/${locale}.ts`), 'utf8');
    lines.forEach((line, index) => {
      const key = `searchPlaceholder${index + 1}`;
      const match = new RegExp(`${key}:\\s*'([^']*)'`).exec(source);
      assert.ok(match, `${locale}.ts is missing ${key}`);
      assert.equal(match[1], line, `${locale}.ts ${key} does not match the curated line`);
    });
  });
}

test('no language mixes scripts: English and Hinglish stay Latin, Hindi and Marwari stay Devanagari', () => {
  const devanagari = /[\u0900-\u097F]/;
  for (const locale of ['en', 'hi-Latn']) {
    for (const line of CURATED[locale]) {
      assert.equal(devanagari.test(line), false, `${locale} line "${line}" contains Devanagari`);
    }
  }
  for (const locale of ['hi', 'mwr']) {
    for (const line of CURATED[locale]) {
      assert.equal(devanagari.test(line), true, `${locale} line "${line}" is not Devanagari`);
    }
  }
});
