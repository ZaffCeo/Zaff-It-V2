/**
 * A browser cannot move money — migration 138, from the app's side.
 *
 * The SQL proof (`scripts/test-sql-client-cannot-move-money.mjs`) runs the
 * attack as the real `authenticated` role. This file guards the two ways a
 * future change can quietly undo it *without touching the database*:
 *
 *   1. Someone puts a direct `.from('orders').update(...)` back in the app. It
 *      would fail in production (no grant), but only after a shopkeeper tapped
 *      "Accept" and saw nothing happen.
 *   2. The migration stops revoking, or the guard trigger is dropped, and the
 *      next blanket `GRANT` reopens it — exactly how this hole appeared once.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const sql = read('infrastructure/database/138_client_cannot_move_money.sql');
const flat = sql.replace(/\s+/g, ' ');
/** Code only: a comment is allowed to explain why `auth.uid()` is wrong. */
const stripComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const flatCode = stripComments(sql).replace(/\s+/g, ' ');
const hook = read('apps/mobile/src/features/merchant/hooks/useMerchantOrders.ts');

test('no client file writes orders directly', () => {
  const files = [
    'apps/mobile/src/features/merchant/hooks/useMerchantOrders.ts',
    'apps/mobile/src/features/merchant/hooks/useMerchantDashboard.ts',
    'apps/mobile/src/features/merchant/hooks/useMerchantInventory.ts',
  ];
  for (const file of files) {
    const src = read(file);
    assert.doesNotMatch(
      src,
      /from\(['"]orders['"]\)\s*\.\s*(update|insert|upsert|delete)/,
      `${file} writes orders directly — use merchant_set_order_status()`,
    );
  }
});

test('the shop moves orders through one validated function', () => {
  assert.match(flat, /create or replace function public\.merchant_set_order_status\(/);
  /* Delivery is the rider's step, not the shop's — the whole point. */
  assert.match(
    flat,
    /p_status not in \('accepted', 'preparing', 'ready_for_pickup', 'cancelled'\)/,
  );
  assert.match(flat, /status_transition: cannot move from % to %/);
  /* Cancelling returns the goods to the shelf. */
  assert.match(flat, /perform public\.release_inventory\(/);
  assert.equal(
    hook.match(/\.rpc\('merchant_set_order_status'/g)?.length,
    2,
    'both writes must use the RPC',
  );
  assert.match(hook, /packing: 'preparing'/);
});

test('client write privileges are gone on every money table', () => {
  assert.match(
    flat,
    /revoke insert, update, delete, truncate, references, trigger on public\.orders from authenticated, anon/,
  );
  for (const table of [
    'order_items',
    'rider_tips',
    'return_requests',
    'payments',
    'refunds',
    'wallet_ledger',
    'rider_cod_deposits',
    'seller_settlements',
    'settlement_ledger',
    'seller_subscriptions',
    'seller_plan_requests',
  ]) {
    assert.ok(flat.includes(`'${table}'`), `138 does not revoke on ${table}`);
  }
});

test('the guard is a trigger, so a future blanket grant cannot reopen it', () => {
  assert.match(flat, /create or replace function public\.guard_orders_client_write\(\)/);
  assert.match(flat, /if current_user in \('authenticated', 'anon'\) then/);
  assert.match(flat, /before insert or update or delete on public\.orders/);
  /* `auth.uid()` (or `is_admin()`) would let any signed-in seller through;
     `current_user` is the session role, which is the function owner inside a
     SECURITY DEFINER call and `authenticated` for a browser request. */
  const body = flatCode.slice(
    flatCode.indexOf('create or replace function public.guard_orders_client_write'),
    flatCode.indexOf('revoke all on function public.guard_orders_client_write'),
  );
  assert.ok(body.length > 0, 'guard function body not found');
  assert.doesNotMatch(body, /auth\.uid|is_admin/);
});

test('a shop cannot claim a discount that is not there', () => {
  assert.match(flat, /price_above_mrp: selling % is above MRP %/);
  assert.match(flat, /before insert or update of selling_price_paise, mrp_paise/);
  assert.match(flat, /create or replace function public\.guard_store_product_price_ceiling\(\)/);
});
