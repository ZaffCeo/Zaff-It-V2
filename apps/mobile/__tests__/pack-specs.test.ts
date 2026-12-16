/**
 * The pack reader's brakes.
 *
 * `packSpecs.ts` sits between a vision model and a product page. Every test here is
 * one way a model can be confidently wrong, and the assertion is always the same
 * shape: the wrong thing must become `null` and be *reported*, never printed.
 *
 *   - it answers even when it could not read the photo ("N/A", "unclear", a shrug);
 *   - it fills a blank field with what that kind of product usually says;
 *   - it writes a regulatory claim it cannot have seen (an FSSAI "number" that is a
 *     phrase, or 6 digits);
 *   - it converts a per-serving table into per-100 g, inventing arithmetic.
 *
 * The last test reads the function's own prompt and checks it still says what the
 * validator requires — a schema can be enforced in code and quietly contradicted in
 * the instructions.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  normaliseFssai,
  parsePackSpecs,
  PACK_SPECS_PROMPT,
} from '../../../supabase/functions/_shared/packSpecs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

test('a clean read becomes rows', () => {
  const { ok, specs, refused } = parsePackSpecs(
    JSON.stringify({
      countryOfOrigin: 'India',
      shelfLifeText: 'Best before 6 months from the date of packaging',
      storageText: 'Store in a cool, dry place, away from sunlight',
      packagingType: 'Sealed pouch',
      fssaiLicense: 'FSSAI Lic. No. 12722033000123',
      allergens: 'Gluten (wheat)',
      isVeg: true,
      nutritionPer100g: {
        basis: 'per 100 g',
        rows: [
          { label: 'Energy', value: '352 kcal' },
          { label: 'Protein', value: '12 g' },
          { label: 'Total fat', value: '4 g' },
        ],
      },
    }),
  );
  assert.equal(ok, true);
  assert.deepEqual(refused, []);
  assert.equal(specs.country_of_origin, 'India');
  assert.equal(specs.shelf_life_text, 'Best before 6 months from the date of packaging');
  /* The label's own formatting is stripped; the 14 digits are what a licence is. */
  assert.equal(specs.fssai_license, '12722033000123');
  assert.equal(specs.is_veg, true);
  assert.deepEqual(specs.nutrition, {
    basis: 'per 100 g',
    rows: [
      { label: 'Energy', value: '352 kcal' },
      { label: 'Protein', value: '12 g' },
      { label: 'Total fat', value: '4 g' },
    ],
  });
});

test('a blurred photo produces no facts and no apology written as a fact', () => {
  const { ok, specs, refused } = parsePackSpecs(
    JSON.stringify({
      countryOfOrigin: 'N/A',
      shelfLifeText: 'not visible',
      storageText: 'unknown',
      packagingType: '-',
      fssaiLicense: 'not readable',
      allergens: 'N/A',
      isVeg: 'maybe',
      nutritionPer100g: null,
    }),
  );
  assert.equal(ok, false, 'a reply full of placeholders must not count as a reading');
  assert.deepEqual(specs, {
    country_of_origin: null,
    shelf_life_text: null,
    storage_text: null,
    packaging_type: null,
    fssai_license: null,
    allergens: null,
    is_veg: null,
    nutrition: null,
  });
  assert.ok(refused.length >= 6, 'every dropped field must be reported to the seller');
});

test('no field is ever filled from a category habit', () => {
  /* The playbook this came from fills blanks with dairy → 48 hours, staples → 6-12
   * months. There are no defaults in this module, and this is the test that says so:
   * an empty read is 8 nulls even though the caller knows it is dairy. */
  const { specs } = parsePackSpecs({});
  for (const [field, value] of Object.entries(specs)) {
    assert.equal(value, null, `${field} was filled without being read`);
  }
});

test('an FSSAI number is 14 digits or nothing', () => {
  assert.equal(normaliseFssai('12722033000123'), '12722033000123');
  assert.equal(normaliseFssai('FSSAI Lic. No.: 12722033000123'), '12722033000123');
  assert.equal(normaliseFssai('1234567890123'), null, '13 digits is not a licence');
  assert.equal(normaliseFssai('123456789012345'), null, '15 digits is not a licence');
  assert.equal(normaliseFssai('FSSAI certified'), null);
  assert.equal(normaliseFssai(12722033000123), null, 'a JSON number loses leading digits');
  const { refused } = parsePackSpecs({ fssaiLicense: 'FSSAI certified' });
  assert.deepEqual(refused, [{ field: 'fssaiLicense', reason: 'not a 14-digit licence number' }]);
});

test('a shelf life has to say how long', () => {
  assert.equal(parsePackSpecs({ shelfLifeText: 'see pack' }).specs.shelf_life_text, null);
  assert.equal(parsePackSpecs({ shelfLifeText: 'a long time' }).specs.shelf_life_text, null);
  assert.equal(
    parsePackSpecs({ shelfLifeText: 'Best before 9 months from packaging' }).specs.shelf_life_text,
    'Best before 9 months from packaging',
  );
});

test('the nutrition table is kept as printed, not recalculated', () => {
  const { specs } = parsePackSpecs({
    nutritionPer100g: {
      basis: 'per 30 g serving',
      rows: [
        { label: 'Energy', value: '130 kcal' },
        { label: 'Added sugar', value: '-2 g' },
        { label: '', value: '9 g' },
        { label: 'Protein', value: '' },
      ],
    },
  });
  assert.deepEqual(specs.nutrition, {
    basis: 'per 30 g serving',
    rows: [{ label: 'Energy', value: '130 kcal' }],
  });
});

test('a long table is cut, a nonsense row is dropped, and both are said out loud', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ label: `Row ${i}`, value: `${i} g` }));
  const { specs, refused } = parsePackSpecs({ nutritionPer100g: { basis: 'per 100 g', rows } });
  assert.equal(specs.nutrition?.rows.length, 12);
  assert.ok(refused.some((r) => r.field === 'nutrition' && /first 12/.test(r.reason)));
});

test('a reply that is not JSON is a failed read, not a crash', () => {
  const { ok, specs, refused } = parsePackSpecs('Sure! Here is the JSON you asked for:');
  assert.equal(ok, false);
  assert.deepEqual(specs, parsePackSpecs({}).specs);
  assert.equal(refused[0].field, '*');
  /* Objects and arrays are handled too — an array is not a product. */
  assert.equal(parsePackSpecs([]).ok, false);
  assert.equal(parsePackSpecs(null).ok, false);
});

test('the prompt asks for exactly what the validator enforces', () => {
  /* Instructions drift. If someone relaxes the prompt ("fill in typical values where
   * unreadable"), the code would drop the values and the seller would see a photo
   * "read" that produced nothing — with the model told it was fine. */
  assert.match(PACK_SPECS_PROMPT, /return null/i);
  assert.match(PACK_SPECS_PROMPT, /14-digit/i);
  assert.match(PACK_SPECS_PROMPT, /exactly as printed/i);
  assert.doesNotMatch(PACK_SPECS_PROMPT, /typical|usually|guess|estimate/i);
});

test('the migration can hold what the reader produces, and refuses what it cannot', () => {
  const sql = readFileSync(join(REPO, 'infrastructure/database/177_pack_specs.sql'), 'utf8');
  for (const column of ['shelf_life_text', 'fssai_license', 'enrichment_source', 'enriched_at']) {
    assert.ok(sql.includes(column), `177 does not add ${column}`);
  }
  assert.match(
    sql,
    /fssai_license ~ '\^\[0-9\]\{14\}\$'/,
    'the 14-digit rule is not enforced in the database',
  );
  /* No default may be seeded onto anybody's row: the page prints these columns. */
  assert.doesNotMatch(sql, /set\s+origin\s*=\s*'India'/i);
  assert.doesNotMatch(sql, /set\s+shelf_life_text\s*=\s*'/i);
});
