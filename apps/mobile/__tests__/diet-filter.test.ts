/**
 * Veg / non-veg is a claim, not a decoration — so the claim is tested.
 *
 * Three failures are possible and only one of them is loud:
 *
 *   1. the migration ships a column the app never reads (silent);
 *   2. `NULL` gets folded into "veg" somewhere on the way to the screen, so an
 *      unchecked item wears a green square (silent, and the wrong way round:
 *      it is a claim about what a person is eating);
 *   3. the filter runs on the 40 rows the client holds instead of the match set,
 *      so page two empties and the count lies (visible, late, and only to
 *      whoever scrolled).
 *
 * These tests read the source — the migration, the RPC call sites and the two
 * dictionaries — because that is where each of those decisions actually lives.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { dietParam, isBrown, parseDiet } from '../src/features/catalogue/diet.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const MIGRATION = read('infrastructure/database/205_diet_marks_and_search_filter.sql');
const SEARCH_SCREEN = read('apps/mobile/src/screens/customer/discovery/UniversalSearchScreen.tsx');
const LOCALES = ['en', 'hi', 'mwr', 'hi-Latn'] as const;

test('the third state exists, and nothing else becomes a diet', () => {
  assert.equal(parseDiet('veg'), 'veg');
  assert.equal(parseDiet('non_veg'), 'non_veg');
  assert.equal(parseDiet('egg'), 'egg');

  /* Every one of these is "we do not know", and each has a way of reaching the
   * client: a missing column, a left join, an empty string, a future value. */
  for (const unknown of [null, undefined, '', 'unknown', 'VEG', 0, false]) {
    assert.equal(parseDiet(unknown), null, `${JSON.stringify(unknown)} must not become a claim`);
  }
});

test('egg draws brown — the customer is choosing between two squares', () => {
  assert.equal(isBrown('veg'), false);
  assert.equal(isBrown('non_veg'), true);
  assert.equal(isBrown('egg'), true);
  assert.equal(isBrown(null), false);
});

test('the filter param never sends the word "all" to the database', () => {
  assert.equal(dietParam('all'), null, 'the RPC default is the un-filtered search');
  assert.equal(dietParam('veg'), 'veg');
  assert.equal(dietParam('non_veg'), 'non_veg');
});

test('the row mapper sends dietary through the parser, not through a cast', () => {
  /* `searchData.ts` imports `@/…`, so a node test cannot load it — it is read
   * instead. The assertion that matters is that the mapper calls `parseDiet`
   * rather than asserting the column's type: a cast would let "unknown" through
   * and draw a mark on an unchecked row. */
  const source = read('apps/mobile/src/screens/customer/discovery/searchData.ts');
  assert.ok(
    source.includes('dietary: parseDiet(row.dietary)'),
    'the mapper must parse the value; `as SearchDiet` would be a claim about data nobody checked',
  );
});

test('the migration corrects the data and adds the constraint', () => {
  assert.ok(
    MIGRATION.includes("check (dietary is null or dietary in ('veg', 'non_veg', 'egg'))"),
    'the three states must be enforced by the database, not by callers',
  );
  assert.ok(
    MIGRATION.includes('set is_veg = true') && MIGRATION.includes('poha'),
    'the four poha rows must be corrected — they are the reason this file exists',
  );
  /* The correction is scoped to the poha aisle by slug and by name, so it cannot
   * touch a different product that happens to be flagged. */
  assert.ok(MIGRATION.includes("slug = 'poha-sooji'"));
  assert.ok(MIGRATION.includes("p.name ilike '%poha%' or p.name ilike '%chiwda%'"));
});

test('the RPC filters before it paginates, and only over recorded rows', () => {
  assert.ok(MIGRATION.includes('p_diet        text default null'), 'p_diet must be defaulted');
  assert.ok(
    MIGRATION.includes("(v_diet = 'veg' and p.dietary = 'veg')"),
    'veg means recorded veg — a NULL row is not veg',
  );
  assert.ok(
    MIGRATION.includes("(v_diet = 'non_veg' and p.dietary in ('non_veg', 'egg'))"),
    'the brown filter includes egg',
  );
  /* The diet predicate sits in `matched`, i.e. before `ordered`/LIMIT, which is
   * what makes total_count honest. */
  const matched = MIGRATION.indexOf('matched as (');
  const ordered = MIGRATION.indexOf('ordered as (');
  const dietPredicate = MIGRATION.indexOf("(v_diet = 'veg' and p.dietary = 'veg')");
  assert.ok(matched > 0 && ordered > matched, 'the CTE order changed');
  assert.ok(
    dietPredicate > matched && dietPredicate < ordered,
    'the diet filter must be inside `matched`, before LIMIT — not applied to a page',
  );
  assert.ok(
    MIGRATION.includes('revoke all on function public.search_products'),
    'a replaced function resets its ACL: the revoke must follow the replace',
  );
});

test('the screen sends the filter to the server, on both the first page and more', () => {
  const pages = SEARCH_SCREEN.split("supabase.rpc('search_products'").length - 1;
  assert.equal(pages, 2, 'expected exactly two search call sites (first page, load more)');
  assert.equal(
    (SEARCH_SCREEN.match(/p_diet: dietParam\(dietFilter\)/g) ?? []).length,
    2,
    'both pages must carry the filter, or page two silently changes the question',
  );
  assert.ok(
    /guard\.diet === pageGuardRef\.current\.diet/.test(SEARCH_SCREEN),
    'a "load more" page must belong to the same filter that asked for it',
  );
});

test('the filter and the mark are in all four dictionaries', () => {
  const keys = [
    'dietFilterAll',
    'dietFilterVeg',
    'dietFilterNonVeg',
    'dietMarkVeg',
    'dietMarkNonVeg',
  ];
  for (const locale of LOCALES) {
    const source = read(`apps/mobile/src/i18n/locales/${locale}.ts`);
    for (const key of keys) {
      assert.ok(source.includes(`${key}:`), `${locale}.ts is missing ${key}`);
    }
  }
});
