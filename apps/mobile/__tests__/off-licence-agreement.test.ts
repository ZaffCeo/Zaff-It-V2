/**
 * One licence, one claim — in the app and in the database.
 *
 * `product_provenance.attribution` is copied from `sources.attribution_template`
 * (202), and `catalogueBarcode.ts` prefers a row's own attribution over its constant
 * — so the database's wording is what a customer reads on a scanned product, while
 * the app's constant is what they read on the fallback path. Two spellings of one
 * licence therefore show up on one screen.
 *
 * That is exactly what had happened: 013 seeded the Open Food Facts template as
 * "CC BY-SA 4.0" while the Deno shared block, `catalogueLicences.ts`, the import
 * script, 193's column comment and the SQL tamper tests all said 3.0 — and 202 had
 * already copied the 4.0 line into 211 rows. 203 corrects the template and the rows.
 *
 * These tests are what stops the two sides drifting apart again. They read the
 * migration files, because that is where the claim is actually made.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const MIGRATIONS = join(ROOT, 'infrastructure', 'database');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const migrationFiles = readdirSync(MIGRATIONS)
  .filter((name) => /^\d{3}.*\.sql$/.test(name))
  .sort();

/** Every file that names the Open Food Facts licence to a user. */
const LICENCE_FILES = [
  'apps/mobile/src/features/catalogue/services/catalogueLicences.ts',
  'supabase/functions/_shared/catalogueLicences.ts',
  /* The worker that writes provenance rows. It had its own 4.0 constants, so every
   * row it inserted contradicted the credit line on the product beside it. */
  'supabase/functions/catalog-ingest/index.ts',
];

test('the licence the app cites and the template the database seeds are one string', () => {
  const app = read('apps/mobile/src/features/catalogue/services/catalogueLicences.ts');
  const attribution = /attribution:\s*'([^']+)'/.exec(app)?.[1];
  assert.ok(attribution, 'catalogueLicences.ts no longer declares an attribution string');

  /*
   * The effective template is the LAST assignment in migration order — 013 seeds it
   * and 203 corrects it, and a future migration may correct it again. Reading only
   * the newest assignment is the same rule the database follows.
   */
  let effective: string | null = null;
  for (const file of migrationFiles) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    for (const match of sql.matchAll(
      /attribution_template['\s]*=\s*'([^']+)'|'open_food_facts',\s*'Open Food Facts',[^,]+,\s*'odbl',\s*'([^']+)'/g,
    )) {
      const value = match[1] ?? match[2];
      if (value) effective = value;
    }
  }

  assert.ok(effective, 'no migration seeds or updates the Open Food Facts attribution');
  assert.equal(
    effective,
    attribution,
    `the database will show "${effective}" and the app shows "${attribution}" — one licence, one claim`,
  );
});

test('no file claims CC BY-SA 4.0 for Open Food Facts except the migration that fixed it', () => {
  const offenders: string[] = [];
  /* Comments explain what went wrong; only a string reaches a customer. */
  const stripComments = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

  const scan = (files: string[]) => {
    for (const file of files) {
      const src = stripComments(readFileSync(file, 'utf8'));
      const versioned = [...src.matchAll(/CC[ -]BY[ -]SA[ -]v?(\d\.\d)/gi)].map((m) => m[1]);
      if (versioned.some((v) => v !== '3.0')) {
        const rel = file
          .slice(ROOT.length + 1)
          .split('\\')
          .join('/');
        /* 013 is history — the seed that got it wrong — and 203 is the correction,
         * which must quote the old string to match the rows it rewrites. */
        if (
          rel === 'infrastructure/database/013_catalog_platform_p1.sql' ||
          rel === 'infrastructure/database/203_off_attribution_licence.sql' ||
          /* 206 seeds the food dish catalogue's photos — Wikimedia Commons files,
             each with its own licence in the same row. It never claims anything
             about Open Food Facts; the scan is file-wide and would false-positive
             on any correct 4.0 that happens to share a migration with an OFF row. */
          rel === 'infrastructure/database/206_food_dish_catalogue.sql'
        ) {
          continue;
        }
        offenders.push(`${rel}: ${versioned.join(', ')}`);
      }
    }
  };

  scan(migrationFiles.map((name) => join(MIGRATIONS, name)));
  scan(LICENCE_FILES.map((rel) => join(ROOT, rel)));
  scan([join(ROOT, 'apps/mobile/src/i18n/legalCopy.ts')]);

  assert.deepEqual(offenders, [], 'Open Food Facts photographs are CC-BY-SA-3.0 everywhere');
});

test('the correction touches the rows already written, not only the template', () => {
  const sql = read('infrastructure/database/203_off_attribution_licence.sql');
  assert.match(
    sql,
    /update public\.product_provenance[\s\S]*?set attribution/,
    'the 211 provenance rows already carry the old string — a template fix alone leaves them wrong',
  );
  /* Matched on the old wording so a hand-edited attribution is not overwritten. */
  assert.match(sql, /where attribution in \(/);
});

test('the registry can name the licence its own attribution cites', () => {
  const sql = read('infrastructure/database/203_off_attribution_licence.sql');
  assert.match(
    sql,
    /insert into public\.source_licenses[\s\S]*?'cc-by-sa-3'/,
    'source_licenses had odbl and cc-by-sa-4 but not the licence the attribution names',
  );
});
