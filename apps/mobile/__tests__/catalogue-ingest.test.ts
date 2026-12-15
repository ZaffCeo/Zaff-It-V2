/**
 * The SKU sheet is production money, so the tool that reads it refuses loudly.
 *
 * These are the mistakes an operator actually makes: a price above MRP, a rupee
 * amount that is really paise, a barcode with a broken check digit, and the same
 * sheet run twice (which must be a no-op, not a duplicate product).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildSql,
  isValidBarcode,
  normaliseRow,
  parseCsv,
  rupeesToPaise,
  slugify,
} from '../../../scripts/catalogue/ingest-catalog.mjs';

const row = (over: Record<string, string> = {}) => ({
  sku: 'zaf-test-001',
  barcode: '8901719101007',
  name: 'Test Atta',
  brand: 'Test',
  unit: '5 kg',
  category_slug: 'atta-rice-dal',
  mrp: '310',
  price: '289',
  store_slug: 'zaff-fresh-godown',
  ...over,
});

test('rupees become integer paise, and nothing lossy is accepted', () => {
  assert.equal(rupeesToPaise('56'), 5600);
  assert.equal(rupeesToPaise('₹56.50'), 5650);
  assert.throws(() => rupeesToPaise('0'), /must be > 0/);
  assert.throws(() => rupeesToPaise('56.505'), /not a rupee amount/);
  assert.throws(() => rupeesToPaise('abc'), /not a rupee amount/);
});

test('a GTIN must pass its own check digit', () => {
  assert.equal(isValidBarcode('8901719101007'), true);
  assert.equal(isValidBarcode('8901719101008'), false);
  assert.equal(isValidBarcode('12345'), false);
});

test('price above MRP is refused, by row', () => {
  assert.throws(() => normaliseRow(row({ price: '310', mrp: '289' }), 0), /row 2: price/);
});

test('a row without a category or shop is refused before it reaches SQL', () => {
  assert.throws(() => normaliseRow(row({ category_slug: '' }), 3), /row 5: missing category_slug/);
});

test('the sheet is idempotent: same rows, same SQL, keys on sku and listing', () => {
  const records = [normaliseRow(row(), 0)];
  const sql = buildSql(records);
  assert.equal(sql, buildSql(records));
  assert.match(sql, /ON CONFLICT \(sku\) DO UPDATE/);
  assert.match(sql, /ON CONFLICT \(store_id, product_id\) DO UPDATE/);
  assert.match(sql, /ON CONFLICT \(store_product_id\) DO NOTHING/);
  assert.match(sql, /28900/);
});

test('CSV reader handles quoted commas and slugs are url-shaped', () => {
  const rows = parseCsv('a,b\n"x, y",2\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: '2' }]);
  assert.equal(slugify('Amul Taaza Toned Milk 1 L'), 'amul-taaza-toned-milk-1-l');
});
