#!/usr/bin/env node
/**
 * Run the real migrations against a real PostgreSQL, with no laptop and no server.
 *
 * Everything Postgres-shaped lives in scripts/lib/pg-local.mjs and is shared with
 * the tests, so the harness that proves a migration is the same harness that
 * applies it.
 *
 * Usage:
 *   node scripts/sql-local.mjs              # apply every migration, report failures
 *   node scripts/sql-local.mjs --list       # just the plan
 *   node scripts/sql-local.mjs --tables     # one table name per line (drift checks)
 *   node scripts/sql-local.mjs --functions  # one function name per line
 *
 * Drift against a live project:
 *   node scripts/sql-local.mjs --tables | sort > /tmp/local.txt
 *   comm -23 /tmp/local.txt /tmp/prod.txt   # in repo, missing from prod
 */

import { createLocalDb, applyMigrations, migrationFiles, schemaCounts } from './lib/pg-local.mjs';

const wantsTables = process.argv.includes('--tables');
const wantsFunctions = process.argv.includes('--functions');

if (process.argv.includes('--list')) {
  for (const file of migrationFiles()) console.log(file);
  process.exit(0);
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);

if (wantsTables || wantsFunctions) {
  const query = wantsFunctions
    ? `select p.proname as name from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' order by 1`
    : `select tablename as name from pg_tables
        where schemaname = 'public' order by 1`;
  const rows = await db.query(query);
  for (const row of rows.rows) console.log(row.name);
  await db.close();
  process.exit(0);
}

const counts = await schemaCounts(db);

console.log(JSON.stringify({ applied: applied.length, failed, ...counts }, null, 2));
await db.close();
