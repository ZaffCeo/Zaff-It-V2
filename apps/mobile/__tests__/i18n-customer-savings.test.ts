/**
 * The cart's savings line, in the languages a Makrana customer actually reads.
 *
 * `FreeDeliveryMeter` renders "You save ₹41 on delivery" under the progress bar.
 * Until this file existed the sentence was a raw template literal, so it stayed
 * English inside a Hindi cart — and nothing failed, because a missing catalogue
 * entry falls back to the source text by design. `i18n:check` proves the string is
 * *named* in the catalogue; it cannot see that a translation drops the amount, or
 * that a language was left out. Those are the failures pinned here.
 *
 * The catalogue is read as text, not imported: the phrase files import
 * neighbours without file extensions, which Metro resolves and Node does not.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SOURCE = 'You save {x0} on delivery';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
/*
 * The catalogue is spread over one file per subject (`customer.ts`, `ops.ts`, …)
 * and composed in `catalog.ts`; text-searching only `index.ts` found nothing once
 * the data moved out of it. Read them all — the entry for a given key lives in
 * exactly one of them, and this test only cares that it exists.
 */
const catalogue = [
  'catalog.ts',
  'extra.ts',
  'customer.ts',
  'ops.ts',
  'app-customer.ts',
  'app-flows.ts',
  'app-ops.ts',
  'app-home-hero.ts',
]
  .map((file) => read(`../src/i18n/phrases/${file}`))
  .join('\n');
const screen = read('../src/features/cart/components/FreeDeliveryMeter.tsx');

/** The `{ hi, hi-Latn, mwr }` block for one catalogue key. */
function entryFor(key: string, text = catalogue): string | null {
  const at = text.indexOf(`'${key}': {`);
  if (at === -1) return null;
  const end = text.indexOf('\n  },', at);
  return text.slice(at, end === -1 ? text.length : end);
}

test('the delivery-savings line exists in the catalogue', () => {
  assert.ok(
    entryFor(SOURCE) !== null,
    `no catalogue entry for "${SOURCE}" — the meter would render English in every language`,
  );
});

test('every shipped language translates it and keeps the amount', () => {
  const entry = entryFor(SOURCE) ?? '';
  for (const locale of ['hi:', "'hi-Latn':", 'mwr:']) {
    const at = entry.indexOf(locale);
    assert.notEqual(at, -1, `${locale} is missing from the savings line`);
    const line = entry.slice(at, entry.indexOf('\n', at));
    assert.ok(line.includes('{x0}'), `${locale} dropped the {x0} slot — the amount would vanish`);
    assert.ok(
      !/\{x0\} ?on delivery/.test(line),
      `${locale} still contains the English sentence instead of a translation`,
    );
  }
});

test('the screen goes through the catalogue with that exact string', () => {
  /* A typo in the screen is how the line silently returns to English: the lookup
     misses and the fallback is perfectly good English. */
  assert.ok(
    screen.includes(`translateTemplate('${SOURCE}'`),
    'FreeDeliveryMeter no longer calls translateTemplate with the pinned source string',
  );
  assert.ok(
    !screen.includes('on delivery`'),
    'a raw template literal still builds this sentence — it will not be translated',
  );
});
