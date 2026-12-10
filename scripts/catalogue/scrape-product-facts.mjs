#!/usr/bin/env node
/**
 * scrape-product-facts — build the catalogue copy that 094 ships.
 *
 * ## What "scraper" means here, honestly
 *
 * There are two ways to get product facts off the internet: fetch the pages
 * yourself, or read them through a fetch-capable tool and transcribe. This
 * environment is the second case — it has no outbound socket (a `curl` to the
 * Open Food Facts API returns 000), so the readings happen through the agent's
 * page tool and land in `off-raw.json`, next to this script. Everything after
 * that is deterministic and re-runnable offline, which is the part worth having
 * in git anyway.
 *
 * ## The three inputs
 *
 *   `facts/<sku>.txt`  — prose transcribed from the pack / the manufacturer's
 *                        listing. One paragraph per file. No markup.
 *   `off-raw.json`     — Open Food Facts lookups by barcode, used ONLY as a
 *                        cross-check. OFF is community-edited and disagrees with
 *                        this store on pack sizes (see 094's header), so nothing
 *                        from it is written to the DB — it is here so a reviewer
 *                        can see what was compared.
 *   `tape.json`        — provenance: for each SKU, where the facts were read
 *                        from and when. A description with no tape entry is a
 *                        description nobody can defend later.
 *
 * ## What it refuses to do
 *
 * No invented ratings, review counts, bestseller flags, offers, health claims,
 * pack sizes, prices or stock. Those belong to the store row or to nobody.
 *
 * ## Usage
 *
 *   node scripts/catalogue/scrape-product-facts.mjs           # write enrichment.json
 *   node scripts/catalogue/scrape-product-facts.mjs --check   # fail if stale
 *
 * `--check` is what CI uses: it fails if `enrichment.json` no longer matches the
 * facts on disk, so a hand-edited JSON cannot drift away from its sources.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FACTS_DIR = join(HERE, 'facts');
const OUT = join(HERE, 'enrichment.json');
const CHECK = process.argv.includes('--check');

/** Longest a card description may be before it stops being a card description. */
const MAX_DESCRIPTION = 240;

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8'));
}

const tape = readJson(join(HERE, 'tape.json'), {});
const offRaw = readJson(join(HERE, 'off-raw.json'), {});

const files = existsSync(FACTS_DIR) ? readdirSync(FACTS_DIR).sort() : [];
const items = [];
const problems = [];

for (const file of files) {
  if (!file.endsWith('.txt')) continue;
  const sku = file.replace(/\.txt$/, '');
  const description = readFileSync(join(FACTS_DIR, file), 'utf8').trim().replace(/\s+/g, ' ');

  if (description.length === 0) {
    problems.push(`${sku}: empty description`);
    continue;
  }
  if (description.length > MAX_DESCRIPTION) {
    problems.push(`${sku}: ${description.length} chars — a card shows two lines, trim it`);
  }
  const source = tape[sku];
  if (!source) {
    problems.push(`${sku}: no tape entry — say where these facts came from`);
  }
  if (
    /\b(best|no\.?\s?1|number one|guaranteed|clinically|doctor|100%\s+pure)\b/i.test(description)
  ) {
    problems.push(`${sku}: superlative or health claim — cut it`);
  }

  items.push({
    sku,
    description,
    source: source ?? null,
    off_crosscheck: offRaw[sku] ?? null,
  });
}

const missing = Object.keys(tape).filter((sku) => !files.includes(`${sku}.txt`));
for (const sku of missing) problems.push(`${sku}: in tape.json but has no facts file`);

const payload = {
  generated_by: 'scripts/catalogue/scrape-product-facts.mjs',
  policy:
    'Published pack copy only. No pack size, price, stock, rating, offer or health claim is written here — unit_label and the store row own those.',
  items,
};

if (problems.length > 0) {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  console.error(`\nscrape-product-facts: ${problems.length} problem(s) — nothing written.`);
  process.exit(1);
}

if (CHECK) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  const next = `${JSON.stringify(payload, null, 2)}\n`;
  if (current !== next) {
    console.error('scrape-product-facts: enrichment.json is stale — re-run without --check.');
    process.exit(1);
  }
  console.log(`scrape-product-facts: OK — ${items.length} products, up to date.`);
} else {
  writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`scrape-product-facts: wrote ${items.length} products → ${OUT}`);
}
