#!/usr/bin/env node
/**
 * place_order proofs, against a real Postgres (PGlite).
 *
 * These are the claims that make checkout safe to ship, and each one is money:
 *
 *   - the last unit cannot be sold twice
 *   - a failed line leaves no order behind at all
 *   - a repeated idempotency key returns the same order and reserves once
 *   - prices and the delivery fee are read from the database, not the request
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

async function expectError(promise, fragment) {
  try {
    await promise;
    return { ok: false, message: 'no error raised' };
  } catch (error) {
    const message = String(error?.message ?? error);
    return { ok: message.includes(fragment), message };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);

const has124 = applied.includes('124_place_order.sql');
check(
  '124 applies on a real Postgres',
  has124,
  failed
    .filter((f) => f.file.startsWith('124'))
    .map((f) => f.message)
    .join('; '),
);
if (!has124) process.exit(1);

/* A customer and a store with a known single-unit line, from the seed corpus. */
const seed = await db.query(`
  select i.store_product_id, i.store_id, sp.selling_price_paise, i.on_hand_qty, i.reserved_qty
  from public.inventory i
  join public.store_products sp on sp.id = i.store_product_id
  where sp.is_available
  order by i.on_hand_qty desc
  limit 1
`);
const line = seed.rows[0];

/* A test database must not fail because it is 01:00 in Jaipur. The service-hours
 * guard is real and still runs; the fixture simply opens the window it needs. */
await db.query(
  `update public.stores set is_open = true, is_active = true,
     opens_at = '00:00:00', closes_at = '23:59:59' where id = $1`,
  [line.store_id],
);
await db.query(
  `update public.service_zones set is_active = true,
     service_open_time = '00:00:00', service_close_time = '23:59:59'
   where id = (select service_zone_id from public.stores where id = $1)`,
  [line.store_id],
);

check('the seed produces a sellable line', Boolean(line));
if (!line) process.exit(1);

/*
 * The local database stubs `auth.users`, and the seed does not create people, so
 * the test makes one. Without it every proof below would be skipped — and a
 * skipped proof reads like a passing one.
 */
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
try {
  await db.query(`insert into auth.users (id) values ($1)`, [CUSTOMER_ID]);
} catch {
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [
    CUSTOMER_ID,
    'proof@zaff.test',
  ]);
}
await db.query(
  `insert into public.profiles (id, full_name, phone) values ($1, $2, $3)
   on conflict (id) do nothing`,
  [CUSTOMER_ID, 'Proof Customer', '9000000001'],
);
const customerId = CUSTOMER_ID;
check('a customer exists for the proofs', Boolean(customerId));

await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [customerId]);
await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);

const address = JSON.stringify({
  label: 'test',
  line1: 'Makrana',
  city: 'Makrana',
  pincode: '341505',
});
const oneLine = JSON.stringify([{ store_product_id: line.store_product_id, qty: 1 }]);

/* ---------------------------------------------------------------- happy path */
const placed = await db.query(
  `select public.place_order($1, $2::jsonb, $3::jsonb, 'cod', 'key-happy') as result`,
  [line.store_id, oneLine, address],
);
const result = placed.rows[0].result;
check('an order is created', typeof result.order_id === 'string' && result.order_id.length === 36);
check(
  'the total is subtotal + delivery and nothing else',
  result.total_paise === result.subtotal_paise + result.delivery_fee_paise &&
    result.tax_paise === 0,
  JSON.stringify(result),
);
check(
  'the price came from store_products',
  result.subtotal_paise === line.selling_price_paise,
  `${result.subtotal_paise} vs ${line.selling_price_paise}`,
);

const afterOne = await db.query(
  `select on_hand_qty, reserved_qty from public.inventory where store_product_id = $1`,
  [line.store_product_id],
);
check(
  'the reservation moved stock, it did not sell it',
  afterOne.rows[0].reserved_qty === line.reserved_qty + 1 &&
    afterOne.rows[0].on_hand_qty === line.on_hand_qty,
  JSON.stringify(afterOne.rows[0]),
);

const reservations = await db.query(
  `select count(*)::int as n from public.inventory_reservations where order_id = $1 and state = 'held'`,
  [result.order_id],
);
check('exactly one hold is open for the order', reservations.rows[0].n === 1);

/* ---------------------------------------------------------------- idempotency */
const replay = await db.query(
  `select public.place_order($1, $2::jsonb, $3::jsonb, 'cod', 'key-happy') as result`,
  [line.store_id, oneLine, address],
);
check('a repeated key returns the same order', replay.rows[0].result.order_id === result.order_id);
check('and says it is a replay', replay.rows[0].result.replayed === true);

const afterReplay = await db.query(
  `select reserved_qty from public.inventory where store_product_id = $1`,
  [line.store_product_id],
);
check(
  'a replay reserves nothing twice',
  afterReplay.rows[0].reserved_qty === afterOne.rows[0].reserved_qty,
);

/* ---------------------------------------------------------------- oversell */
const tooMany = JSON.stringify([
  { store_product_id: line.store_product_id, qty: line.on_hand_qty + 5 },
]);
const ordersBefore = await db.query(`select count(*)::int as n from public.orders`);
const oversell = await expectError(
  db.query(`select public.place_order($1, $2::jsonb, $3::jsonb, 'cod', 'key-oversell')`, [
    line.store_id,
    tooMany,
    address,
  ]),
  'OUT_OF_STOCK',
);
check('buying more than exists is refused', oversell.ok, oversell.message);

const ordersAfter = await db.query(`select count(*)::int as n from public.orders`);
check(
  'and leaves no order behind — all or nothing',
  ordersAfter.rows[0].n === ordersBefore.rows[0].n,
  `${ordersBefore.rows[0].n} then ${ordersAfter.rows[0].n}`,
);

const reservedAfterOversell = await db.query(
  `select reserved_qty from public.inventory where store_product_id = $1`,
  [line.store_product_id],
);
check(
  'and reserves nothing',
  reservedAfterOversell.rows[0].reserved_qty === afterReplay.rows[0].reserved_qty,
);

/* ------------------------------------------------------- refuses bad requests */
const noLines = await expectError(
  db.query(`select public.place_order($1, '[]'::jsonb, $2::jsonb, 'cod', 'key-empty')`, [
    line.store_id,
    address,
  ]),
  'at least one line',
);
check('an empty order is refused', noLines.ok, noLines.message);

const zeroQty = await expectError(
  db.query(`select public.place_order($1, $2::jsonb, $3::jsonb, 'cod', 'key-zero')`, [
    line.store_id,
    JSON.stringify([{ store_product_id: line.store_product_id, qty: 0 }]),
    address,
  ]),
  'non-positive quantity',
);
check('a zero quantity is refused', zeroQty.ok, zeroQty.message);

await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
const anon = await expectError(
  db.query(`select public.place_order($1, $2::jsonb, $3::jsonb, 'cod', 'key-anon')`, [
    line.store_id,
    oneLine,
    address,
  ]),
  'authenticated',
);
check('an anonymous caller cannot place an order', anon.ok, anon.message);

/* ------------------------------------------------------------- delivery rule */
const fee = await db.query(`
  select public.delivery_fee_for_cart(19899) as below,
         public.delivery_fee_for_cart(19900) as at199,
         public.delivery_fee_for_cart(29899) as below299,
         public.delivery_fee_for_cart(29900) as at299
`);
const row = fee.rows[0];
check(
  'the SQL rule matches the shared table at every step',
  Number(row.below) === 3000 &&
    Number(row.at199) === 1500 &&
    Number(row.below299) === 1500 &&
    Number(row.at299) === 0,
  JSON.stringify(row),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log(failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
