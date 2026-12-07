/**
 * Architecture boundary rules — docs/ARCHITECTURE_BOUNDARY_POLICY.md.
 *
 * The checker runs from `npm run verify` (`scripts/check-boundaries.mjs`). These
 * tests do two things it cannot:
 *
 *   1. Prove each rule FIRES on a probe tree that repeats the violation. A gate
 *      that cannot fail is a comment, and this repo has shipped three of those.
 *   2. Prove the rule's *reason* is still recorded. Every rule here exists
 *      because of a specific incident; a rule whose origin is forgotten gets
 *      "tidied away" by the next person who finds it inconvenient.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = new URL('../../..', import.meta.url).pathname;

/**
 * Run the real checker against a copy of the real tree plus one planted file
 * (or one overwritten file). Returns the violation list so a test can assert
 * *which* rule fired, not merely that something did.
 */
function probe({ file, content, append = false }) {
  const dir = mkdtempSync(join(tmpdir(), 'bounds-'));
  try {
    for (const d of ['scripts', 'infrastructure', 'packages', 'apps', 'supabase']) {
      cpSync(join(ROOT, d), join(dir, d), { recursive: true });
    }
    const target = join(dir, file);
    if (append) {
      writeFileSync(target, readFileSync(target, 'utf8') + '\n' + content);
    } else {
      writeFileSync(target, content);
    }
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function run(dir) {
  const res = spawnSync('node', ['scripts/check-boundaries.mjs'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  const rules = new Set();
  for (const line of out.split('\n')) {
    const m = /^\s{2}(BND-\d+)\s/.exec(line);
    if (m) rules.add(m[1]);
  }
  return { status: res.status, out, rules };
}

test('baseline: the real repository passes every rule', () => {
  const res = run(ROOT);
  assert.equal(res.status, 0, `boundaries failed on the real tree:\n${res.out}`);
  assert.equal(res.rules.size, 0);
});

test('BND-1 fires on service-role material in client code', () => {
  const res = probe({
    file: 'apps/mobile/src/core/api/supabase.ts',
    content: `export const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-1'), `expected BND-1, got ${[...res.rules]}`);
});

test('BND-2 fires when the client imports server code', () => {
  const res = probe({
    file: 'apps/mobile/src/core/api/supabase.ts',
    content: `import x from '../../../infrastructure/database/seed';`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-2'), `expected BND-2, got ${[...res.rules]}`);
});

test('BND-3 fires when a customer screen calls an admin RPC', () => {
  const res = probe({
    file: 'apps/mobile/src/screens/customer/cart/PaymentSelector.tsx',
    content: `export const x = () => supabase.rpc('set_shield_config', {});`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-3'), `expected BND-3, got ${[...res.rules]}`);
});

test('BND-3 tolerates an admin screen calling an admin RPC', () => {
  /*
   * The distinction matters, and the first version of the rule got it wrong.
   * `AdminVaultScreen` calling `verify_cod_deposit` is correct layering: the
   * screen is reachable only through AdminRoot, and the function refuses anyone
   * without is_admin() in the database. Flagging it would have forced an
   * exception on day one.
   */
  const res = probe({
    file: 'apps/mobile/src/screens/admin/AdminVaultScreen.tsx',
    content: `export const x = () => supabase.rpc('verify_cod_deposit', {});`,
  });
  assert.equal(res.status, 0, `admin screen should be allowed:\n${res.out}`);
});

test('BND-4 fires on React inside an edge function', () => {
  const res = probe({
    file: 'supabase/functions/order-lifecycle/index.ts',
    content: `import React from 'react';\n`,
    append: true,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-4'), `expected BND-4, got ${[...res.rules]}`);
});

test('BND-5 fires when the shared package imports app code', () => {
  const res = probe({
    file: 'packages/shared/src/validation.ts',
    content: `import { x } from '@/store/useAppStore';`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-5'), `expected BND-5, got ${[...res.rules]}`);
});

test('BND-6 fires on a UTC business-day boundary', () => {
  const res = probe({
    file: 'infrastructure/database/088_probe.sql',
    content: `select count(*) from public.orders where placed_at::date = current_date;`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-6'), `expected BND-6, got ${[...res.rules]}`);
});

test('BND-6 accepts the IST form', () => {
  const res = probe({
    file: 'infrastructure/database/088_probe.sql',
    content:
      `select count(*) from public.orders\n` +
      ` where (placed_at AT TIME ZONE 'Asia/Kolkata')::date\n` +
      `     = (now()      AT TIME ZONE 'Asia/Kolkata')::date;`,
  });
  assert.equal(res.status, 0, `IST form should pass:\n${res.out}`);
});

test('BND-6 does not fire on a comment that quotes the broken pattern', () => {
  /*
   * Migration 086 explains the UTC-day bug in a block comment containing the
   * literal `placed_at::date = current_date`. A gate that reads comments would
   * fail on its own documentation — which pushes the next author to delete the
   * explanation rather than keep the rule.
   */
  const res = probe({
    file: 'infrastructure/database/088_probe.sql',
    content:
      `/*\n * The old version did: placed_at::date = current_date\n * which was wrong by 5h30m.\n */\n` +
      `select 1;`,
  });
  assert.equal(res.status, 0, `a comment must not trip BND-6:\n${res.out}`);
});

test('BND-7 fires when a view gates with a projected column', () => {
  const res = probe({
    file: 'infrastructure/database/089_probe.sql',
    content:
      `create view public.probe_view as\n` +
      `select (select 1) as a,\n` +
      `       public.shield_assert_admin() as _gate;`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-7'), `expected BND-7, got ${[...res.rules]}`);
});

test('BND-7 accepts a view that gates in WHERE', () => {
  const res = probe({
    file: 'infrastructure/database/089_probe.sql',
    content:
      `create view public.probe_view as\n` +
      `select (select 1) as a\n` +
      ` where public.shield_assert_admin();\n` +
      /* BND-11 also applies to this probe: a created view must revoke PUBLIC. */
      `revoke all on public.probe_view from public, anon, authenticated;\n` +
      `grant select on public.probe_view to authenticated;`,
  });
  assert.equal(res.status, 0, `WHERE gate should pass:\n${res.out}`);
});

test('BND-8 fires on a grant that never revokes PUBLIC', () => {
  const res = probe({
    file: 'infrastructure/database/090_probe.sql',
    content: `grant execute on function public.probe_fn(uuid) to authenticated;`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-8'), `expected BND-8, got ${[...res.rules]}`);
});

test('BND-8 accepts a grant paired with a revoke from public', () => {
  const res = probe({
    file: 'infrastructure/database/090_probe.sql',
    content:
      `revoke all on function public.probe_fn(uuid) from public, anon, authenticated;\n` +
      `grant execute on function public.probe_fn(uuid) to authenticated;`,
  });
  assert.equal(res.status, 0, `paired grant should pass:\n${res.out}`);
});

test('BND-9 fires when the client sends a server-derived money field', () => {
  const res = probe({
    file: 'apps/mobile/src/features/customer/hooks/useShieldCodStatus.ts',
    content: `export const y = () => fetch('/x', { body: JSON.stringify({ payable_paise: 1 }) });`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-9'), `expected BND-9, got ${[...res.rules]}`);
});

test('BND-9 tolerates reporting cash actually collected', () => {
  /*
   * `cash_collected_paise` is NOT a client assertion of what is owed. It reports
   * physical cash, and the server validates it against an immutable order total.
   * Banning it would break the only honest path a short-changed rider has.
   */
  const res = probe({
    file: 'apps/mobile/src/features/rider/hooks/useRiderHandover.ts',
    content: `export const z = () => fetch('/o', { body: JSON.stringify({ cash_collected_paise: 80000 }) });`,
  });
  assert.equal(res.status, 0, `cash report should pass:\n${res.out}`);
});

test('BND-10 fires on a hard-coded COD policy threshold', () => {
  const res = probe({
    file: 'apps/mobile/src/features/customer/hooks/useShieldCodStatus.ts',
    content: `export const T = 150000;`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-10'), `expected BND-10, got ${[...res.rules]}`);
});

test('BND-11 fires on a view created without revoking PUBLIC', () => {
  /*
   * Three Shield views shipped readable by anon because `create view` grants
   * SELECT to PUBLIC and `grant … to authenticated` only adds. Caught by this
   * rule after the fact, against the live project:
   *   has_table_privilege('anon', 'public.shield_cod_ledger', 'SELECT') = true
   */
  const res = probe({
    file: 'infrastructure/database/091_probe.sql',
    content: `create view public.probe_view as select 1 as a;\n` +
             `grant select on public.probe_view to authenticated;`,
  });
  assert.notEqual(res.status, 0);
  assert.ok(res.rules.has('BND-11'), `expected BND-11, got ${[...res.rules]}`);
});

test('BND-11 accepts a view whose revoke spans multiple lines', () => {
  const res = probe({
    file: 'infrastructure/database/091_probe.sql',
    content: `create view public.probe_view as select 1 as a;\n` +
             `revoke all on public.probe_view\n` +
             `  from public, anon, authenticated;\n` +
             `grant select on public.probe_view to authenticated;`,
  });
  assert.equal(res.status, 0, `multi-line revoke should pass:\n${res.out}`);
});

test('every rule in the checker is named in the policy document', () => {
  /*
   * A rule with no documentation is a rule nobody can satisfy on purpose. The
   * policy doc lists all ten with the incident that produced them; this test
   * keeps the two artefacts from drifting.
   */
  const checker = readFileSync(join(ROOT, 'scripts', 'check-boundaries.mjs'), 'utf8');
  const policy = readFileSync(join(ROOT, 'docs', 'ARCHITECTURE_BOUNDARY_POLICY.md'), 'utf8');

  const rules = new Set([...checker.matchAll(/'(BND-\d+)'/g)].map((m) => m[1]));
  assert.ok(rules.size >= 10, `expected ≥10 rules, found ${rules.size}`);

  for (const rule of rules) {
    assert.ok(policy.includes(rule), `policy doc does not mention ${rule}`);
  }
});

test('the policy document states the timezone rule and the IST form', () => {
  const policy = readFileSync(join(ROOT, 'docs', 'ARCHITECTURE_BOUNDARY_POLICY.md'), 'utf8');
  assert.match(policy, /Asia\/Kolkata/, 'the IST rule must name the zone');
  assert.match(policy, /AT TIME ZONE 'Asia\/Kolkata'/, 'the correct form must appear verbatim');
  assert.match(policy, /never bare\s*\n?\s*`?ts::date/, 'the wrong form must be named too');
});

test('the policy document forbids the frontend authority categories', () => {
  /*
   * Spot-check the list the user supplied, so a future edit cannot quietly drop
   * a category. These are the ones that map to money or access.
   */
  const policy = readFileSync(join(ROOT, 'docs', 'ARCHITECTURE_BOUNDARY_POLICY.md'), 'utf8');
  for (const term of [
    'Product pricing',
    'Final payable amounts',
    'Wallet transactions',
    'ZaffCoin transactions',
    'COD eligibility',
    'Fraud risk decisions',
    'Payment verification',
    'Delivery verification',
    'Financial settlements',
  ]) {
    assert.ok(policy.includes(term), `policy no longer forbids frontend authority over: ${term}`);
  }
});
