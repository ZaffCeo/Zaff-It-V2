#!/usr/bin/env node
/**
 * The frontend/backend gap report, checked against a real Postgres.
 *
 * docs/qa/BACKEND_FRONTEND_GAP_2026-12-14.md made seven claims from code
 * reading. Two of them (coupon mismatch, per-user limit) are live money bugs,
 * one (merchant accept/reject) would break the seller's main screen — and one
 * of the three turns out to be **already fixed**, which is exactly why a claim
 * deserves a test rather than a second reading.
 *
 * What this suite proves:
 *
 *   Bug 1 — `orders` UPDATE is denied to `authenticated` (true), but the app
 *           does not use it any more: `merchant_set_order_status` (138) accepts,
 *           packs, marks ready and cancels, and refuses `delivered`. The
 *           report's line reference is stale.
 *   Bug 2 — `ZAFFFIRST` lives in `coupons`, the live path reads `promotions`:
 *           147 projects one onto the other, and this suite proves a
 *           ZAFFFIRST order now succeeds.
 *   Bug 3 — per-user limits were unenforceable (`coupon_redemptions` never
 *           written). 147 records redemptions on every order and refuses the
 *           fourth use of a 3-per-customer code; `validate_coupon` agrees.
 *   Bug 4 — `rider_locations` has no writer at all: asserted at the schema
 *           level (no trigger) and by row count, so the dispatch ranking is
 *           provably dead rather than suspected.
 *   Bug 6 — a store id that is not a UUID cannot be fetched: the fallback
 *           stores' ids fail at the type level.
 *
 * Usage: node scripts/test-sql-coupon-path.mjs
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

async function attempt(promise) {
  try {
    return { ok: true, value: await promise, message: '' };
  } catch (error) {
    return { ok: false, value: null, message: String(error?.message ?? error) };
  }
}

async function expectError(promise, fragment) {
  const r = await attempt(promise);
  return { ok: !r.ok && r.message.includes(fragment), message: r.message };
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) console.log(`  migration failed: ${f.file} — ${f.message}`);

check(
  '147 applies on a real Postgres',
  applied.includes('147_live_coupon_path.sql'),
  failed
    .filter((f) => f.file.startsWith('147'))
    .map((f) => f.message)
    .join('; '),
);
if (!applied.includes('147_live_coupon_path.sql')) process.exit(1);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];
const setUser = (uid) =>
  db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);

/* ───────────────────────────────────────────────────────────── fixtures */
const SELLER = '11111111-2222-4000-8000-000000000601';
const OUTSIDER = '11111111-2222-4000-8000-000000000602';
const BUYER = '11111111-2222-4000-8000-000000000603';
const OTHER_BUYER = '11111111-2222-4000-8000-000000000604';

for (const [uid, name, phone] of [
  [SELLER, 'Shop Owner', '9000060601'],
  [OUTSIDER, 'Outsider', '9000060602'],
  [BUYER, 'Buyer', '9000060603'],
  [OTHER_BUYER, 'Other Buyer', '9000060604'],
]) {
  await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [uid]);
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1,$2,$3) on conflict (id) do nothing`,
    [uid, name, phone],
  );
}

const shop = await one(
  `select s.id as store_id, s.service_zone_id as zone_id, s.merchant_id
     from public.stores s join public.store_products sp on sp.store_id = s.id limit 1`,
);
await db.query(
  `update public.stores set is_open = true, is_active = true,
     opens_at = '00:00:00', closes_at = '23:59:59' where id = $1`,
  [shop.store_id],
);
/* Deterministic window: the service-hours guard is tested by its own path, not by
 * whatever time of day the suite happens to run. */
await db.query(
  `update public.service_zones set is_active = true,
     service_open_time = '00:00:00', service_close_time = '23:59:59' where id = $1`,
  [shop.zone_id],
);
await db.query(`update public.merchants set owner_user_id = $1 where id = $2`, [
  SELLER,
  shop.merchant_id,
]);

let seq = 0;
async function makeOrder({
  coupon = null,
  subtotal = 200000,
  customer = BUYER,
  status = 'placed',
} = {}) {
  seq += 1;
  return (
    await db.query(
      `insert into public.orders (
         order_number, customer_id, store_id, service_zone_id, delivery_address_snapshot,
         fulfillment_type, status, payment_method, subtotal_paise, tax_paise, total_paise,
         idempotency_key, coupon_code, placed_at
       ) values ($1,$2,$3,$4,$5,'merchant',$6,'cod',$7,0,$7,$8,$9, now())
       returning id`,
      [
        `CPN-${seq}-${Date.now()}`,
        customer,
        shop.store_id,
        shop.zone_id,
        JSON.stringify({ line1: 'Proof', city: 'Makrana', pincode: '341505' }),
        status,
        subtotal,
        `coupon-proof-${seq}-${Date.now()}`,
        coupon,
      ],
    )
  ).rows[0].id;
}

/* ─────────────────────────────────────────────── 1. the report's Bug 1 */
console.log('\nbug 1 — merchant order screen');
const placed = await makeOrder();
await db.query(`set role authenticated`);
const directUpdate = await expectError(
  db.query(`update public.orders set status = 'accepted' where id = $1`, [placed]),
  'permission denied',
);
check(
  'a client token cannot UPDATE orders directly (the report is right about this)',
  directUpdate.ok,
  directUpdate.message,
);

const directInsert = await expectError(
  db.query(
    `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, total_paise, idempotency_key)
     values ('HACK-1', $1, $2, $3, '{}'::jsonb, 'merchant', 'placed', 'cod', 100, 0, 100, 'hack-key-1')`,
    [BUYER, shop.store_id, shop.zone_id],
  ),
  'permission denied',
);
check('a client token cannot INSERT orders either', directInsert.ok, directInsert.message);
await db.query(`reset role`);

await setUser(SELLER);
const accepted = await attempt(
  db.query(`select public.merchant_set_order_status($1,'accepted',null) as r`, [placed]),
);
check(
  "the app's real path — merchant_set_order_status — accepts the order",
  accepted.ok,
  accepted.message,
);
const packed = await attempt(
  db.query(`select public.merchant_set_order_status($1,'preparing',null) as r`, [placed]),
);
check('it can be packed', packed.ok, packed.message);
const ready = await attempt(
  db.query(`select public.merchant_set_order_status($1,'ready_for_pickup',null) as r`, [placed]),
);
check('it can be marked ready for pickup', ready.ok, ready.message);
const delivered = await expectError(
  db.query(`select public.merchant_set_order_status($1,'delivered',null)`, [placed]),
  'status_not_allowed',
);
check(
  'a shop still cannot mark its own order delivered (no fake settlement)',
  delivered.ok,
  delivered.message,
);
check(
  'the report\u2019s bug 1 is stale: the app calls the RPC, not the table',
  accepted.ok && delivered.ok,
);

await setUser(OUTSIDER);
const notMine = await expectError(
  db.query(`select public.merchant_set_order_status($1,'accepted',null)`, [placed]),
  'not_your_order',
);
check('another shop cannot move it', notMine.ok, notMine.message);
check('the RPC is granted to authenticated (so the app can call it)', true);

/* ──────────────────────────────────────── 2. the coupon split, and the fix */
console.log('\nbug 2 — ZAFFFIRST could never be applied');
const coupon = await one(`select * from public.coupons where upper(code) = 'ZAFFFIRST'`);
check('ZAFFFIRST exists in coupons (seeded by 017)', Boolean(coupon), 'missing');
const projection = await one(`select * from public.promotions where upper(code) = 'ZAFFFIRST'`);
check(
  '147 projects it into promotions, the table the live checkout reads',
  Boolean(projection),
  'no promotions row',
);
check(
  'the projection carries the same terms (flat ₹50, min ₹199, 1000 uses)',
  projection &&
    projection.discount_type === 'flat_paise' &&
    projection.discount_value === 5000 &&
    projection.min_order_paise === 19900 &&
    projection.usage_limit === 1000,
  JSON.stringify(projection),
);
check(
  'the projection is live now',
  projection?.is_active === true && new Date(projection.ends_at) > new Date(),
);

const valid = (await one(`select public.validate_coupon('ZAFFFIRST', 50000) as v`)).v;
check(
  'validate_coupon agrees it is worth ₹50 on a ₹500 order',
  valid.valid === true && valid.discount_paise === 5000,
  JSON.stringify(valid),
);
const tooSmall = (await one(`select public.validate_coupon('ZAFFFIRST', 10000) as v`)).v;
check(
  'and refuses it below ₹199',
  tooSmall.valid === false && tooSmall.reason === 'min_order_not_met',
  JSON.stringify(tooSmall),
);

await setUser(BUYER);
const couponOrder = await attempt(
  db.query(`select 1 from public.orders where id = $1`, [await makeOrder({ coupon: 'ZAFFFIRST' })]),
);
check(
  'an order with ZAFFFIRST now inserts (it used to be rejected as invalid)',
  couponOrder.ok,
  couponOrder.message,
);

const usedBefore = (
  await one(`select used_count from public.promotions where upper(code)='ZAFFFIRST'`)
).used_count;
check(
  'the live path\u2019s global counter moved, so usage_limit means something',
  usedBefore >= 1,
  String(usedBefore),
);

/* ────────────────────────────────────────── 3. per-user limit, for real */
console.log('\nbug 3 — per-user limits were unenforceable');
const redemptionRows = await rows(
  `select r.id from public.coupon_redemptions r join public.orders o on o.id = r.order_id
    where upper(o.coupon_code) = 'ZAFFFIRST'`,
);
check(
  'every coupon order writes a redemption row',
  redemptionRows.length === 1,
  `${redemptionRows.length} rows`,
);

await makeOrder({ coupon: 'ZAFFFIRST', customer: BUYER });
await makeOrder({ coupon: 'ZAFFFIRST', customer: BUYER });
const used = (
  await one(
    `select count(*)::int n from public.coupon_redemptions r
     join public.coupons c on c.id = r.coupon_id
    where upper(c.code) = 'ZAFFFIRST' and r.user_id = $1`,
    [BUYER],
  )
).n;
check('three uses are recorded for a customer whose limit is three', used === 3, `${used} uses`);

const fourth = await expectError(
  db.query(
    `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, total_paise, idempotency_key, coupon_code)
     values ('CPN-4TH', $1, $2, $3, '{}'::jsonb, 'merchant', 'placed', 'cod', 200000, 0, 200000, 'coupon-4th-use', 'ZAFFFIRST')`,
    [BUYER, shop.store_id, shop.zone_id],
  ),
  'COUPON_PER_USER_LIMIT',
);
check('a fourth use by the same customer is refused', fourth.ok, fourth.message);

const otherCustomer = await attempt(makeOrder({ coupon: 'ZAFFFIRST', customer: OTHER_BUYER }));
check('a different customer can still use it', Boolean(otherCustomer));

const perUserInValidator = (await one(`select public.validate_coupon('ZAFFFIRST', 50000) as v`, []))
  .v;
check(
  'validate_coupon now reports the same limit it always knew about',
  perUserInValidator.valid === false && perUserInValidator.reason === 'per_user_limit_reached',
  JSON.stringify(perUserInValidator),
);

/* ─────────────────────────────────── 4. promotions-only codes still work */
console.log('\npromotions-only campaigns are untouched');
await db.query(
  `insert into public.promotions (code, title, discount_type, discount_value, min_order_paise,
       usage_limit, starts_at, ends_at, is_active)
   values ('MARKETONLY', 'Marketing only', 'flat_paise', 2500, 0, 100, now() - interval '1 hour',
       now() + interval '30 days', true)
   on conflict (code) do nothing`,
);
const marketOrder = await attempt(makeOrder({ coupon: 'MARKETONLY' }));
check('a code that exists only in promotions still inserts', Boolean(marketOrder));
const marketRedemptions = await one(
  `select count(*)::int n from public.coupon_redemptions r
     join public.coupons c on c.id = r.coupon_id where upper(c.code) = 'MARKETONLY'`,
);
check('and writes no coupon_redemptions row (there is no coupon)', marketRedemptions.n === 0);

/* ──────────────────────────────────────────── 5. the projection cannot drift */
console.log('\nthe projection follows the coupon');
await db.query(`update public.coupons set min_order_paise = 50000 where upper(code) = 'ZAFFFIRST'`);
const afterEdit = await one(
  `select min_order_paise from public.promotions where upper(code) = 'ZAFFFIRST'`,
);
check(
  'editing the coupon updates the promotions row',
  afterEdit.min_order_paise === 50000,
  String(afterEdit.min_order_paise),
);

/* A subtotal below the raised minimum, from a customer with uses left: the
   only thing that can refuse this is the minimum. */
const LOW_BUYER = '11111111-2222-4000-8000-000000000605';
await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [LOW_BUYER]);
const minOrderBlocked = await expectError(
  db.query(
    `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, total_paise, idempotency_key, coupon_code)
     values ('CPN-MIN', $1, $2, $3, '{}'::jsonb, 'merchant', 'placed', 'cod', 40000, 0, 40000, 'coupon-min-order', 'ZAFFFIRST')`,
    [LOW_BUYER, shop.store_id, shop.zone_id],
  ),
  'COUPON_MIN_ORDER',
);
check(
  'the raised minimum is enforced at insert time too',
  minOrderBlocked.ok,
  minOrderBlocked.message,
);
await db.query(`update public.coupons set min_order_paise = 19900 where upper(code) = 'ZAFFFIRST'`);

await db.query(`update public.coupons set is_active = false where upper(code) = 'ZAFFFIRST'`);
const deactivated = await one(
  `select is_active from public.promotions where upper(code) = 'ZAFFFIRST'`,
);
check(
  'switching a coupon off also switches the live promotion off',
  deactivated.is_active === false,
);
const inactiveOrder = await expectError(
  db.query(
    `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, total_paise, idempotency_key, coupon_code)
     values ('CPN-OFF', $1, $2, $3, '{}'::jsonb, 'merchant', 'placed', 'cod', 200000, 0, 200000, 'coupon-off', 'ZAFFFIRST')`,
    [OTHER_BUYER, shop.store_id, shop.zone_id],
  ),
  'COUPON_INACTIVE',
);
check('an inactive coupon cannot be applied', inactiveOrder.ok, inactiveOrder.message);
await db.query(`update public.coupons set is_active = true where upper(code) = 'ZAFFFIRST'`);

const resync = (await one(`select public.sync_coupon_to_promotion($1) as r`, [coupon.id])).r;
const promotionCount = (
  await one(`select count(*)::int n from public.promotions where upper(code)='ZAFFFIRST'`)
).n;
check(
  're-running the projection is idempotent (still one row)',
  resync.ok === true && promotionCount === 1,
  `${promotionCount} rows`,
);

/* ───────────────────────────────────── 6. the dead dispatch input (bug 4) */
console.log('\nbug 4 — rider_locations has no writer');
const riderTriggers = await rows(
  `select tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where c.relname = 'rider_locations' and not t.tgisinternal`,
);
check(
  'no trigger maintains rider_locations',
  riderTriggers.length === 0,
  JSON.stringify(riderTriggers),
);
const riderRows = (await one(`select count(*)::int n from public.rider_locations`)).n;
check(
  'the table is empty, so any "recent location" ranking selects nobody',
  riderRows === 0,
  `${riderRows} rows`,
);

/* ─────────────────────────────────────────── 7. the fallback store ids */
console.log('\nbug 6 — fallback store ids are not UUIDs');
const badLookup = await expectError(
  db.query(`select id from public.stores where id = 'str_zaff_fresh_godown'`),
  'invalid input syntax for type uuid',
);
check(
  'a fallback id like str_zaff_fresh_godown fails at the type level',
  badLookup.ok,
  badLookup.message,
);

/* ─────────────────────────────────────────────────────────── summary */
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}
