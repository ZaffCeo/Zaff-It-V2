#!/usr/bin/env node
/**
 * Writes (or checks) `infrastructure/audit/prod-parity.sql`.
 *
 * See `scripts/lib/parity-sql.mjs` for why this exists and why the check is a
 * paste-able query rather than a network probe.
 *
 * Usage:
 *   node scripts/gen-parity-sql.mjs          # writes the file
 *   node scripts/gen-parity-sql.mjs --check  # fails if the file is stale
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expectedObjects, renderSql } from './lib/parity-sql.mjs';

const ROOT = process.cwd();
const OUT = join(ROOT, 'infrastructure/audit/prod-parity.sql');
const check = process.argv.includes('--check');
const expected = expectedObjects();
const sql = renderSql(expected);

if (check) {
  let current = '';
  try {
    current = readFileSync(OUT, 'utf8');
  } catch {
    /* Missing file is the same failure as stale content. */
  }
  if (current !== sql) {
    console.error(
      'gen-parity-sql: infrastructure/audit/prod-parity.sql is stale — run node scripts/gen-parity-sql.mjs',
    );
    process.exit(1);
  }
  console.log(
    `gen-parity-sql: up to date (${expected.functions.size} functions, ${expected.tables.size} tables)`,
  );
} else {
  mkdirSync(join(ROOT, 'infrastructure/audit'), { recursive: true });
  writeFileSync(OUT, sql);
  console.log(
    `gen-parity-sql: wrote infrastructure/audit/prod-parity.sql (${expected.functions.size} functions, ${expected.tables.size} tables, ${(sql.length / 1024).toFixed(1)} KB)`,
  );
}
