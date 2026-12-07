/**
 * The drift gate exists because a migration can be written, reviewed, committed
 * and never applied — which is exactly what happened to 070_zaffy_answer_cache.
 * The cache sat at a 0% hit rate and no gate noticed, because nothing compared
 * what the code needs against what the database has.
 *
 * These tests check the checker, not the database:
 *
 *  1. `--static` must FAIL when the app calls an RPC that no migration defines.
 *     That is the whole point — a gate that cannot fail is a comment.
 *  2. It must pass on the real repo, so it is not permanently red.
 *  3. The gate must be wired into `npm run verify`, or nobody runs it.
 *  4. The message must not claim more than it checked. A static run cannot know
 *     whether a migration was APPLIED — saying so would be the same class of
 *     error as inventing a byte count for the hook secret.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = new URL('../../..', import.meta.url).pathname;
const script = join(ROOT, 'scripts', 'check-migration-drift.mjs');

const runStatic = (cwd) => {
  try {
    const out = execFileSync('node', [script, '--static'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, out };
  } catch (err) {
    return { code: err.status ?? 1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
};

test('the real repo passes the static drift gate', () => {
  const r = runStatic(ROOT);
  assert.equal(r.code, 0, `expected pass, got:\n${r.out}`);
  assert.match(r.out, /all defined/);
});

test('the static run never claims to have checked the live database', () => {
  const r = runStatic(ROOT);
  // A static pass must not read as "the database has these" — only a run with
  // PSQL_URL can say that, and a migration file is not an applied migration.
  assert.match(r.out, /live presence needs PSQL_URL/);
  assert.doesNotMatch(r.out, /0 missing/, 'that phrasing belongs to the live check');
});

test('an RPC the app calls but no migration defines FAILS the gate', () => {
  /**
   * Reproduce the original bug in miniature: add a call site for a function that
   * does not exist anywhere in the migrations. This is what 070 would have looked
   * like if the SQL had never been written at all.
   */
  const dir = mkdtempSync(join(tmpdir(), 'drift-'));
  try {
    cpSync(join(ROOT, 'scripts'), join(dir, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'infrastructure'), join(dir, 'infrastructure'), { recursive: true });
    cpSync(join(ROOT, 'apps', 'mobile', 'src'), join(dir, 'apps', 'mobile', 'src'), {
      recursive: true,
    });
    cpSync(join(ROOT, 'supabase', 'functions'), join(dir, 'supabase', 'functions'), {
      recursive: true,
    });

    const probe = join(dir, 'apps', 'mobile', 'src', 'dead_rpc_probe.ts');
    writeFileSync(probe, "export const q = () => supabase.rpc('rpc_that_does_not_exist');\n");

    const r = runStatic(dir);
    assert.equal(r.code, 1, 'the gate must fail when a called RPC is undefined');
    assert.match(r.out, /rpc_that_does_not_exist/);
    assert.match(r.out, /defined NOWHERE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the gate is wired into npm run verify', () => {
  const verify = readFileSync(join(ROOT, 'scripts', 'verify.mjs'), 'utf8');
  assert.match(verify, /drift:\s*\{[^}]*check-migration-drift\.mjs/);
});
