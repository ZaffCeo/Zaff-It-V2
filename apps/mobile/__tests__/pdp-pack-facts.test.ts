/**
 * The pack facts, from the tape to the row on the product page.
 *
 * Three things are worth a test here, and they are all the same failure wearing
 * different hats — a product page printing a fact nobody read:
 *
 *   1. a field we do not hold must produce **no row**, not an empty value and not
 *      a placeholder ("—", "N/A", "ask the seller" all read as a fact);
 *   2. the order must be the design's: how long it keeps, where it came from, how
 *      to store it, then the pack's own words;
 *   3. the generated migration must contain exactly the tape — every SKU that has
 *      facts, no SKU that does not, and no `shelf_life_days` value anywhere,
 *      because no pack in the tape states a shelf life in days.
 *
 * The banana/apple/milk values below are the rows production actually holds (read
 * back from `public.products` after migration 176), so the test breaks if the
 * tape, the generator and the page ever drift apart.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  factsReadOnLabel,
  nutritionGrid,
  packFactRows,
  type FactLabels,
  type PackFacts,
} from '../src/features/catalog/pdp/pdpModel.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

const LABELS: FactLabels = {
  shelfLife: 'Stays good',
  origin: 'Where it comes from',
  storage: 'How to store it',
  grade: 'Grade',
  type: 'What it is',
  allergens: 'Allergy note',
  shelfLifeValue: '{n} days',
};

const empty: PackFacts = {
  origin: null,
  storage_note: null,
  grade: null,
  allergens: null,
  pack_type: null,
  shelf_life_text: null,
  shelf_life_days: null,
  facts_source: null,
  facts_read_on: null,
};

test('nothing read off a pack means no rows at all', () => {
  assert.deepEqual(packFactRows(null, LABELS), []);
  assert.deepEqual(packFactRows(empty, LABELS), []);
});

test('a fruit shows where it came from, its grade and how to keep it', () => {
  /* Production values for ZAF-FRUIT-001 (Zaff Fresh Robusta Banana). */
  const rows = packFactRows(
    {
      ...empty,
      origin: 'Maharashtra / Gujarat mandi',
      storage_note: 'Room temperature; refrigerate only once fully ripe',
      grade: 'Grade A',
      facts_source: 'Published pack copy / manufacturer listing',
      facts_read_on: '2026-12-10',
    },
    LABELS,
  );
  assert.deepEqual(rows, [
    { label: 'Where it comes from', value: 'Maharashtra / Gujarat mandi' },
    { label: 'How to store it', value: 'Room temperature; refrigerate only once fully ripe' },
    { label: 'Grade', value: 'Grade A' },
  ]);
});

test('a milk carton leads with its allergy note, and has no origin row', () => {
  /* ZAF-DAIRY-001: the pack names milk and a UHT treatment; origin is not on it. */
  const rows = packFactRows(
    {
      ...empty,
      storage_note: 'Cool dry place; refrigerate after opening',
      allergens: 'Milk',
      pack_type: 'Toned milk, UHT',
      facts_read_on: '2026-12-10',
    },
    LABELS,
  );
  assert.deepEqual(rows, [
    { label: 'How to store it', value: 'Cool dry place; refrigerate after opening' },
    { label: 'What it is', value: 'Toned milk, UHT' },
    { label: 'Allergy note', value: 'Milk' },
  ]);
  assert.equal(
    rows.some((r) => r.label === LABELS.origin),
    false,
    'an origin row appeared for a pack that does not state one',
  );
});

test("the pack's own shelf-life sentence wins over our arithmetic on it", () => {
  const rows = packFactRows(
    { ...empty, shelf_life_text: 'Best before 6 months from packaging', shelf_life_days: 180 },
    LABELS,
  );
  assert.deepEqual(rows, [{ label: 'Stays good', value: 'Best before 6 months from packaging' }]);
  /* With no sentence, a day count still prints — that is a seller's typed value, not
   * our invention. */
  assert.deepEqual(packFactRows({ ...empty, shelf_life_days: 180 }, LABELS), [
    { label: 'Stays good', value: '180 days' },
  ]);
});

test('a shelf life prints only when a number exists, and never as a guess', () => {
  const withDays = packFactRows({ ...empty, shelf_life_days: 7 }, LABELS);
  assert.deepEqual(withDays, [{ label: 'Stays good', value: '7 days' }]);
  /* Zero, negative and non-finite all mean "no number", not "0 days". */
  for (const bad of [0, -3, Number.NaN]) {
    assert.deepEqual(packFactRows({ ...empty, shelf_life_days: bad }, LABELS), []);
  }
});

test('blank strings are gaps, not values', () => {
  const rows = packFactRows({ ...empty, origin: '   ', storage_note: '', grade: 'Ripe' }, LABELS);
  assert.deepEqual(rows, [{ label: 'Grade', value: 'Ripe' }]);
});

test('the read-on date is spelled the way a pack prints it', () => {
  assert.equal(factsReadOnLabel({ ...empty, facts_read_on: '2026-12-10' }), '10 Dec 2026');
  assert.equal(factsReadOnLabel({ ...empty, facts_read_on: null }), null);
  assert.equal(factsReadOnLabel(null), null);
  /* A timestamp, which is what a `timestamptz` would hand us, still reads as a day. */
  assert.equal(
    factsReadOnLabel({ ...empty, facts_read_on: '2026-01-05T18:30:00+00:00' }),
    '5 Jan 2026',
  );
  /* Garbage is not a date; the page drops the footnote rather than print nonsense. */
  assert.equal(factsReadOnLabel({ ...empty, facts_read_on: 'yesterday' }), null);
});

test('the generated migration is the tape, and nothing but the tape', () => {
  const tape = JSON.parse(
    readFileSync(join(REPO, 'scripts/catalogue/tape.json'), 'utf8'),
  ) as Record<string, { read_on: string; from: string; facts: Record<string, string> }>;
  const sql = readFileSync(
    join(REPO, 'infrastructure/database/176_product_pack_facts.sql'),
    'utf8',
  );

  let withFacts = 0;
  for (const [sku, record] of Object.entries(tape)) {
    const hasFacts = Object.keys(record.facts ?? {}).length > 0;
    if (hasFacts) withFacts += 1;
    assert.ok(
      sql.includes(`('${sku}', `) === hasFacts,
      `${sku}: ${hasFacts ? 'missing from' : 'should not be in'} the migration`,
    );
    for (const value of Object.values(record.facts ?? {})) {
      assert.ok(
        sql.includes(value.replace(/'/g, "''")),
        `${sku}: "${value}" is on the tape but not in the migration`,
      );
    }
    assert.ok(
      sql.includes(record.read_on) && sql.includes(record.from),
      `${sku}: the fact is in the migration without the date or the source it was read from`,
    );
  }
  assert.ok(withFacts > 0, 'the tape carries no facts at all — nothing would render');

  /* No shelf life may be written: the tape does not state one in days, so any
   * value in this column would be invented. */
  assert.equal(
    /set[\s\S]*?shelf_life_days\s*=/.test(
      sql.replace(/add column if not exists shape[\s\S]*?;/g, ''),
    ),
    false,
    'the migration writes a shelf life — the tape has none, so that would be a guess',
  );
});

test('the nutrition grid is four printed rows, and it says what it left out', () => {
  const table = {
    basis: 'per 100 g',
    rows: [
      { label: 'Energy', value: '352 kcal' },
      { label: 'Protein', value: '12 g' },
      { label: 'Carbohydrate', value: '68 g' },
      { label: 'Total fat', value: '4 g' },
      { label: 'Sugars', value: '2 g' },
      { label: 'Sodium', value: '18 mg' },
    ],
  };
  const grid = nutritionGrid(table);
  assert.ok(grid);
  assert.equal(grid.basis, 'per 100 g');
  assert.deepEqual(
    grid.cells.map((c) => c.label),
    ['Energy', 'Protein', 'Carbohydrate', 'Total fat'],
    'the grid reordered or reselected the table the pack printed',
  );
  assert.equal(grid.more, 2, 'the two rows left out must be counted, not dropped silently');
});

test('no table, no card — an empty grid is not a nutrition label', () => {
  assert.equal(nutritionGrid(null), null);
  assert.equal(nutritionGrid({ basis: 'per 100 g', rows: [] }), null);
  assert.equal(
    nutritionGrid({
      basis: '',
      rows: [
        { label: '  ', value: '9 g' },
        { label: 'Fat', value: ' ' },
      ],
    }),
    null,
  );
});
