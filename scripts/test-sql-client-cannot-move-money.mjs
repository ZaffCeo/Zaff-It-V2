#!/usr/bin/env node
/**
 * A browser cannot move money — migration 138.
 *
 * ── WHAT THIS CATCHES ───────────────────────────────────────────────────────
 * Production granted `UPDATE` on `public.orders` to `authenticated`, and the RLS
 * policy scopes the row, never the columns. Amounts were frozen, `status` was
 * not — so one PATCH on a shop's own order could set `delivered`, which fires
 * `trg_settle_on_delivered` and `trg_seller_earnings`. Free money in one request.
 *
 * This runs the same writes an attacker would, as the real `authenticated` role,
 * and asserts every one of them fails — and that the shop's legitimate work
 * (accept → pack → ready, cancel with stock returned) still succeeds through
 * `merchant_set_order_status()`.
 *
 * Usage: npm run test:sql
 */
import { createLocalDb, applyMigrations } from './lib/pg-local.mjs';

let passed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
const has138 = applied.includes('138_client_cannot_move_money.sql');
check('138 applies on a real Postgres', has138);
if (!has138) {
  for (const f of failed.filter((x) => x.file.startsWith('138'))) console.log(`  ${f.message}`);
  process.exit(1);
}

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

const ownerId = 'bbbbbbbb-3333-4000-8000-000000000138';
const otherId = 'bbbbbbbb-3333-4000-8000-000000000139';
const customerId = 'bbbbbbbb-3333-4000-8000-000000000140';

await db.exec(`
  insert into auth.users (id, phone) values ('${ownerId}', '+919000001381');
  insert into auth.users (id, phone) values ('${otherId}', '+919000001382');
  insert into auth.users (id, phone) values ('${customerId}', '+919000001383');
  update public.merchants set owner_user_id = '${ownerId}'
   where id = (select merchant_id from public.stores where slug = 'resha-fashion');
`);

const storeId = (await one(`select id from public.stores where slug = 'resha-fashion'`)).id;
const zoneId = (await one(`select service_zone_id from public.stores where id = $1`, [storeId]))
  .service_zone_id;
/* The service-hours guard (024) is real and would reject an order written at
   test time; the point of this file is authorisation, so the window is opened
   for the whole day rather than the clock being mocked. */
await db.query(
  `update public.service_zones set service_open_time = '00:00', service_close_time = '23:59' where id = $1`,
  [zoneId],
);
const spRow = await one(
  `select id, product_id from public.store_products where store_id = $1 limit 1`,
  [storeId],
);
const productId = spRow.id;
const catalogueProductId = spRow.product_id;

/** Creates an order the way the server would, then returns to a clean session. */
const makeOrder = async (status = 'placed') => {
  const order = await one(
    `insert into public.orders
       (order_number, customer_id, store_id, service_zone_id, status, payment_method,
        delivery_address_snapshot, fulfillment_type, idempotency_key,
        subtotal_paise, tax_paise, delivery_fee_paise, discount_paise, total_paise,
        placed_at)
     values ('T-138-' || floor(random() * 100000)::text, $1, $2, $3, $4, 'cod',
             '{"line1":"Test lane","city":"Makrana","pincode":"341505"}'::jsonb, 'merchant',
             'test-138-' || floor(random() * 1000000)::text,
             10000, 0, 3000, 0, 13000, now())
     returning *`,
    [customerId, storeId, zoneId, status],
  );
  await db.query(
    `insert into public.order_items
       (order_id, store_product_id, product_id, product_name_snapshot, unit_label_snapshot,
        qty, mrp_paise, unit_price_paise, line_total_paise)
     values ($1, $2, $3, 'Test item', '1 pc', 2, 5000, 5000, 10000)`,
    [order.id, productId, catalogueProductId],
  );
  await db.query(
    `update public.inventory set reserved_qty = reserved_qty + 2 where store_product_id = $1`,
    [productId],
  );
  return order;
};

/** Runs `sql` as the given role/user; returns { ok, error }. */
const asRole = async (role, userId, sql, params) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  await db.query(`set role ${role}`);
  try {
    const result = await db.query(sql, params);
    return { ok: true, rows: result.rows };
  } catch (error) {
    return { ok: false, error: error.message ?? String(error) };
  } finally {
    await db.query('reset role');
  }
};

// ── The attack the hole allowed ─────────────────────────────────────────────
const order = await makeOrder('placed');

const delivered = await asRole(
  'authenticated',
  ownerId,
  `update public.orders set status = 'delivered' where id = $1`,
  [order.id],
);
check('a shop cannot PATCH itself a delivery', !delivered.ok, delivered.error ?? 'write succeeded');
check(
  'the order did not move',
  (await one(`select status from public.orders where id = $1`, [order.id])).status === 'placed',
);

const totalHack = await asRole(
  'authenticated',
  ownerId,
  `update public.orders set total_paise = 1 where id = $1`,
  [order.id],
);
check('a shop cannot rewrite the total', !totalHack.ok, totalHack.error ?? 'write succeeded');

const insertOrder = await asRole(
  'authenticated',
  customerId,
  `insert into public.orders (order_number, customer_id, store_id, status, payment_method, subtotal_paise, tax_paise, delivery_fee_paise, discount_paise, total_paise)
   values ('HACK-138', $1, $2, 'placed', 'cod', 1, 0, 0, 0, 1)`,
  [customerId, storeId],
);
check(
  'a customer cannot create an order row directly',
  !insertOrder.ok,
  insertOrder.error ?? 'insert succeeded',
);

const deleteOrder = await asRole(
  'authenticated',
  ownerId,
  `delete from public.orders where id = $1`,
  [order.id],
);
check('a shop cannot delete an order', !deleteOrder.ok, deleteOrder.error ?? 'delete succeeded');

// ── Tips, returns, lines, wallet: typed by a browser, never accepted ────────
const tip = await asRole(
  'authenticated',
  customerId,
  `insert into public.rider_tips (order_id, customer_id, rider_id, amount_paise, method)
   values ($1, $2, gen_random_uuid(), 200000, 'cod_addon')`,
  [order.id, customerId],
);
check('a customer cannot type a ₹2,000 tip row', !tip.ok, tip.error ?? 'insert succeeded');

const ret = await asRole(
  'authenticated',
  customerId,
  `insert into public.return_requests (order_id, customer_id, store_id, reason)
   values ($1, $2, $3, 'not_needed')`,
  [order.id, customerId, storeId],
);
check('a customer cannot type a return request row', !ret.ok, ret.error ?? 'insert succeeded');

const line = await asRole(
  'authenticated',
  ownerId,
  `update public.order_items set unit_price_paise = 1 where order_id = $1`,
  [order.id],
);
check('a shop cannot rewrite a line price', !line.ok, line.error ?? 'update succeeded');

const ledger = await asRole(
  'authenticated',
  customerId,
  `insert into public.wallet_ledger (user_id, coins, source_type, reason) values ($1, 100000, 'campaign', 'hack')`,
  [customerId],
);
check('a customer cannot mint wallet coins', !ledger.ok, ledger.error ?? 'insert succeeded');

// ── The shop's real work still works, through the one door ─────────────────
const accept = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'accepted') as r`,
  [order.id],
);
check(
  'the shop can accept an order',
  accept.ok && accept.rows[0].r.ok === true,
  accept.error ?? '',
);

const pack = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'preparing') as r`,
  [order.id],
);
check(
  'the shop can move it to preparing',
  pack.ok && pack.rows[0].r.status === 'preparing',
  pack.error ?? '',
);

const bogus = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'packing') as r`,
  [order.id],
);
check(
  'an invented status is refused by name',
  !bogus.ok && /status_not_allowed/.test(bogus.error ?? ''),
  bogus.error ?? 'packing accepted',
);

const ready = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'ready_for_pickup') as r`,
  [order.id],
);
check(
  'the shop can mark it ready',
  ready.ok && ready.rows[0].r.status === 'ready_for_pickup',
  ready.error ?? '',
);

const shopDelivers = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'delivered') as r`,
  [order.id],
);
check(
  'but the same RPC refuses "delivered"',
  !shopDelivers.ok && /status_not_allowed/.test(shopDelivers.error ?? ''),
  shopDelivers.error ?? 'delivered was allowed',
);

const stranger = await asRole(
  'authenticated',
  otherId,
  `select merchant_set_order_status($1, 'accepted') as r`,
  [makeOrderThenId()],
);
check(
  'another shop cannot touch the order',
  !stranger.ok && /not_your_order/.test(stranger.error ?? ''),
  stranger.error ?? '',
);

function makeOrderThenId() {
  return order.id; // any valid id: authorisation is checked before the transition
}

const cancelOrder = await makeOrder('preparing');
const reservedBefore = (
  await one(`select reserved_qty from public.inventory where store_product_id = $1`, [productId])
).reserved_qty;
const cancel = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'cancelled', 'Out of stock') as r`,
  [cancelOrder.id],
);
const reservedAfter = (
  await one(`select reserved_qty from public.inventory where store_product_id = $1`, [productId])
).reserved_qty;
check('cancelling works', cancel.ok && cancel.rows[0].r.status === 'cancelled', cancel.error ?? '');
check(
  'and the reserved stock comes back',
  reservedAfter === reservedBefore - 2,
  `${reservedBefore} -> ${reservedAfter}`,
);

const revive = await asRole(
  'authenticated',
  ownerId,
  `select merchant_set_order_status($1, 'accepted') as r`,
  [cancelOrder.id],
);
check(
  'a cancelled order cannot be revived',
  !revive.ok && /status_transition/.test(revive.error ?? ''),
  revive.error ?? '',
);

// ── The durable part: a future blanket grant cannot reopen it ─────────────
await db.query(`grant update on public.orders to authenticated`);
const afterRegrant = await asRole(
  'authenticated',
  ownerId,
  `update public.orders set status = 'delivered' where id = $1`,
  [order.id],
);
check(
  'a re-granted UPDATE is still refused by the trigger',
  !afterRegrant.ok && /written by the server/.test(afterRegrant.error ?? ''),
  afterRegrant.error ?? 'regrant reopened the hole',
);
await db.query(`revoke update on public.orders from authenticated`);

// ── Price claims ───────────────────────────────────────────────────────────
const aboveMrp = await asRole(
  'authenticated',
  ownerId,
  `update public.store_products set selling_price_paise = mrp_paise + 100 where id = $1`,
  [productId],
);
check(
  'a shop cannot price above its own MRP',
  !aboveMrp.ok && /price_above_mrp/.test(aboveMrp.error ?? ''),
  aboveMrp.error ?? 'update succeeded',
);

const samePrice = await asRole(
  'authenticated',
  ownerId,
  `update public.store_products set is_available = false where id = $1`,
  [productId],
);
check('but ordinary catalogue edits still work', samePrice.ok, samePrice.error ?? '');

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
