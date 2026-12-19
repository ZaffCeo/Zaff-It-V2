/**
 * The importer writes straight into the master catalogue, so its refusals are the
 * feature. These tests pin the four that matter:
 *
 *   1. **A barcode is a GTIN, not a string.** The script and `public.gtin14()`
 *      must agree, or the table rejects rows the script was happy with — at the
 *      end of a long import.
 *   2. **A row that would put a wrong picture under a right name never lands.**
 *      That is the rule 174 was written for, and the reasons are asserted one by
 *      one because "0 rows imported" is not a diagnosis.
 *   3. **A price is never invented.** Open Food Facts has none; a row without an
 *      operator price is held, named, and left out of the SQL.
 *   4. **The licence travels with the row.** ODbL and CC-BY-SA require credit in
 *      the data and in the mirror's credits file — both are asserted.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  OFF_LICENCES,
  buildCreditsMarkdown,
  buildImportSql,
  categoryFor,
  mapOffRow,
  normaliseGtin,
  parsePriceMap,
  parseQuantityGrams,
} from '../../../scripts/catalogue/off-import.mjs';

/** A row shaped like Open Food Facts v2 returns it, not like we wish it did. */
const offRow = (over = {}) => ({
  code: '8901719101007',
  product_name: 'Aashirvaad Whole Wheat Atta 5 kg',
  brands: 'Aashirvaad, ITC',
  quantity: '5 kg',
  image_front_en_url:
    'https://images.openfoodfacts.org/images/products/890/171/910/1007/front_en.3.400.jpg',
  image_front_url:
    'https://images.openfoodfacts.org/images/products/890/171/910/1007/front.3.400.jpg',
  ...over,
});

test('gtin14: the same vectors as public.gtin14() in 193', () => {
  // One article, three legal spellings — the values the SQL suite asserts.
  assert.equal(normaliseGtin('012345678905'), '00012345678905');
  assert.equal(normaliseGtin('0012345678905'), '00012345678905');
  assert.equal(normaliseGtin('00012345678905'), '00012345678905');
  // Real packets: EAN-13 → zero-padded GTIN-14.
  assert.equal(normaliseGtin('8901719101007'), '08901719101007');
  assert.equal(normaliseGtin('4006381333931'), '04006381333931');
  // Scanners and spreadsheets add spaces and hyphens; the digits are the barcode.
  assert.equal(normaliseGtin('890 1719 101007'), '08901719101007');
  assert.equal(normaliseGtin('890-1719-101007'), '08901719101007');
});

test('gtin14: length and check digit are both enforced', () => {
  assert.equal(normaliseGtin('8901719101008'), null, 'a wrong check digit is not a barcode');
  assert.equal(normaliseGtin('123'), null);
  assert.equal(normaliseGtin(''), null);
  assert.equal(normaliseGtin(null), null);
  assert.equal(normaliseGtin('890171910100700000'), null);
});

test('pack size parses in grams and millilitres, and refuses what it cannot read', () => {
  assert.equal(parseQuantityGrams('5 kg'), 5000);
  assert.equal(parseQuantityGrams('500 g'), 500);
  assert.equal(parseQuantityGrams('750 ml'), 750);
  assert.equal(parseQuantityGrams('1 L'), 1000);
  assert.equal(parseQuantityGrams('1.5 litre'), 1500);
  assert.equal(parseQuantityGrams('family pack'), null);
  assert.equal(parseQuantityGrams(''), null);
});

test('the category ladder keeps 174 order — a chocolate biscuit is a biscuit', () => {
  assert.equal(categoryFor('Britannia Chocolate Biscuit'), 'snacks-biscuits');
  assert.equal(categoryFor('Cadbury Dairy Milk Chocolate'), 'chocolates');
  assert.equal(categoryFor('Tata Sampann Toor Dal 1 kg'), 'atta-rice-dal');
  assert.equal(categoryFor('Everest Turmeric Powder'), 'oils-masala');
  assert.equal(categoryFor('Amul Gold Full Cream Milk'), 'dairy-breakfast');
  assert.equal(categoryFor('Surf Excel Easy Wash Detergent'), 'household-cleaning');
  assert.equal(
    categoryFor('Some Unclassifiable Thing'),
    null,
    '`hing` inside "Thing" is not a masala',
  );
});

test('a complete row is kept, with its licence and its English front photo', () => {
  const { row, drop } = mapOffRow(offRow(), '8901719101007');
  assert.equal(drop, undefined);
  assert.equal(row.gtin, '08901719101007');
  assert.equal(row.name, 'Aashirvaad Whole Wheat Atta 5 kg');
  assert.equal(row.brand, 'Aashirvaad');
  assert.equal(row.unit, '5 kg');
  assert.equal(row.grams, 5000);
  assert.equal(row.categorySlug, 'atta-rice-dal');
  assert.match(row.imageUrl, /front_en/);
  assert.equal(row.dataLicense, OFF_LICENCES.data);
  assert.equal(row.imageLicense, OFF_LICENCES.image);
  assert.match(row.attribution, /Open Food Facts contributors/);
  assert.match(row.sourceUrl, /^https:\/\/world\.openfoodfacts\.org\/product\//);
});

test('a row that would lie on a shelf is dropped by name', () => {
  const cases = [
    [{ code: '8901719101008' }, /is not a GTIN/, 'a bad check digit'],
    [{ product_name: '   ' }, /name too short/, 'no name'],
    [
      { product_name: 'Aashirvaad', brands: 'Aashirvaad' },
      /only the brand/,
      'the brand typed as the name',
    ],
    [{ brands: '' }, /no usable brand/, 'no brand'],
    [{ product_name: 'Kurkure' }, /does not identify a product/, 'a one-word name'],
    [
      { image_front_en_url: '', image_front_url: '', image_url: '' },
      /no https front-of-pack photo/,
      'no photo',
    ],
    [
      {
        image_front_en_url: 'http://images.openfoodfacts.org/x.jpg',
        image_front_url: '',
        image_url: '',
      },
      /no https front-of-pack photo/,
      'an http photo (mixed content on web)',
    ],
    [{ quantity: 'family pack' }, /pack size does not parse/, 'an unparseable pack'],
    [{ quantity: '40 kg' }, /implausible pack size/, 'a 40 kg "packet"'],
    [
      { product_name: 'Zorbex 9000 Blue Widget', quantity: '200 g' },
      /no category ladder/,
      'no category',
    ],
  ];
  for (const [over, pattern, why] of cases) {
    const result = mapOffRow(offRow(over), '8901719101007');
    assert.ok(result.drop, `should have been dropped: ${why}`);
    assert.match(result.drop, pattern, `wrong reason for: ${why}`);
  }
});

test('asked for one packet, got another → dropped, not imported under the wrong code', () => {
  const result = mapOffRow(offRow({ code: '4006381333931' }), '8901719101007');
  assert.match(result.drop, /asked for 8901719101007, got 4006381333931/);
});

test('a price comes from the operator, never from the dump', () => {
  const { row } = mapOffRow(offRow(), '8901719101007');
  const priceMap = parsePriceMap('# barcode,mrp,price\n8901719101007,310,289\n');
  const { sql, skipped } = buildImportSql([row], { priceMap });
  assert.equal(skipped.length, 0);
  assert.match(sql, /select public\.catalogue_record_barcode\('8901719101007', 'Aashirvaad/);
  assert.match(sql, /, 31000, 28900, true, /, 'rupees became paise from the map');
  assert.match(sql, /'openfoodfacts'/);
  assert.match(sql, /'ODbL-1\.0', 'CC-BY-SA-3\.0'/);

  const withoutPrice = buildImportSql([row]);
  assert.equal(withoutPrice.skipped.length, 1);
  assert.match(withoutPrice.skipped[0].reason, /no price/);
  assert.doesNotMatch(withoutPrice.sql, /catalogue_record_barcode/);
});

test('the price map refuses its own mistakes instead of passing them on', () => {
  const map = parsePriceMap(
    [
      '8901719101007,310,289', // fine
      '8901719101008,310,289', // bad check digit → ignored
      '4006381333931,150,200', // price above MRP → ignored
      'not-a-barcode,1,1',
      '',
      '# comment',
    ].join('\n'),
  );
  assert.equal(map.size, 1);
  assert.deepEqual(map.get('08901719101007'), { mrpPaise: 31000, pricePaise: 28900 });
});

test('SQL is escaped, not concatenated', () => {
  const { row } = mapOffRow(
    offRow({ product_name: "Lay's Classic Salted Chips", brands: "Lay's" }),
    '8901719101007',
  );
  assert.equal(row.name, "Lay's Classic Salted Chips");
  const { sql } = buildImportSql([row], { priceMap: parsePriceMap('8901719101007,30,25') });
  assert.match(sql, /'Lay''s Classic Salted Chips'/);
  assert.match(sql, /'Lay''s'/);
});

test('the credits file names the licence and every product', () => {
  const { row } = mapOffRow(offRow(), '8901719101007');
  const credits = buildCreditsMarkdown([row], { generatedAt: '2026-12-19T00:00:00Z' });
  assert.match(credits, /Open Database License 1\.0/);
  assert.match(credits, /CC BY-SA 3\.0/);
  assert.match(credits, /08901719101007/);
  assert.match(credits, /Generated 2026-12-19T00:00:00Z/);
});

test('the whole path runs offline: fixture in, SQL and credits out', () => {
  const dir = mkdtempSync(join(tmpdir(), 'off-import-'));
  const fixture = join(dir, 'fixture.json');
  writeFileSync(fixture, JSON.stringify([offRow(), offRow({ code: '8901719101008' })]));
  const prices = join(dir, 'prices.csv');
  writeFileSync(prices, '8901719101007,310,289\n');
  const sqlPath = join(dir, 'import.sql');
  const creditsPath = join(dir, 'CREDITS.md');

  execFileSync(
    process.execPath,
    [
      'scripts/catalogue/off-import.mjs',
      '--barcodes',
      '8901719101007',
      '--offline',
      fixture,
      '--price-map',
      prices,
      '--sql',
      sqlPath,
      '--credits',
      creditsPath,
      '--no-rate-limit',
    ],
    { cwd: join(import.meta.dirname, '..', '..', '..'), stdio: 'pipe' },
  );

  const sql = readFileSync(sqlPath, 'utf8');
  assert.match(sql, /catalogue_record_barcode/);
  assert.match(sql, /ODbL-1\.0/);
  assert.equal(
    (sql.match(/catalogue_record_barcode/g) ?? []).length,
    1,
    'the invalid row must not be written',
  );
  assert.match(readFileSync(creditsPath, 'utf8'), /Open Food Facts contributors/);
});
