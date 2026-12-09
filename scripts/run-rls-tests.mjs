#!/usr/bin/env node
/**
 * run-rls-tests.mjs — executes infrastructure/tests/*.sql against a live DB.
 *
 * The cross-tenant tests live in SQL because impersonation has to be real
 * Postgres (`SET LOCAL ROLE` + `request.jwt.claims`), not a mock. This wrapper
 * just gives them a decent failure mode and a way to run them from CI.
 *
 * USAGE
 *   DATABASE_URL=postgres://... node scripts/run-rls-tests.mjs
 *   SUPABASE_DB_URL=postgres://... node scripts/run-rls-tests.mjs   (alias)
 *
 * EXIT CODES
 *   0 — every test file passed
 *   1 — a test failed (the RAISE EXCEPTION message is printed)
 *   2 — cannot run (no psql, no DATABASE_URL)
 *
 * NOTE: these tests are transaction-wrapped and roll back, so they are safe
 * against production. They are NOT run in the default CI job because CI has no
 * database credentials — wire them in wherever DATABASE_URL is available.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const TESTS_DIR = 'infrastructure/tests';
const url = process.env.DATABASE_URL ?? process.env.SUPABASE_DB_URL ?? '';

if (!existsSync(TESTS_DIR)) {
  console.log('run-rls-tests: no tests directory — nothing to do');
  process.exit(0);
}

const files = readdirSync(TESTS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();
if (files.length === 0) {
  console.log('run-rls-tests: no .sql tests found');
  process.exit(0);
}

if (!url) {
  console.log(
    `run-rls-tests: ${files.length} test file(s) found but DATABASE_URL is unset.\n` +
      '  These tests need a live database (they impersonate roles for real).\n' +
      '  Set DATABASE_URL and re-run.\n' +
      files.map((f) => `  - ${join(TESTS_DIR, f)}`).join('\n'),
  );
  process.exit(2);
}

const psql = spawnSync('psql', ['--version'], { encoding: 'utf8' });
if (psql.status !== 0) {
  console.error('run-rls-tests: `psql` not found on PATH (install postgresql-client)');
  process.exit(2);
}

let failed = 0;
for (const f of files) {
  const path = join(TESTS_DIR, f);
  const res = spawnSync(
    'psql',
    [url, '--no-psqlrc', '--quiet', '--set', 'ON_ERROR_STOP=1', '--file', path],
    { encoding: 'utf8' },
  );

  // psql writes NOTICE to stderr; keep it, it is the progress log.
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim();

  if (res.status === 0) {
    // A clean run must have reached the final NOTICE. Without this check a
    // silently-empty file would "pass".
    if (!/ALL CHECKS PASSED/.test(out)) {
      console.error(`  FAIL  ${f} — exited 0 but never reached 'ALL CHECKS PASSED'`);
      if (out)
        console.error(
          out
            .split('\n')
            .map((l) => `        ${l}`)
            .join('\n'),
        );
      failed += 1;
    } else {
      console.log(`  ok    ${f}`);
    }
  } else {
    console.error(`  FAIL  ${f} (exit ${res.status})`);
    if (out)
      console.error(
        out
          .split('\n')
          .map((l) => `        ${l}`)
          .join('\n'),
      );
    failed += 1;
  }
}

if (failed) {
  console.error(`\nrun-rls-tests: ${failed}/${files.length} file(s) FAILED`);
  process.exit(1);
}
console.log(`\nrun-rls-tests: ${files.length}/${files.length} passed`);
