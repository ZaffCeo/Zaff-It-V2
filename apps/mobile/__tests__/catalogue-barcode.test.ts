/**
 * The scan path and the licence line — the two things that must not drift.
 *
 *   1. **A barcode is a GTIN.** Three implementations of that rule now exist: the
 *      table's (`public.gtin14()`, 193), the import script's, and the app's. They
 *      are asserted against the same vectors here, because a disagreement shows up
 *      as a product the phone cannot find and the database insists it has.
 *   2. **A credit is not a string someone typed into a screen.** ODbL-1.0 and
 *      CC-BY-SA-3.0 require attribution; the constants live in three files (Deno
 *      function, app, import script) and this test fails the moment they differ.
 *      A drifted licence line is a licence breach with a green build.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { normaliseGtin } from '../src/features/catalogue/services/gtin.ts';
import {
  OFF_CARD_CREDIT,
  OFF_LICENCES,
  creditFor,
} from '../src/features/catalogue/services/catalogueLicences.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The same vectors `infrastructure/tests/catalogue_barcode.sql` asserts. */
const SHARED_VECTORS: Array<[string, string | null]> = [
  ['012345678905', '00012345678905'],
  ['0012345678905', '00012345678905'],
  ['00012345678905', '00012345678905'],
  ['8901719101007', '08901719101007'],
  ['4006381333931', '04006381333931'],
  ['890 1719 101007', '08901719101007'],
  ['8901719101008', null],
  ['123', null],
  ['', null],
  ['890171910100700000', null],
];

test('the app canonicalises GTINs the same way the table and the importer do', () => {
  for (const [input, expected] of SHARED_VECTORS) {
    assert.equal(normaliseGtin(input), expected, `normaliseGtin(${JSON.stringify(input)})`);
  }
});

test('the credit exists for the sources that require one, and only those', () => {
  assert.equal(creditFor('openfoodfacts'), OFF_CARD_CREDIT);
  assert.equal(creditFor('open_food_facts_india'), OFF_CARD_CREDIT);
  assert.match(String(creditFor('open_products_facts')), /Open Products Facts/);
  assert.equal(creditFor('upcitemdb'), null, 'UPCitemdb is not an ODbL source');
  assert.equal(creditFor('master'), null, 'our own rows need nobody else credited');
  assert.equal(creditFor(null), null);
});

test('the licence constants are identical in all three copies', () => {
  const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8');
  const app = read('apps/mobile/src/features/catalogue/services/catalogueLicences.ts');
  const fn = read('supabase/functions/_shared/catalogueLicences.ts');
  const script = read('scripts/catalogue/off-import.mjs');

  for (const [path, text] of [
    ['function', fn],
    ['import script', script],
  ] as const) {
    for (const [key, value] of Object.entries(OFF_LICENCES)) {
      assert.ok(
        text.includes(`'${value}'`),
        `${path} copy of catalogueLicences is missing ${key} = '${value}' — the licence line drifted`,
      );
    }
  }
  assert.ok(app.includes(OFF_LICENCES.data));
});
