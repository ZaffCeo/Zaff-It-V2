/**
 * The barcode sheet is the cheapest way to grow coverage, and the most dangerous
 * file in the catalogue: one shifted digit is a wrong product at a right-looking
 * scan.
 *
 * So its refusals are the feature, and these tests pin each one to a line number:
 *
 *   1. **The check digit must agree with the app and the database.** Same vectors
 *      as `public.gtin14()` (193) and `normaliseGtin()` (app). Three copies, one
 *      answer — or a sheet validates here and the table rejects it at the end of a
 *      long transaction.
 *   2. **A US spreadsheet and a phone both lose digits.** `8902080000227` in a
 *      column Excel types as a number can arrive as `8.90208E+12`. That must be a
 *      refusal naming the line, never a `0`-padded guess.
 *   3. **Two rows that argue.** The same SKU twice, or one packet on two SKUs, is a
 *      copy-paste mistake; the sheet says so instead of letting the database refuse
 *      the transaction as a whole.
 *   4. **The SQL is the only writer.** Every row becomes `attach_master_barcode()`,
 *      never a bare `update` — the four refusals in 196 apply to sheets too.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  buildAttachSql,
  parseBarcodeSheet,
  sqlText,
} from '../../../scripts/catalogue/barcode-import.mjs';
import { normaliseGtin as appNormalise } from '../src/features/catalogue/services/gtin.ts';
import { normaliseGtin as importerNormalise } from '../../../scripts/catalogue/off-import.mjs';

const HEADER = 'sku,barcode,source,source_url\n';
const sheet = (...lines) => HEADER + lines.join('\n') + '\n';

test('the three GTIN implementations agree on the same vectors', () => {
  /* The vectors 193's header lists: EAN-13, its zero-prefixed GTIN-14, a UPC-A,
   * a GTIN-8, and one wrong check digit each. */
  const cases = [
    ['8902080000227', '08902080000227'],
    ['08902080000227', '08902080000227'],
    ['012345678905', '00012345678905'],
    ['96385074', '00000096385074'],
    ['8902080000228', null],
    ['12345', null],
    ['', null],
  ];
  for (const [input, expected] of cases) {
    assert.equal(importerNormalise(input), expected, `importer: ${input}`);
    assert.equal(appNormalise(input), expected, `app: ${input}`);
  }
  /* The sheet parser uses the importer's, so this is the third consumer of one
   * algorithm rather than a fourth copy of it. */
  const { rows } = parseBarcodeSheet(sheet('BEV-STING-250,8902080000227,packet,'));
  assert.equal(rows[0].gtin, '08902080000227');
});

test('a good sheet becomes attach calls, never an update', () => {
  const { rows, errors } = parseBarcodeSheet(
    sheet(
      'BEV-STING-250,8902080000227,openfoodfacts,https://world.openfoodfacts.org/product/8902080000227',
      'GRO-TEA-002,8901234567890,packet,',
    ),
  );
  assert.equal(errors.length, 0);
  assert.equal(rows.length, 2);
  const sql = buildAttachSql(rows);
  assert.match(sql, /attach_master_barcode\('BEV-STING-250', '08902080000227', 'openfoodfacts'/);
  assert.match(sql, /attach_master_barcode\('GRO-TEA-002', '08901234567890', 'packet'/);
  assert.doesNotMatch(sql, /\bupdate\s+public\.catalogue_master\b/i);
  assert.match(sql, /\\set ON_ERROR_STOP on/);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
});

test('a wrong check digit is refused with its line number', () => {
  const { rows, errors } = parseBarcodeSheet(
    sheet('GRO-TEA-001,8902080000227,packet,', 'GRO-TEA-002,8901234567891,packet,'),
  );
  assert.equal(rows.length, 1);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 3);
  assert.match(errors[0].reason, /check digit/);
});

test('a spreadsheet-mangled barcode is a refusal, not a guess', () => {
  const { rows, errors } = parseBarcodeSheet(sheet('BEV-STING-250,8.90208E+12,packet,'));
  assert.equal(rows.length, 0);
  assert.match(errors[0].reason, /not a valid GTIN/);
});

test('an openfoodfacts row needs the page it was read from', () => {
  const missing = parseBarcodeSheet(sheet('BEV-STING-250,8902080000227,openfoodfacts,'));
  assert.equal(missing.rows.length, 0);
  assert.match(missing.errors[0].reason, /URL/);

  const present = parseBarcodeSheet(
    sheet(
      'BEV-STING-250,8902080000227,openfoodfacts,https://world.openfoodfacts.org/product/8902080000227',
    ),
  );
  assert.equal(present.rows.length, 1);
});

test('a packet read off a carton needs no URL', () => {
  const { rows, errors } = parseBarcodeSheet(sheet('GRO-CARE-001,8904043901015,packet,'));
  assert.equal(errors.length, 0);
  assert.equal(rows[0].source, 'packet');
  assert.equal(rows[0].sourceUrl, null);
});

test('an unknown source is refused by name', () => {
  const { errors } = parseBarcodeSheet(sheet('BEV-STING-250,8902080000227,guess,'));
  assert.match(errors[0].reason, /source must be one of packet, openfoodfacts, import/);
});

test('the same SKU twice with different numbers is a copy-paste mistake', () => {
  const { rows, errors } = parseBarcodeSheet(
    sheet('GRO-TEA-002,8901234567890,packet,', 'GRO-TEA-002,8902080000227,packet,'),
  );
  assert.equal(rows.length, 1);
  assert.equal(errors[0].line, 3);
  assert.match(errors[0].reason, /already on line 2/);
});

test('one packet on two SKUs is refused before the database sees it', () => {
  const { rows, errors } = parseBarcodeSheet(
    sheet('GRO-TEA-001,8902080000227,packet,', 'GRO-TEA-002,8902080000227,packet,'),
  );
  assert.equal(rows.length, 1);
  assert.match(errors[0].reason, /already on GRO-TEA-001 \(line 2\)/);
});

test('comments, blank lines and quoted commas survive', () => {
  const { rows, errors } = parseBarcodeSheet(
    '# read on 2026-11-26, aisle 3\n\nsku,barcode,source,source_url\n"GRO-TEA-002",8901234567890,packet,\n',
  );
  assert.equal(errors.length, 0);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sku, 'GRO-TEA-002');
});

test('a header without the columns the writer needs is refused', () => {
  const { rows, errors } = parseBarcodeSheet('sku,barcode\nGRO-TEA-002,8901234567890\n');
  assert.equal(rows.length, 0);
  assert.equal(errors.filter((e) => /header is missing/.test(e.reason)).length, 2);
});

test('sql text escapes the quote that would end the literal', () => {
  assert.equal(sqlText("O'Brien"), "'O''Brien'");
  assert.equal(sqlText(null), "''");
});

test('the CLI refuses a bad sheet with a non-zero exit and writes no SQL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'barcodes-'));
  const file = join(dir, 'sheet.csv');
  writeFileSync(file, sheet('GRO-TEA-002,8901234567891,packet,'));
  const script = join(
    import.meta.dirname,
    '..',
    '..',
    '..',
    'scripts',
    'catalogue',
    'barcode-import.mjs',
  );
  assert.throws(
    () => execFileSync(process.execPath, [script, file], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => error.status === 1 && /line 2/.test(error.stderr),
  );
});
