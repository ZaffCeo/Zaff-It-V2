/**
 * Grant-hygiene rules. Each test names the production bug it would have caught,
 * because a rule whose origin is forgotten gets "tidied" away.
 *
 * The checker runs from `npm run verify` (`scripts/check-grant-hygiene.mjs`).
 * These tests drive `checkGrants()` directly against a probe directory: every
 * rule must FIRE on a file that repeats the mistake. A gate that cannot fail is
 * a comment — and this repo has shipped three gates that could not fail.
 */
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = new URL('../../..', import.meta.url).pathname;

/** Run the real checker against the real tree + one probe migration. */
const probe = async (sql) => {
  const dir = mkdtempSync(join(tmpdir(), 'grants-'));
  try {
    cpSync(join(ROOT, 'scripts'), join(dir, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'infrastructure'), join(dir, 'infrastructure'), { recursive: true });
    cpSync(join(ROOT, 'apps', 'mobile', 'src'), join(dir, 'apps', 'mobile', 'src'), {
      recursive: true,
    });
    writeFileSync(join(dir, 'infrastructure', 'database', '999_probe.sql'), sql);
    const { checkGrants } = await import(join(dir, 'scripts', 'check-grant-hygiene.mjs'));
    return checkGrants();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const real = await import(join(ROOT, 'scripts', 'check-grant-hygiene.mjs'));

test('the real migrations pass', () => {
  const { files, problems } = real.checkGrants();
  assert.equal(problems.length, 0, problems.join('\n'));
  assert.ok(files >= 91, `expected >= 91 migrations, saw ${files}`);
});

test('REVOKE ALL … FROM anon without PUBLIC is rejected — the 070 bug', async () => {
  // 070 revoked the cache RPCs from anon/authenticated but never PUBLIC, so the
  // SECURITY DEFINER writer stayed callable by any unauthenticated client.
  const { problems } = await probe(
    'revoke all on function public.probe_fn(text) from anon, authenticated;\n',
  );
  assert.ok(
    problems.some((p) => /targets a role without PUBLIC/.test(p)),
    problems.join('\n'),
  );
});

test('CREATE OR REPLACE after a REVOKE is rejected — the 021 bug', async () => {
  // 021 revoked settle_delivered_order_inventory at line 25 and re-created it at
  // line 29. Any signed-in user could call it live: SECURITY DEFINER, no guard.
  const { problems } = await probe(
    'revoke execute on function public.probe_fn() from public, anon;\n' +
      'create or replace function public.probe_fn() returns void language sql as $$ select 1 $$;\n',
  );
  assert.ok(
    problems.some((p) => /runs AFTER its REVOKE/.test(p)),
    problems.join('\n'),
  );
});

test('a revoke that comes AFTER the replace is accepted', async () => {
  // The corrected shape: replace first, revoke last.
  const { problems } = await probe(
    'create or replace function public.probe_fn() returns void language sql as $$ select 1 $$;\n' +
      // `public,` is required too — a revoke that skips PUBLIC is a separate
      // rule, and running it here would make this test fail for the wrong reason.
      'revoke execute on function public.probe_fn() from public, anon;\n',
  );
  assert.equal(problems.filter((p) => /probe_fn/.test(p)).length, 0, problems.join('\n'));
});

test('a new table without its own revoke is rejected — the DEFAULT PRIVILEGES trap', async () => {
  // _security_audit_applied exists in production with no migration and anon
  // holding ALL on it. Supabase's default privileges do that to every new table.
  const { problems } = await probe('create table public.probe_table (id uuid primary key);\n');
  assert.ok(
    problems.some((p) => /never revokes anon\/PUBLIC write grants/.test(p)),
    problems.join('\n'),
  );
});

test('a table that DOES revoke passes — the rule is not "no new tables"', async () => {
  const { problems } = await probe(
    'create table public.probe_table (id uuid primary key);\n' +
      'revoke all on public.probe_table from public, anon, authenticated;\n',
  );
  assert.equal(problems.filter((p) => /probe_table/.test(p)).length, 0, problems.join('\n'));
});

test('a function revoke does NOT satisfy the table rule — the false negative', async () => {
  // The first draft of rule 4 matched `revoke all on function … from anon` and
  // stayed silent on a file that created an unprotected table.
  const { problems } = await probe(
    'create table public.probe_table (id uuid primary key);\n' +
      'revoke all on function public.some_fn(text) from public, anon;\n',
  );
  assert.ok(
    problems.some((p) => /never revokes anon\/PUBLIC write grants/.test(p)),
    problems.join('\n'),
  );
});

test('granting TRUNCATE to anon is rejected — RLS does not filter TRUNCATE', async () => {
  const { problems } = await probe('grant truncate on public.orders to anon;\n');
  assert.ok(
    problems.some((p) => /RLS does not apply to TRUNCATE/.test(p)),
    problems.join('\n'),
  );
});

test('revoking a function the app calls without re-granting is rejected — the 075 bug', async () => {
  // 075 revoked get_ad_pricing() as "internal" and broke MerchantAdsScreen,
  // which calls it from a Promise.all to render today's rates.
  const { problems } = await probe(
    'revoke execute on function public.get_ad_pricing() from public, anon, authenticated;\n',
  );
  assert.ok(
    problems.some((p) => /never re-grants it/.test(p)),
    problems.join('\n'),
  );
});

test('a service-role-only function is exempt by name, with its reason recorded', async () => {
  // The cache writer is called from the edge function with the service key, so
  // locking it down is correct and must not be flagged.
  const { problems } = await probe(
    'revoke all on function public.zaffy_cache_store(text) from public, anon, authenticated;\n',
  );
  assert.equal(problems.filter((p) => /zaffy_cache_store/.test(p)).length, 0, problems.join('\n'));
});

test('every SERVICE_ROLE_ONLY entry carries a reason', () => {
  // An exception without a reason is how a real lockout gets waved through.
  const src = readFileSync(join(ROOT, 'scripts', 'check-grant-hygiene.mjs'), 'utf8');
  const block = /SERVICE_ROLE_ONLY = new Set\(\[([\s\S]*?)\]\);/.exec(src);
  assert.ok(block, 'SERVICE_ROLE_ONLY not found');
  const withReason = block[1].split('\n').filter((l) => /'[a-z_]+',\s*\/\//.test(l));
  const total = block[1].split('\n').filter((l) => /'[a-z_]+',/.test(l));
  assert.equal(withReason.length, total.length, 'every entry needs a `// reason`');
});

test('the baseline is a cutoff number, not a list of files', () => {
  // A list invites "add the next file to make it pass". A number states the rule:
  // everything from 070 onward must comply, and a new migration cannot be
  // grandfathered without renaming it — which review sees.
  const src = readFileSync(join(ROOT, 'scripts', 'check-grant-hygiene.mjs'), 'utf8');
  assert.match(src, /const RULES_START_AT = \d+;/);
  assert.doesNotMatch(
    src,
    /PRE_RULE_BASELINE = new Set/,
    'the file list was replaced by a cutoff on purpose',
  );
});

test('migrationNumber reads the number a reviewer reads', () => {
  assert.equal(real.migrationNumber('070_zaffy_answer_cache.sql'), 70);
  assert.equal(real.migrationNumber('062e_sos_duty_authz_custody.sql'), 62);
  assert.equal(real.migrationNumber('074_anon_execute_and_truncate_lockdown.sql'), 74);
  assert.equal(real.isGrandfathered('069_medicine_delivery.sql'), true);
  assert.equal(real.isGrandfathered('070_zaffy_answer_cache.sql'), false);
});
