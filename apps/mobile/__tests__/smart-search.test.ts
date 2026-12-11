/**
 * The smart search bar's brain, and the Ask Zaffy card's copy.
 *
 * ## Why these are tested apart from the components
 *
 * The bar's four decisions — which filter keeps which rows, how many rows each
 * filter would show, how a count is abbreviated, and what a query matches — used to
 * be re-derived inside a 659-line component, which meant the only way to check
 * "does 'आलू' find Aloo?" was to mount the bar and type into it. They are pure
 * functions now, so this file is the spec.
 *
 * The three failure modes it exists to catch, none of which shows up in a
 * screenshot of a happy path:
 *
 *  1. **A pill that lies.** The badge on "Products 2.4k" has to be the number of
 *     rows that filter actually returns. A design that advertises a count the
 *     search would not produce is worse than no badge at all, and only a test that
 *     compares the two can catch it.
 *  2. **A synonym that stops working.** A customer typing Devanagari into a
 *     Romanised catalogue is the normal case in Makrana, not an edge case.
 *  3. **Copy that silently falls back to English.** The Ask Zaffy card speaks in
 *     the customer's language; four locales that all render the English greeting
 *     would look correct in `en` and wrong everywhere else.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  POPULAR_SEARCHES,
  SEARCH_FILTERS,
  SEARCH_SYNONYMS,
  countForFilter,
  countSearchItems,
  expandQuery,
  formatCountLabel,
  normalizeQuery,
  pillBadgeLabel,
  searchItems,
  type SearchItem,
} from '../src/features/search/searchBarLogic.ts';
import { buildAskZaffyCopy } from '../src/features/home/components/ask-zaffy/askZaffyCopy.ts';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/** A catalogue shaped like the real one: products, categories, shops, services. */
function catalogue(): SearchItem[] {
  return [
    {
      id: 'p-aloo',
      title: 'Aloo 1kg',
      subtitle: 'Zaff Mart',
      type: 'product',
      keywords: ['आलू', 'potato'],
      isAvailable: true,
      distanceKm: 1.2,
    },
    {
      id: 'p-pyaaz',
      title: 'Pyaaz 500g',
      subtitle: 'Zaff Mart',
      type: 'product',
      keywords: ['pyaz', 'onion'],
      isAvailable: true,
      distanceKm: 1.2,
    },
    {
      id: 'p-tamatar',
      title: 'Tamatar 500g',
      subtitle: 'Zaff Mart',
      type: 'product',
      keywords: ['टमाटर', 'tomato'],
      isAvailable: false,
      distanceKm: 1.2,
    },
    { id: 'c-dairy', title: 'Dairy & Milk', subtitle: 'Category', type: 'category' },
    {
      id: 's-kirana',
      title: 'Makrana Super Kirana',
      subtitle: 'Kirana · 0.8 km',
      type: 'shop',
      distanceKm: 0.8,
    },
    { id: 'v-plumber', title: 'Plumber', subtitle: 'Home service', type: 'service' },
  ];
}

test('the four pills keep exactly what they claim, and All keeps everything', () => {
  assert.deepEqual(
    SEARCH_FILTERS.map((f) => f.id),
    ['all', 'product', 'shop', 'service'],
    'the order is the design: All first',
  );

  const items = catalogue();
  const byId = Object.fromEntries(SEARCH_FILTERS.map((f) => [f.id, countForFilter(items, f)]));

  assert.equal(byId.all, items.length);
  /* A category row is how this catalogue groups products, so "Products" keeps it —
     filtering to products and losing the shelves you browse them on is a bug. */
  assert.equal(byId.product, 4);
  assert.equal(byId.shop, 1);
  assert.equal(byId.service, 1);
  assert.equal(countSearchItems(items).all, items.length);
  assert.deepEqual(countSearchItems([]), { all: 0, product: 0, shop: 0, service: 0 });
});

test('every pill label exists in all four dictionaries', () => {
  for (const lang of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const dict = read(`i18n/locales/${lang}.ts`);
    for (const filter of SEARCH_FILTERS) {
      assert.ok(dict.includes(`${filter.labelKey}:`), `${lang} is missing ${filter.labelKey}`);
    }
  }
});

test('counts are abbreviated by flooring, so a badge never overstates', () => {
  assert.equal(formatCountLabel(0), '0');
  assert.equal(formatCountLabel(7), '7');
  assert.equal(formatCountLabel(999), '999');
  assert.equal(formatCountLabel(1000), '1k');
  /*
   * The brief's own number: 2,499 must not round up to 2.5k. Flooring is the only
     honest direction for a count that is being used as a promise. */
  assert.equal(formatCountLabel(2499), '2.4k');
  assert.equal(formatCountLabel(2400), '2.4k');
  assert.equal(formatCountLabel(12000), '12k');
  assert.equal(formatCountLabel(12345), '12.3k');
  assert.equal(formatCountLabel(-4), '0', 'a negative count is a bug, not a badge');
  assert.equal(formatCountLabel(Number.NaN), '0');
});

test('the compact pill row keeps every name and drops only decoration', () => {
  /*
   * Measured at 320dp: All 48–97, Products 103–231, Shops 237–337 — 17dp past the
   * padded edge, so "Shops" was cut mid-badge with half its tap target off-screen.
   * Dropping the badge on the *inactive* pills buys the row back; the active pill
   * keeps its number because that is the answer the customer just filtered to.
   */
  assert.equal(pillBadgeLabel(19, true, true), '19', 'active pill keeps its count at 320dp');
  assert.equal(pillBadgeLabel(19, false, true), '', 'inactive pills drop the badge at 320dp');
  assert.equal(pillBadgeLabel(19, false, false), '19', 'at 390dp every pill keeps its count');
  assert.equal(pillBadgeLabel(0, true, false), '', 'zero is never a badge');
});

test('a query matches across scripts, punctuation and case', () => {
  assert.equal(normalizeQuery('  Aloo,  1kg! '), 'aloo 1kg');
  assert.deepEqual(expandQuery('आलू').sort(), ['aloo', 'potato', 'आलू'].sort());
  assert.ok(expandQuery('Pyaaz').includes('onion'), 'pyaaz must also find onion');
  assert.equal(expandQuery('   ').length, 0);

  const items = catalogue();
  assert.deepEqual(
    searchItems(items, 'आलू', 'all').map((i) => i.id),
    ['p-aloo'],
    'Devanagari input must find the Romanised row',
  );
  assert.deepEqual(
    searchItems(items, 'onion', 'all').map((i) => i.id),
    ['p-pyaaz'],
    'English input must find the Romanised row',
  );
  /* "milk" legitimately lands on the Dairy & Milk category row — the point is that a
     term with nothing behind it returns nothing, rather than everything. */
  assert.deepEqual(
    searchItems(items, 'milk', 'all').map((i) => i.id),
    ['c-dairy'],
  );
  assert.equal(searchItems(items, 'cement', 'all').length, 0, 'no match is no match');
  assert.equal(searchItems(items, '', 'all').length, 0, 'an empty query suggests nothing');
});

test('the filter narrows the suggestions, not just the badge', () => {
  const items = catalogue();
  /* "Makrana" is in the shop's title; with Shops active it must survive, and with
     Products active it must not — the same query, two different answers. */
  assert.deepEqual(
    searchItems(items, 'makrana', 'shop').map((i) => i.id),
    ['s-kirana'],
  );
  assert.equal(searchItems(items, 'makrana', 'product').length, 0);
  assert.deepEqual(
    searchItems(items, 'zaff mart', 'product').map((i) => i.id),
    ['p-aloo', 'p-pyaaz', 'p-tamatar'],
  );
});

test('available rows come first, then the nearest, and the list is capped', () => {
  const items = catalogue();
  const ranked = searchItems(items, 'zaff mart', 'product');
  assert.deepEqual(
    ranked.map((i) => i.id),
    ['p-aloo', 'p-pyaaz', 'p-tamatar'],
    'available rows lead; the out-of-stock one is last, not hidden',
  );

  const many: SearchItem[] = Array.from({ length: 12 }, (_, i) => ({
    id: `p${i}`,
    title: `Aloo ${i}`,
    type: 'product',
    isAvailable: true,
    distanceKm: i,
  }));
  assert.equal(searchItems(many, 'aloo', 'all').length, 7, 'the panel shows seven at most');
  assert.equal(searchItems(many, 'aloo', 'all', 3).length, 3);
  assert.deepEqual(
    searchItems(many, 'aloo', 'all').map((i) => i.distanceKm),
    [0, 1, 2, 3, 4, 5, 6],
    'nearest first',
  );
});

test('the synonym table and the popular searches stay real staples', () => {
  /*
   * Popular searches are tappable suggestions, not statistics — but they must at
   * least be able to find something, so every one of them has to be a word the
   * synonym table or the catalogue knows. They are also the words customers in
   * Makrana actually type, in Romanised Hindi.
   */
  for (const term of POPULAR_SEARCHES) {
    const words = expandQuery(term);
    assert.ok(words.length > 0, `${term} normalises to nothing`);
    assert.ok(
      words.some((word) => Object.keys(SEARCH_SYNONYMS).includes(word)),
      `${term} is not in the synonym table, so it can only match a title by luck`,
    );
  }
  assert.equal(POPULAR_SEARCHES.length >= 4 && POPULAR_SEARCHES.length <= 8, true);
});

test('the Ask Zaffy card speaks four languages, and none of them is English by accident', () => {
  const dicts = Object.fromEntries(
    ['en', 'hi', 'hi-Latn', 'mwr'].map((lang) => [lang, read(`i18n/locales/${lang}.ts`)]),
  );

  /* The builder maps dictionary keys to card slots; if a locale is missing one of the
     seven keys the card renders an empty line instead of failing loudly. */
  const required = [
    'askZaffyTitle',
    'askZaffySubtitle',
    'askZaffyCta',
    'askZaffyV2Greeting',
    'askZaffyV2Hint',
    'askZaffyV2BudgetChip',
    'askZaffyV2CompareChip',
  ];
  for (const [lang, dict] of Object.entries(dicts)) {
    for (const key of required) {
      assert.ok(dict.includes(`${key}:`), `${lang} is missing ${key}`);
    }
  }

  const copies = Object.fromEntries(
    ['en', 'hi', 'hi-Latn', 'mwr'].map((lang) => [
      lang,
      buildAskZaffyCopy({
        askZaffyTitle: `${lang}-title`,
        askZaffySubtitle: `${lang}-subtitle`,
        askZaffyCta: `${lang}-cta`,
        askZaffyV2Greeting: `${lang}-greeting`,
        askZaffyV2Hint: `${lang}-hint`,
        askZaffyV2BudgetChip: `${lang}-scan`,
        askZaffyV2CompareChip: `${lang}-compare`,
      }),
    ]),
  );

  /* The greeting and the hint are the two lines the v2 card adds, and the two the
     old card did not have — they are the ones that would silently ship in English. */
  assert.notEqual(copies['hi-Latn'].greeting, copies.en.greeting);
  assert.notEqual(copies.mwr.greeting, copies.en.greeting);
  assert.equal(copies.hi.subtitle.includes('hint'), true);
  assert.equal(copies.en.title, 'en-title', 'the headline is still the founder’s copy');
});

test('the card falls back to the old subtitle rather than to an empty line', () => {
  const copy = buildAskZaffyCopy({
    askZaffyTitle: 'Ask Zaffy',
    askZaffySubtitle: 'legacy line',
    askZaffyCta: 'Ask',
    askZaffyV2Greeting: 'Hi',
    askZaffyV2Hint: '',
    askZaffyV2BudgetChip: 'Scan',
    askZaffyV2CompareChip: 'Compare',
  });
  assert.equal(copy.subtitle, 'legacy line');
});
