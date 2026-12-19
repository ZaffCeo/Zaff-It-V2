#!/usr/bin/env node
/**
 * barcode-import.mjs — an operator's sheet of verified packets, as SQL.
 *
 * WHY THIS EXISTS
 * ---------------
 * `196_master_barcode_attach.sql` gave the master catalogue one supported way to
 * learn a barcode for a row it already stocks, and it refuses the four ways that
 * goes wrong. What it did not give anyone is a way to *use* it: two hundred and
 * nineteen rows have no barcode, Open Food Facts' Indian dataset has one Thums Up
 * record and we stock a different pack size, so the numbers have to be read off
 * packets. That is a person with a shelf and a phone, and the output of that work
 * is a spreadsheet.
 *
 * This turns the spreadsheet into SQL that calls `attach_master_barcode()` — not
 * `update`. Every refusal in the function therefore applies to every row, and the
 * transaction as a whole fails loudly if one row is wrong.
 *
 * WHAT IT REFUSES
 * ---------------
 *   * **A barcode that is not a GTIN.** The check digit is verified here, with the
 *     same function the importer and the app use, because a sheet with one bad
 *     digit otherwise fails at the *end* of a long apply, against the database,
 *     with a message about a row number nobody can map back to a line.
 *   * **A source with no evidence.** `openfoodfacts` needs the URL it was read
 *     from; `import` needs nothing but says so. A bare `packet` is a claim that a
 *     person read the number off the carton — which is the normal case.
 *   * **Two rows that argue with each other.** The same SKU twice with different
 *     numbers, or the same packet on two SKUs, is a copy-paste mistake; the sheet
 *     is reported and nothing is written. The database would refuse these too, but
 *     one row per transaction means one message per mistake instead of one.
 *   * **Silence.** Every dropped line prints its line number and its reason.
 *
 * USAGE
 *   node scripts/catalogue/barcode-import.mjs barcodes.csv > attach.sql
 *   psql "$DATABASE_URL" -f attach.sql
 *
 *   node scripts/catalogue/barcode-import.mjs barcodes.csv --check   # validate only
 *
 * SHEET FORMAT — header required, extra columns ignored:
 *   sku,barcode,source,source_url
 *   BEV-STING-250,8902080000227,openfoodfacts,https://world.openfoodfacts.org/product/8902080000227
 *   GRO-TEA-002,8901234567890,packet,
 *
 * A barcode is a fact, not creative content: nothing here needs crediting. What it
 * must never do is *change* which row a product is — a wrong number sells the wrong
 * thing at the right-looking scan.
 */
import { readFileSync } from 'node:fs';

import { normaliseGtin } from './off-import.mjs';

export const SOURCES = ['packet', 'openfoodfacts', 'import'];
export const REQUIRED_COLUMNS = ['sku', 'barcode', 'source', 'source_url'];

/** `'` is the only quoting SQL needs here; values are otherwise validated first. */
export const sqlText = (value) => `'${String(value ?? '').replace(/'/g, "''")}'`;

/** Minimal CSV: the sheet is a spreadsheet export, so quoting has to survive a comma. */
export function splitCsvLine(line) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

/**
 * The sheet, parsed and judged. Returns `{ rows, errors }` — never throws on a bad
 * row, because one wrong line in a hundred must not hide the other ninety-nine.
 */
export function parseBarcodeSheet(text) {
  const errors = [];
  const rows = [];
  const bySku = new Map();
  const byGtin = new Map();
  /** Column positions, fixed by the header line and reused for every row after it. */
  const column = {};
  let header = null;

  String(text ?? '')
    .split('\n')
    .forEach((rawLine, index) => {
      const line = index + 1;
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#')) return;

      const cells = splitCsvLine(trimmed);
      if (!header) {
        header = cells.map((c) => c.toLowerCase());
        header.forEach((name, index) => {
          if (!(name in column)) column[name] = index;
        });
        for (const required of REQUIRED_COLUMNS) {
          if (!(required in column)) {
            errors.push({ line, reason: `header is missing the '${required}' column` });
          }
        }
        return;
      }

      const get = (name) => (name in column ? (cells[column[name]] ?? '') : '');
      const sku = get('sku').toUpperCase();
      const gtin = normaliseGtin(get('barcode'));
      const source = get('source').toLowerCase();
      const sourceUrl = get('source_url');

      if (!sku) {
        errors.push({ line, reason: 'no sku' });
        return;
      }
      if (sku.length > 40 || !/^[A-Z0-9][A-Z0-9._-]+$/.test(sku)) {
        errors.push({ line, sku, reason: `sku '${sku}' is not a catalogue SKU` });
        return;
      }
      if (!gtin) {
        errors.push({
          line,
          sku,
          reason: `'${get('barcode')}' is not a valid GTIN (length or check digit)`,
        });
        return;
      }
      if (!SOURCES.includes(source)) {
        errors.push({ line, sku, reason: `source must be one of ${SOURCES.join(', ')}` });
        return;
      }
      if (source === 'openfoodfacts' && !/^https?:\/\/\S+$/i.test(sourceUrl)) {
        errors.push({ line, sku, reason: 'an openfoodfacts row needs the URL it was read from' });
        return;
      }

      const previousSku = bySku.get(sku);
      if (previousSku && previousSku.gtin !== gtin) {
        errors.push({
          line,
          sku,
          reason: `sku already on line ${previousSku.line} with ${previousSku.gtin}`,
        });
        return;
      }
      const previousGtin = byGtin.get(gtin);
      if (previousGtin && previousGtin.sku !== sku) {
        errors.push({
          line,
          sku,
          reason: `${gtin} is already on ${previousGtin.sku} (line ${previousGtin.line})`,
        });
        return;
      }
      if (previousSku) {
        errors.push({ line, sku, reason: 'the same packet and SKU appear twice' });
        return;
      }

      const row = { line, sku, gtin, source, sourceUrl: sourceUrl || null };
      rows.push(row);
      bySku.set(sku, row);
      byGtin.set(gtin, row);
    });

  if (!header) errors.push({ line: 1, reason: 'the sheet is empty' });
  return { rows, errors };
}

/**
 * One transaction, one `attach_master_barcode()` per row, then a summary the
 * operator can read in the psql output. `on_error_stop` is set because a sheet
 * applied "mostly" is a catalogue nobody can reason about.
 */
export function buildAttachSql(rows) {
  const lines = [
    '-- Generated by scripts/catalogue/barcode-import.mjs',
    '-- Applies through public.attach_master_barcode() (196): invalid check digits,',
    '-- packets another row already claims, unsourced look-ups and re-pointing are',
    '-- refused by the database, not by this file.',
    '\\set ON_ERROR_STOP on',
    'begin;',
    '',
  ];
  for (const row of rows) {
    lines.push(
      `select public.attach_master_barcode(${sqlText(row.sku)}, ${sqlText(row.gtin)}, ` +
        `${sqlText(row.source)}, ${sqlText(row.sourceUrl)}) as "${row.sku}";`,
    );
  }
  lines.push(
    '',
    'select count(*) filter (where barcode is not null) as rows_with_a_barcode,',
    '       count(*) filter (where barcode_source = \'packet\') as read_off_a_packet',
    '  from public.catalogue_master;',
    '',
    'commit;',
    '',
  );
  return lines.join('\n');
}

function main(argv) {
  const file = argv.find((a) => !a.startsWith('--'));
  const checkOnly = argv.includes('--check');
  if (!file) {
    console.error('usage: barcode-import.mjs <sheet.csv> [--check]');
    return 1;
  }
  const { rows, errors } = parseBarcodeSheet(readFileSync(file, 'utf8'));
  for (const error of errors) {
    console.error(`line ${error.line}${error.sku ? ` (${error.sku})` : ''}: ${error.reason}`);
  }
  console.error(`${rows.length} row(s) ready, ${errors.length} refused`);
  if (errors.length > 0) return 1;
  if (checkOnly) return 0;
  process.stdout.write(buildAttachSql(rows));
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('barcode-import.mjs')) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`barcode-import failed: ${error.message}`);
    process.exitCode = 1;
  }
}
