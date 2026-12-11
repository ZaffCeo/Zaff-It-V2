/**
 * P0 schema rules — the promises `101_zscfe_packages_allocations.sql` makes.
 *
 * ── WHY A TEST AT ALL, FOR A MIGRATION ──────────────────────────────────────
 * Because three of the five failures this file guards against cannot be seen in a
 * screenshot and would not fail any other gate:
 *
 *  1. **The duplicate table.** The brief lists `seller_offers`, `seller_orders`,
 *     `cod_collections`, `order_events` and `riders`. All five already exist under
 *     other names. Re-creating one forks either money or identity, and nothing in
 *     the app breaks on the day it lands — it breaks a month later, in a report.
 *  2. **A table without RLS.** Supabase's default privileges hand `anon` ALL on a
 *     new table; RLS off means an unauthenticated client reads every parcel, every
 *     money split and every dispatch decision. The SQL-side checkers catch this,
 *     but they only run in the DB job.
 *  3. **A balance rule that is not deferred.** Payment allocation must be checked at
 *     COMMIT, not per row: the first allocation line would fail against a payment
 *     it is legitimately part of.
 *
 * The rest is documentation-as-assertions: the admin-override rule, the sign rule
 * on negative allocations, and the package link on `delivery_tasks`.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const MIGRATION = 'infrastructure/database/101_zscfe_packages_allocations.sql';

/** The file with `--` comments removed, so prose cannot satisfy an assertion. */
const sql = readFileSync(join(root, MIGRATION), 'utf8').replace(/--[^\n]*/g, ' ');

const NEW_TABLES = [
  'cancellation_reasons',
  'fulfillment_packages',
  'fulfillment_items',
  'delivery_batches',
  'delivery_batch_stops',
  'payment_allocations',
  'dispatch_plans',
  'dispatch_decisions',
] as const;

test('every table P0 adds is created exactly once', () => {
  for (const table of NEW_TABLES) {
    const created = sql.match(new RegExp(`create table if not exists public\\.${table}\\b`, 'gi'));
    assert.equal(created?.length, 1, `${table} must be created once, with if-not-exists`);
  }
});

test('no table already modelled elsewhere is created again', () => {
  /*
   * The brief's Phase-11 list, as a ban. Each of these has a home:
   *   store_products · orders.parent_order_id · shield_order_events ·
   *   shield_cod_collections · settlement_ledger · profiles + rider_duty_state ·
   *   merchants + stores.
   * Creating one of them is how the same rupee gets two ledgers.
   */
  const forbidden = [
    'seller_offers',
    'seller_orders',
    'seller_profiles',
    'seller_ledger',
    'cod_collections',
    'order_events',
  ];
  for (const name of forbidden) {
    assert.equal(
      new RegExp(`create table[^;]*public\\.${name}\\b`, 'i').test(sql),
      false,
      `public.${name} already exists under another name — see docs/ZSDE-PHASE0-AUDIT.md §4`,
    );
  }
});

test('every new table has RLS, a policy and no anon grant', () => {
  for (const table of NEW_TABLES) {
    assert.match(
      sql,
      new RegExp(`alter table public\\.${table}\\s+enable row level security`, 'i'),
      `${table}: RLS is not enabled`,
    );
    assert.match(
      sql,
      new RegExp(`create policy [a-z_]+\\s+on public\\.${table}`, 'i'),
      `${table}: RLS without a policy is deny-all for everyone, including ops`,
    );
    assert.match(
      sql,
      new RegExp(`revoke all on public\\.${table}\\s+from public, anon, authenticated`, 'i'),
      `${table}: Supabase's default privileges give anon ALL — revoke it`,
    );
  }
});

test('the payment split must sum to the amount actually paid, at COMMIT', () => {
  assert.match(
    sql,
    /create constraint trigger payment_allocations_balanced[\s\S]{0,200}?deferrable initially deferred/i,
    'the balance check must be a DEFERRED constraint trigger — an immediate one rejects the first line of a valid split',
  );
  assert.match(
    sql,
    /if v_allocated <> v_paid then[\s\S]{0,200}?raise exception/i,
    'the trigger must raise when allocations do not equal the payment',
  );
});

test('a partial refund can still be recorded', () => {
  /*
   * The subtle one. The split allocates what was paid; a refund later adds a
   * negative line while `payments.amount_paise` stays as it was. If the balance
   * trigger summed every row, the first refund would fail the check and refunds
   * would be unrecordable. So refunds are summed separately and only bounded.
   */
  assert.match(
    sql,
    /where payment_id = v_payment_id\s+and kind <> 'refund'/i,
    'the balance sum must skip refund lines',
  );
  assert.match(
    sql,
    /refunds exceed the amount paid/i,
    'refunds must still be bounded by what was paid',
  );
});

test('discounts and refunds are the only negative allocations', () => {
  // A negative "delivery fee" is a payout disguised as a charge.
  assert.match(
    sql,
    /check \(\(kind in \('discount', 'refund'\)\) = \(amount_paise < 0\)\)/i,
    'the sign of an allocation must be derived from its kind',
  );
  assert.match(sql, /amount_paise integer not null check \(amount_paise <> 0\)/i);
});

test('an admin override must name its admin and its reason', () => {
  assert.match(
    sql,
    /decided_by <> 'admin'\s+or \(admin_id is not null and char_length\(coalesce\(reason, ''\)\) >= 8\)/i,
    'the "reason required for overrides" rule belongs in the schema, not only in the admin screen',
  );
});

test('a parcel cannot be packed twice, or contain another order’s line', () => {
  assert.match(sql, /create constraint trigger fulfillment_items_fit_order/i);
  assert.match(
    sql,
    /does not belong to the package''s order/i,
    'the trigger must refuse a line from a different order',
  );
  assert.match(sql, /v_packed > v_ordered then/i);
});

test('delivery_tasks gains a package link without changing what it is', () => {
  assert.match(
    sql,
    /alter table public\.delivery_tasks\s+add column if not exists package_id uuid references public\.fulfillment_packages/i,
    'a task stays one order/trip; package_id says which parcel it carries',
  );
});

test('the cancellation taxonomy has both actors and a required-note flag', () => {
  for (const actor of ['customer', 'seller', 'rider', 'system']) {
    assert.ok(sql.includes(`'${actor}'`), `actor ${actor} is missing from the taxonomy check`);
  }
  assert.match(sql, /requires_note\s+boolean not null default false/i);
  assert.match(
    sql,
    /on conflict \(code\) do nothing/i,
    'seeding must be idempotent so the migration can be re-run',
  );
});
