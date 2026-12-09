#!/usr/bin/env node
/**
 * Migration drift check — what the repo claims exists vs what the database has.
 *
 * WHY THIS EXISTS
 * `070_zaffy_answer_cache.sql` was written, reviewed and committed. It was never
 * applied. The cache it creates sat at a 0% hit rate, and nothing anywhere said
 * so: the edge function swallows read errors by design ("a cache must never break
 * a chat"), and no gate compared the repository to the live database.
 *
 * A migration file in git proves that someone wrote SQL. It proves nothing about
 * the database serving users. Every "have we shipped X?" question is really two
 * questions, and only one of them was ever being checked.
 *
 * WHAT IT CHECKS — AND WHAT IT DELIBERATELY DOES NOT
 * The valuable question is: "does every RPC the app actually CALLS exist?"
 * That is measurable and unambiguous — grep for `.rpc('name'` in the app and the
 * edge functions, then ask the database.
 *
 * The tempting question is: "does every `create function` in every migration
 * exist?" That one is NOT usable, and the first version of this script proved it
 * by reporting 26 false positives:
 *
 *   * migrations legitimately create a function and later `drop function` it
 *     (a swap), so absence is correct;
 *   * helper functions are replaced under a new name in a later wave;
 *   * internal trigger functions (`trg_*`) are attached to tables, not callable.
 *
 * A gate that cries wolf gets switched off, and then it protects nothing. So the
 * call sites define the truth for functions, and tables are checked directly
 * because a missing table is unambiguous.
 *
 * USAGE
 *   node scripts/check-migration-drift.mjs --dump          # SQL to paste anywhere
 *   PSQL_URL=postgres://... node scripts/check-migration-drift.mjs
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'infrastructure/database';
const SRC_DIRS = ['apps/mobile/src', 'supabase/functions'];

const strip = (sql) =>
  sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");

/** Tables a migration claims to create in `public`, minus any it drops. */
function expectedTables(file) {
  const sql = strip(readFileSync(join(DIR, file), 'utf8'));
  const tables = new Set();
  for (const m of sql.matchAll(
    /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/gi,
  )) {
    tables.add(m[1].toLowerCase());
  }
  for (const m of sql.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?public\.([a-z0-9_]+)/gi)) {
    tables.delete(m[1].toLowerCase());
  }
  return [...tables];
}

/** Every RPC the product actually calls. This is the ground truth for functions. */
function calledRpcs() {
  const found = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        walk(p);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        const src = readFileSync(p, 'utf8');
        for (const m of src.matchAll(/\.rpc\(\s*'([a-z0-9_]+)'/g)) found.add(m[1]);
      }
    }
  };
  for (const d of SRC_DIRS) walk(d);
  return [...found].sort();
}

const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();
const tableRows = files.flatMap((f) => expectedTables(f).map((t) => ({ file: f, name: t })));
const tables = [...new Set(tableRows.map((r) => r.name))].sort();
const rpcs = calledRpcs();

const q = (arr) => arr.map((x) => `'${x}'`).join(',');

/**
 * One statement, one result set: missing tables first (each names the migration
 * that should have created it), then missing RPCs (no file to blame — the
 * function came from somewhere in the wave history).
 */
const sql = `select 'table' as kind, t as name,
       (select file from (values ${tableRows.map((r) => `('${r.name}','${r.file}')`).join(',')}) as m(n, file) where m.n = t limit 1) as origin
  from unnest(array[${q(tables)}]) as t
 where to_regclass('public.' || t) is null
 union all
select 'rpc', f, '(called from app code)'
  from unnest(array[${q(rpcs)}]) as f
 where not exists (
   select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = f
 )
 order by kind, name;`;

/**
 * `--static`: no database, no credentials, runs in CI.
 *
 * It asks a narrower but still useful question — is every RPC the app calls
 * DEFINED somewhere in the migration files? That catches a call site added
 * against a function nobody ever wrote, which is the `zaffy_cache_*` bug in a
 * different shape: code depending on schema that does not exist in the repo.
 *
 * It cannot catch "written but never applied" — only a live check can — so it
 * says which half it covered instead of implying the whole.
 */
if (process.argv.includes('--static')) {
  const allSql = strip(files.map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n'));
  const defined = new Set();
  for (const m of allSql.matchAll(
    /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z0-9_]+)/gi,
  )) {
    defined.add(m[1].toLowerCase());
  }
  const dropped = new Set();
  for (const m of allSql.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?public\.([a-z0-9_]+)/gi)) {
    dropped.add(m[1].toLowerCase());
  }
  const undefinedRpcs = rpcs.filter((r) => !defined.has(r) && !dropped.has(r));
  if (undefinedRpcs.length === 0) {
    console.log(`drift (static): ${rpcs.length} called RPCs, all defined ✔`);
    console.log('  — live presence needs PSQL_URL; a written migration is not an applied one.');
    process.exit(0);
  }
  console.error(`drift (static): ${undefinedRpcs.length} called RPC(s) are defined NOWHERE:\n`);
  for (const r of undefinedRpcs) console.error(`  ${r}`);
  console.error(
    '\nApp code calls a function no migration creates. Either the migration is\nmissing, or the call site is dead.',
  );
  process.exit(1);
}

if (process.argv.includes('--dump')) {
  process.stdout.write(sql + '\n');
  process.exit(0);
}

const url = process.env.PSQL_URL ?? process.argv[process.argv.indexOf('--url') + 1];
if (!url || !url.startsWith('postgres')) {
  console.error(
    'Needs a Postgres connection string, or --dump to run the SQL elsewhere.\n\n' +
      '  PSQL_URL=postgres://... node scripts/check-migration-drift.mjs\n' +
      '  node scripts/check-migration-drift.mjs --dump\n',
  );
  process.exit(2);
}

let postgres;
try {
  ({ default: postgres } = await import('pg'));
} catch {
  console.error(
    'The `pg` package is not installed. Use --dump and run the SQL through your console.',
  );
  process.exit(2);
}

const client = postgres(url, { max: 1 });
try {
  const missing = await client.unsafe(sql);
  if (missing.length === 0) {
    console.log(`migration drift: 0 missing (${tables.length} tables, ${rpcs.length} RPCs) ✔`);
    process.exit(0);
  }
  console.error(`migration drift: ${missing.length} MISSING\n`);
  for (const m of missing) {
    console.error(`  ${m.kind.padEnd(6)} ${m.name.padEnd(34)} ← ${m.origin}`);
  }
  console.error('\nA migration file proves the SQL was written, not that it ran.\n');
  process.exit(1);
} finally {
  await client.end();
}
