#!/usr/bin/env node
/**
 * The pack facts a product page shows, as a migration.
 *
 * ## Why these facts come from a tape and not from an API
 *
 * A product page that says "Shelf life: 6 months" because a language model was
 * asked to fill a table is a page that can poison someone. Everything this file
 * writes was read off a published pack or a manufacturer listing, transcribed by
 * hand, and it carries the date it was read and the source it was read from —
 * both land in the row, so a page can print "from the pack label, checked
 * 10 Dec 2026" and a reviewer can go and check the same line.
 *
 * So the input is `tape.json`: one record per SKU, a closed set of fact keys,
 * `read_on` and `from` mandatory. This script's only job is to refuse anything
 * that does not look transcribed (an empty value, an unknown key, a missing
 * date) and to turn the rest into SQL that a human can read in a diff.
 *
 * ## Why SQL and not a script that writes to the database
 *
 * Same reason as `ingest-catalog.mjs`: the output is reviewable, idempotent and
 * replayable. `--check` re-derives the file and fails if the committed copy has
 * drifted from the tape, so the two can never quietly disagree.
 *
 *   node scripts/catalogue/pack-facts.mjs           # write the migration
 *   node scripts/catalogue/pack-facts.mjs --check   # fail if it is out of date
 *
 * A fact key that has no column yet is *dropped with a printed count*, never
 * invented into a column: a pack fact the product page cannot render is not
 * worth a schema change on its own.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const TAPE = join(HERE, 'tape.json');
const OUT = join(REPO, 'infrastructure', 'database', '176_product_pack_facts.sql');

/** Tape key → database column. Nothing else may be written. */
const COLUMNS = {
  origin: 'origin',
  storage: 'storage_note',
  grade: 'grade',
  allergens: 'allergens',
  type: 'pack_type',
};

/** The order columns appear in the generated SQL, so diffs stay stable. */
const ORDER = Object.values(COLUMNS);

const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;

function readTape() {
  const tape = JSON.parse(readFileSync(TAPE, 'utf8'));
  const rows = [];
  const dropped = [];
  for (const [sku, record] of Object.entries(tape)) {
    if (!/^ZAF-[A-Z]+-\d{3}$/.test(sku)) throw new Error(`${sku}: not a Zaff SKU code`);
    if (!record.read_on) throw new Error(`${sku}: no read_on — an undated fact is a rumour`);
    if (!record.from) throw new Error(`${sku}: no source — an unsourced fact is a rumour`);
    const facts = {};
    for (const [key, value] of Object.entries(record.facts ?? {})) {
      const column = COLUMNS[key];
      if (!column) {
        dropped.push(`${sku}.${key}`);
        continue;
      }
      const text = String(value ?? '').trim();
      if (!text) throw new Error(`${sku}.${key}: empty value`);
      facts[column] = text;
    }
    if (Object.keys(facts).length === 0) continue;
    rows.push({ sku, facts, read_on: record.read_on, from: record.from });
  }
  rows.sort((a, b) => a.sku.localeCompare(b.sku));
  return { rows, dropped };
}

function render({ rows, dropped }) {
  const values = rows
    .map(
      (r) =>
        `  (${quote(r.sku)}, ${ORDER.map((c) => (r.facts[c] ? quote(r.facts[c]) : 'null')).join(
          ', ',
        )}, ${quote(r.from)}, ${quote(r.read_on)}::date)`,
    )
    .join(',\n');

  return `-- 176 — the facts a product page may print, and where each one was read.
--
-- The founder's product page draws Shelf Life / Origin / Storage above the
-- description. Until now the app had no such columns, so the card rendered the
-- rows it did have (brand, pack, category) and the design's three rows were a
-- promise with nothing behind it.
--
-- What is behind it now is a tape: \`scripts/catalogue/tape.json\`, transcribed by
-- hand from published pack copy, one record per SKU, with the date it was read
-- and the source it was read from. This migration is generated from that tape by
-- \`scripts/catalogue/pack-facts.mjs\` and carries the tape's own attributions into
-- \`facts_source\` / \`facts_read_on\` — so the page can say where a fact came from,
-- and a reviewer can check the same line on the same pack.
--
-- Deliberately nullable, every column. A missing fact must render as *no row*,
-- never as a guess: the app hides a label it has no value for. \`shelf_life_days\`
-- is here with **no seed values** — no pack in the tape states a shelf life in
-- days, and a number would have to be invented. It fills the day a seller types
-- one.
--
-- \`nutrition\` is jsonb on purpose: nutrition tables differ by product (per 100 g
-- for atta, per piece for bread), so the column holds the printed table as
-- printed, and the page renders whatever rows are there.

alter table public.products
  add column if not exists origin text,
  add column if not exists storage_note text,
  add column if not exists grade text,
  add column if not exists allergens text,
  add column if not exists pack_type text,
  add column if not exists shelf_life_days integer
    check (shelf_life_days is null or shelf_life_days > 0),
  add column if not exists ingredients text,
  add column if not exists nutrition jsonb,
  add column if not exists facts_source text,
  add column if not exists facts_read_on date;

alter table public.catalogue_master
  add column if not exists origin text,
  add column if not exists storage_note text,
  add column if not exists grade text,
  add column if not exists allergens text,
  add column if not exists pack_type text,
  add column if not exists shelf_life_days integer
    check (shelf_life_days is null or shelf_life_days > 0),
  add column if not exists ingredients text,
  add column if not exists nutrition jsonb,
  add column if not exists facts_source text,
  add column if not exists facts_read_on date;

comment on column public.products.facts_source is
  'What the pack facts were read from, verbatim from tape.json. Printed on the product page.';
comment on column public.products.nutrition is
  'The printed nutrition table, as printed. Shape: {"basis": "per 100 g", "rows": [{"label": "...", "value": "..."}]}. Null when the pack was not read — never estimated.';

-- ── the tape ────────────────────────────────────────────────────────────────
-- ${rows.length} SKUs, ${dropped.length} fact(s) the schema has no column for.
${dropped.length ? `-- not carried (no column): ${dropped.join(', ')}\n` : ''}
update public.products as p
set ${ORDER.map((c) => `${c} = v.${c}`).join(',\n    ')},
    facts_source = v.facts_source,
    facts_read_on = v.facts_read_on,
    updated_at = now()
from (values
${values}
) as v(sku, ${ORDER.join(', ')}, facts_source, facts_read_on)
where p.sku = v.sku;

update public.catalogue_master as cm
set ${ORDER.map((c) => `${c} = v.${c}`).join(',\n    ')},
    facts_source = v.facts_source,
    facts_read_on = v.facts_read_on,
    updated_at = now()
from (values
${values}
) as v(sku, ${ORDER.join(', ')}, facts_source, facts_read_on)
where cm.sku = v.sku;
`;
}

const { rows, dropped } = readTape();
const sql = render({ rows, dropped });

if (process.argv.includes('--check')) {
  const current = readFileSync(OUT, 'utf8');
  if (current !== sql) {
    console.error('pack-facts: 176_product_pack_facts.sql is out of date — rerun without --check');
    process.exit(1);
  }
  console.log(`pack-facts: OK (${rows.length} SKUs, ${dropped.length} dropped)`);
} else {
  writeFileSync(OUT, sql);
  console.log(`pack-facts: wrote ${OUT} (${rows.length} SKUs, ${dropped.length} dropped)`);
}
