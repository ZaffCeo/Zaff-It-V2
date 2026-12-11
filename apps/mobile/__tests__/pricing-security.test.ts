/**
 * Pricing-security invariants, checked against migration source.
 *
 * ── WHY A STATIC TEST WHEN THERE IS A LIVE SQL TEST ─────────────────────────
 * `infrastructure/tests/pricing_tamper.sql` is the real proof, but it needs
 * `psql` + `DATABASE_URL` and therefore does not run in the default CI job — a
 * guard that only exists in a file nobody runs is how the SECURITY DEFINER bug in
 * migration 081 shipped in the first draft.
 *
 * This test reads the migration source and asserts the properties that make the
 * guards work. It cannot prove a policy is correct; it can prove nobody quietly
 * deleted a guard, flipped one back to SECURITY DEFINER (which makes it a no-op),
 * or added a write policy to an append-only table.
 *
 * Every assertion below corresponds to a bug that was actually found and fixed
 * during this change, so the failure messages say what will break in production.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

/*
 * Reads the directory, not `git ls-files`.
 *
 * The first version used `git ls-files`, which lists only *tracked* files — and
 * these three migrations are new, so the checker scanned zero of them and every
 * guard assertion passed vacuously. It reported success by finding nothing, which
 * is precisely the failure mode it was written to prevent.
 */
const migrations = (): string[] =>
  readdirSync(join(root, 'infrastructure/database'))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => `infrastructure/database/${f}`);

const readMigration = (name: string): string =>
  readFileSync(join(root, 'infrastructure/database', name), 'utf8');

test('the pricing-security migrations exist', () => {
  for (const f of [
    '079_price_audit_trail.sql',
    '080_price_band_guard.sql',
    '081_order_item_immutability.sql',
  ]) {
    assert.ok(existsSync(join(root, 'infrastructure/database', f)), `${f} is missing`);
  }
});

test('no guard trigger is SECURITY DEFINER', () => {
  /*
   * THE BUG THIS PREVENTS
   * The first draft of 081 made the guards SECURITY DEFINER, matching every other
   * function in the schema. Inside such a function `current_user` is the owner
   * (postgres), so the "is this a privileged caller?" check was always true and the
   * guard never raised. Measured live: current_user reads 'postgres' under
   * DEFINER and 'authenticated' under INVOKER.
   *
   * A guard that cannot fail is worse than no guard — it reads as coverage.
   */
  /*
   * NOTE ON THE WINDOW SIZE — this test's first draft used 600 characters, and the
   * correction comment inside 081 is longer than that, so the regex matched nothing
   * and `continue` skipped the file. Mutating the migration to SECURITY DEFINER did
   * not fail the suite: the checker had the exact "silently tests nothing" defect it
   * exists to catch. The window is now generous, and a guard whose header cannot be
   * located is a failure rather than a skip.
   */
  const found: string[] = [];
  const offenders: string[] = [];
  for (const name of [
    'guard_order_item_immutable',
    'guard_order_amounts_immutable',
    'guard_store_product_price_band',
  ]) {
    const re = new RegExp(
      `create or replace function public\\.${name}\\(\\)[\\s\\S]*?\\bas\\s+\\$\\$`,
      'i',
    );
    let located = false;
    for (const m of migrations()) {
      const src = readFileSync(join(root, m), 'utf8');
      const match = src.match(re);
      if (!match) continue;
      located = true;
      found.push(name);
      /*
       * Strip comments before testing. Migrations 080 and 081 carry correction
       * headers that *say* "the first draft was SECURITY DEFINER" — matching raw
       * source flagged the documentation of the fix as the bug itself. A checker
       * has to read the code, not the prose about the code.
       */
      const code = match[0].replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
      if (/security\s+definer/i.test(code)) {
        offenders.push(`${m}: ${name} is SECURITY DEFINER (the role check becomes a no-op)`);
      }
    }
    assert.ok(located, `${name} was not found in any migration — was the guard deleted?`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
  assert.equal(found.length, 3, `expected 3 guard definitions, located ${found.length}`);
});

test('every guard pins search_path', () => {
  /* The repo convention, and the reason 189 functions were clean before this
   * change. A SECURITY DEFINER function without a pinned search_path is a
   * privilege-escalation vector; a trigger function without one can resolve
   * `public.is_admin()` to an attacker-created schema. */
  const src =
    readMigration('081_order_item_immutability.sql') +
    readMigration('080_price_band_guard.sql') +
    readMigration('079_price_audit_trail.sql');
  const definitions = src.match(/create or replace function public\.\w+\(\)[\s\S]*?\$\$/gi) ?? [];
  assert.ok(
    definitions.length >= 4,
    `expected at least 4 trigger functions, found ${definitions.length}`,
  );
  for (const d of definitions) {
    assert.match(
      d,
      /set search_path to 'public', 'auth'/i,
      `missing search_path in:\n${d.slice(0, 160)}`,
    );
  }
});

test('order amount immutability watches every money column', () => {
  /*
   * The first draft fired on `total_paise` only, so a write that changed
   * `subtotal_paise` alone slipped past. All seven columns the brief names are
   * required here.
   */
  const src = readMigration('081_order_item_immutability.sql');
  for (const col of [
    'subtotal_paise',
    'tax_paise',
    'discount_paise',
    'delivery_fee_paise',
    'handling_fee_paise',
    'wallet_discount_paise',
    'total_paise',
  ]) {
    assert.match(
      src,
      new RegExp(`new\\.${col} is distinct from old\\.${col}`),
      `guard does not watch ${col}`,
    );
  }
});

test('the price-history table is append-only', () => {
  const src = readMigration('079_price_audit_trail.sql');
  /* Exactly one policy, and it is SELECT. A second policy that permits INSERT or
   * UPDATE would let an attacker rewrite the trail — which is the whole point of
   * the trail. */
  const policies = src.match(/create policy \w+ on public\.price_history[\s\S]*?;/gi) ?? [];
  assert.equal(
    policies.length,
    1,
    `expected exactly one policy on price_history, found ${policies.length}`,
  );
  assert.match(policies[0], /for select/i);
  assert.match(
    src,
    /revoke insert, update, delete, truncate on public\.price_history from public, anon, authenticated/i,
  );
});

test('price history records both prices, the actor, the role and a version', () => {
  /* Section F of the brief, column by column. */
  const src = readMigration('079_price_audit_trail.sql');
  for (const col of [
    'previous_selling_price_paise',
    'new_selling_price_paise',
    'product_id',
    'store_product_id',
    'store_id',
    'actor_id',
    'actor_role',
    'reason',
    'version',
    'changed_at',
  ]) {
    assert.ok(src.includes(col), `price_history is missing ${col} (section F of the brief)`);
  }
});

test('the price-history trigger counts versions under a per-SKU lock', () => {
  /* Two concurrent price writes both reading version N and both writing N+1 would
   * produce a history with two rows claiming the same version inside two
   * transactions. The advisory lock serialises writers of the same SKU without
   * blocking any other SKU. */
  const src = readMigration('079_price_audit_trail.sql');
  assert.match(src, /pg_advisory_xact_lock/);
  assert.match(src, /coalesce\(max\(version\), 0\) \+ 1/);
});

test('no client-writable policy exists on an append-only pricing table', () => {
  const guardFiles = ['079_price_audit_trail.sql'];
  for (const f of guardFiles) {
    const src = readMigration(f);
    assert.doesNotMatch(
      src,
      /create policy[^;]*?\bfor (insert|update|delete|all)\b[^;]*?on public\.price_history/i,
    );
  }
});

test('the tamper test suite covers every attack the brief lists', () => {
  const src = readFileSync(join(root, 'infrastructure/tests/pricing_tamper.sql'), 'utf8');
  /* The brief enumerates eleven attacks. Each must be traceable to a block, or the
   * suite is answering a question nobody asked. */
  const required = [
    ['A1', 'frontend/product price manipulation'],
    ['A2', 'modified order totals'],
    ['A3', 'order-item price rewrite'],
    ['A4', 'unauthorised merchant price change'],
    ['A5', 'coupon manipulation'],
    ['A6', 'GST manipulation'],
    ['A7', 'price swing past the band guard'],
    ['A8', 'audit-trail tampering'],
    ['A9', 'audit records the change (positive test)'],
    ['A10', 'guest cannot write pricing tables'],
    ['A11', 'guards exist, are enabled, and are INVOKER'],
  ];
  for (const [id] of required) {
    assert.match(src, new RegExp(`-- ${id} ·`), `pricing_tamper.sql has no ${id} block`);
  }
  /* And it must be safe to run against production: wrapped, rolled back. */
  assert.match(src, /^\s*BEGIN;/m);
  assert.match(src, /^\s*ROLLBACK;/m);
  assert.doesNotMatch(src, /^\s*COMMIT;/m, 'the tamper suite must never commit');
});

test('the tamper suite builds its own fixture instead of assuming catalogue rows', () => {
  /* A test that depends on existing products silently stops testing anything the
   * day the catalogue is empty — and the launch-blocker list says it is. The first
   * draft of the fixture also failed on NOT NULL category_id/sku/slug, which is
   * why this asserts the full insert. */
  const src = readFileSync(join(root, 'infrastructure/tests/pricing_tamper.sql'), 'utf8');
  assert.match(
    src,
    /insert into public\.products \(category_id, sku, name, slug, unit_label, gst_bps, is_active\)/i,
  );
  assert.match(src, /insert into public\.store_products/i);
  assert.match(src, /insert into public\.inventory/i);
});
