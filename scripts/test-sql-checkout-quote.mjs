#!/usr/bin/env node
/**
 * The checkout quote proofs, against a real Postgres (PGlite).
 *
 * The engine's promise is narrow and testable: a customer is charged exactly the
 * amount they were shown, or nothing at all, and there is no request shape that
 * can change that. Every assertion below is a way that promise could break.
 *
 *   - a client cannot submit a price (there is nowhere to put one)
 *   - the quote and the order do the same arithmetic
 *   - a price that moved after the quote is refused, with the new number
 *   - an expired / spent / foreign / re-purposed quote is refused
 *   - a refusal leaves nothing behind: no order, no hold, no promo count, no coins
 *   - a retry returns the same order and reserves once
 *   - the sold price and SKU survive a later edit to the catalogue
 *   - payment state follows the ledger, never the fulfilment status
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

if (failed.length > 0) {
  for (const f of failed) console.log(`  migration failed: ${f.file} — ${f.message}`);
}

const has139 = applied.includes('139_server_checkout_quote.sql');
check(
  '139 applies on a real Postgres',
  has139,
  failed
    .filter((f) => f.file.startsWith('139'))
    .map((f) => f.message)
    .join('; '),
);
if (!has139) process.exit(1);

/* --------------------------------------------------------------- fixtures */
const CUSTOMER_A = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_B = '22222222-2222-4222-8222-222222222222';

for (const [id, phone] of [
  [CUSTOMER_A, '9000000001'],
  [CUSTOMER_B, '9000000002'],
]) {
  try {
    await db.query(`insert into auth.users (id) values ($1)`, [id]);
  } catch {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@zaff.test`]);
  }
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1, $2, $3) on conflict (id) do nothing`,
    [id, `Proof ${phone}`, phone],
  );
}

/* A store that is open, in an active zone, with two sellable lines. */
const pick = await db.query(`
  select s.id as store_id, s.service_zone_id as zone_id, s.lat, s.lng,
         (array_agg(sp.id order by sp.id))[1:2] as sp_ids
  from public.stores s
  join public.store_products sp on sp.store_id = s.id
  join public.inventory inv on inv.store_product_id = sp.id
  where sp.is_available
  group by s.id, s.service_zone_id, s.lat, s.lng
  having count(*) >= 2
  limit 1
`);
const shop = pick.rows[0];
check('the seed offers a store with two sellable lines', Boolean(shop));
if (!shop) process.exit(1);

const [SP_A, SP_B] = shop.sp_ids;

await db.query(
  `update public.stores set is_open = true, is_active = true, min_order_paise = 0 where id = $1`,
  [shop.store_id],
);
await db.query(
  `update public.service_zones
      set is_active = true,
          launch_free_delivery = false,
          base_delivery_fee_paise = 2000,
          free_delivery_threshold_paise = 19900,
          service_open_time = '00:00:00',
          service_close_time = '23:59:59'
    where id = $1`,
  [shop.zone_id],
);
/*
 * `guard_store_product_price_band` (080) refuses a >10× move by a non-admin, and
 * the test session is not an admin. Walking to the target in ≤10× steps is how a
 * merchant would legitimately re-price anyway — and it keeps the guard switched
 * on, which is the point of testing against the real schema.
 */
const setPrice = async (spId, targetPaise) => {
  for (let i = 0; i < 12; i += 1) {
    const cur = (
      await db.query(`select selling_price_paise from public.store_products where id = $1`, [spId])
    ).rows[0].selling_price_paise;
    if (cur === targetPaise) return;
    const next =
      targetPaise > cur
        ? Math.min(targetPaise, cur * 10)
        : Math.max(targetPaise, Math.ceil(cur / 10));
    await db.query(
      `update public.store_products set mrp_paise = greatest(mrp_paise, $2) where id = $1`,
      [spId, next],
    );
    await db.query(`update public.store_products set selling_price_paise = $2 where id = $1`, [
      spId,
      next,
    ]);
  }
};

for (const spId of shop.sp_ids) {
  await setPrice(spId, 10000);
}

await db.query(
  `update public.store_products
      set mrp_paise = 12000, max_qty_per_order = 10, is_available = true
    where id = any($1::uuid[])`,
  [shop.sp_ids],
);
await db.query(
  `update public.products set gst_bps = 500, is_active = true where id in (
     select product_id from public.store_products where id = any($1::uuid[]))`,
  [shop.sp_ids],
);
await db.query(
  `update public.inventory set on_hand_qty = 10 where store_product_id = any($1::uuid[])`,
  [shop.sp_ids],
);
await db.query(`delete from public.pro_memberships where user_id = any($1::uuid[])`, [
  [CUSTOMER_A, CUSTOMER_B],
]);

const productOf = async (spId) => {
  const r = await db.query(`select product_id from public.store_products where id = $1`, [spId]);
  return r.rows[0].product_id;
};
const PRODUCT_A = await productOf(SP_A);
const PRODUCT_B = await productOf(SP_B);

const addressFor = async (userId, label) => {
  const r = await db.query(
    `insert into public.addresses (user_id, label, recipient_name, phone, line1, city, pincode, lat, lng)
     values ($1, $2, 'Proof', '9000000000', 'Line 1', 'Makrana', '341505', $3, $4)
     returning id`,
    [userId, label, shop.lat, shop.lng],
  );
  return r.rows[0].id;
};
const ADDR_A = await addressFor(CUSTOMER_A, 'Home');
const ADDR_B = await addressFor(CUSTOMER_B, 'Home');

const asUser = async (userId) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);
};

const items = (a, b = 0) => {
  const out = [{ product_id: PRODUCT_A, quantity: a }];
  if (b > 0) out.push({ product_id: PRODUCT_B, quantity: b });
  return JSON.stringify(out);
};

const countOrders = async () =>
  (await db.query(`select count(*)::int as n from public.orders`)).rows[0].n;
const reservedOf = async (spId) =>
  (await db.query(`select reserved_qty from public.inventory where store_product_id = $1`, [spId]))
    .rows[0].reserved_qty;

const quote = async (userId, addressId, payload, opts = {}) => {
  await asUser(userId);
  const r = await db.query(
    `select public.create_checkout_quote($1, $2, $3, $4, $5, $6::jsonb) as q`,
    [
      shop.store_id,
      addressId,
      opts.paymentMethod ?? 'cod',
      opts.coupon ?? null,
      opts.useWallet ?? false,
      payload,
    ],
  );
  return r.rows[0].q;
};

/* -------------------------------------------------------------- the quote */
const q1 = await quote(CUSTOMER_A, ADDR_A, items(1));
check(
  'a quote is issued with a server id',
  typeof q1.quote_id === 'string' && q1.quote_id.length === 36,
);
check(
  'the quoted total is subtotal + delivery + handling',
  q1.total_paise ===
    q1.subtotal_paise + q1.delivery_fee_paise + q1.handling_fee_paise - q1.discount_paise,
  JSON.stringify(q1),
);
check(
  'the quoted price came from store_products, not the request',
  q1.subtotal_paise === 10000,
  String(q1.subtotal_paise),
);
check('the quote expires', q1.expires_in_seconds === 900, String(q1.expires_in_seconds));
check('the quote carries a per-line breakdown', Array.isArray(q1.lines) && q1.lines.length === 1);

/* A tampered request has nowhere to put the tampered number. */
const tampered = JSON.stringify([
  {
    product_id: PRODUCT_A,
    quantity: 1,
    price_paise: 1,
    unit_price_paise: 1,
    total_paise: 1,
    discount_paise: 9999,
  },
]);
const qTamper = await quote(CUSTOMER_A, ADDR_A, tampered);
check(
  'client-supplied prices are ignored — the server total is unchanged',
  qTamper.total_paise === q1.total_paise && qTamper.subtotal_paise === 10000,
  JSON.stringify({ total: qTamper.total_paise, subtotal: qTamper.subtotal_paise }),
);

/* A coupon quoted is a coupon charged: intent is bound to the quote. */
await db.query(
  `insert into public.promotions (code, title, discount_type, discount_value, min_order_paise, store_id, starts_at, ends_at, is_active)
   values ('PROOF10', 'proof', 'flat_paise', 1000, 0, $1, now() - interval '1 day', now() + interval '1 day', true)
   on conflict (code) do update set used_count = 0, is_active = true`,
  [shop.store_id],
);
const qCoupon = await quote(CUSTOMER_A, ADDR_A, items(1), { coupon: 'proof10' });
check(
  'a coupon is priced by the server',
  qCoupon.discount_paise === 1000,
  String(qCoupon.discount_paise),
);
check(
  'and normalised onto the quote',
  qCoupon.coupon_code === 'PROOF10',
  String(qCoupon.coupon_code),
);

/* ------------------------------------------------------------- the order */
const KEY_1 = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
await asUser(CUSTOMER_A);
const placed = await db.query(
  `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null) as r`,
  [
    (
      await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
        CUSTOMER_A,
      ])
    ).rows[0].id,
    ADDR_A,
    KEY_1,
    items(1),
    q1.quote_id,
  ],
);
const order = placed.rows[0].r;
check('an order is created against a matching quote', typeof order.order_id === 'string');
check(
  'and charged exactly the quoted total',
  order.total_paise === q1.total_paise,
  JSON.stringify(order),
);
check(
  'it starts unpaid, and the payment state is its own column',
  order.payment_state === 'unpaid',
);

const spent = await db.query(
  `select consumed_at, order_id from public.checkout_quotes where id = $1`,
  [q1.quote_id],
);
check(
  'the quote is spent, once',
  spent.rows[0].consumed_at !== null && spent.rows[0].order_id === order.order_id,
);

const snapshot = await db.query(
  `select unit_price_paise, mrp_paise, gst_bps, tax_paise, line_total_paise, qty, sku_snapshot, product_name_snapshot
     from public.order_items where order_id = $1`,
  [order.order_id],
);
check('the order carries an immutable line snapshot', snapshot.rows.length === 1);
check('with the price actually sold', snapshot.rows[0].unit_price_paise === 10000);
check(
  'and the SKU as it was sold',
  typeof snapshot.rows[0].sku_snapshot === 'string' && snapshot.rows[0].sku_snapshot.length > 0,
);
check(
  'and GST-inclusive tax, not a guess',
  snapshot.rows[0].tax_paise ===
    Math.round((10000 * snapshot.rows[0].gst_bps) / (10000 + snapshot.rows[0].gst_bps)),
);

/* ---------------------------------------------------------- one hold, once */
check('the unit is held, not sold', (await reservedOf(SP_A)) === 1);
const holds = await db.query(
  `select count(*)::int as n from public.inventory_reservations where order_id = $1 and state = 'held'`,
  [order.order_id],
);
check('exactly one open hold exists for the order', holds.rows[0].n === 1);

const cartId = (
  await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
    CUSTOMER_A,
  ])
).rows[0]?.id;
if (cartId) {
  const replay = await db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, null, null) as r`,
    [cartId, ADDR_A, KEY_1, items(1)],
  );
  check('a retried checkout returns the same order', replay.rows[0].r.order_id === order.order_id);
  check('and says it is a replay', replay.rows[0].r.idempotent_replay === true);
  check('and reserves nothing twice', (await reservedOf(SP_A)) === 1);
} else {
  /* The cart is converted by the order; a second attempt must reuse the key on a
     fresh cart, which is exactly what the app does after a rotation. */
  await db.query(
    `insert into public.carts (user_id, store_id, status) values ($1, $2, 'active')
     on conflict (user_id, store_id) do update set status = 'active'`,
    [CUSTOMER_A, shop.store_id],
  );
  const freshCart = (
    await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
      CUSTOMER_A,
    ])
  ).rows[0].id;
  const replay = await db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, null, null) as r`,
    [freshCart, ADDR_A, KEY_1, items(1)],
  );
  check('a retried checkout returns the same order', replay.rows[0].r.order_id === order.order_id);
  check('and says it is a replay', replay.rows[0].r.idempotent_replay === true);
  check('and reserves nothing twice', (await reservedOf(SP_A)) === 1);
}

/* ------------------------------------------------------- the price moved */
const qMove = await quote(CUSTOMER_A, ADDR_A, items(1), { coupon: 'PROOF10' });
await db.query(`update public.store_products set selling_price_paise = 11000 where id = $1`, [
  SP_A,
]);

const ordersBefore = await countOrders();
const promoBefore = (
  await db.query(`select used_count from public.promotions where code = 'PROOF10'`)
).rows[0].used_count;
const reservedBefore = await reservedOf(SP_A);

const keyMove = '22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
await asUser(CUSTOMER_A);
const cartMove = await db.query(
  `insert into public.carts (user_id, store_id, status) values ($1, $2, 'active')
   on conflict (user_id, store_id) do update set status = 'active' returning id`,
  [CUSTOMER_A, shop.store_id],
);
const moved = await expectError(
  db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, 'PROOF10', false, $4::jsonb, $5, null)`,
    [cartMove.rows[0].id, ADDR_A, keyMove, items(1), qMove.quote_id],
  ),
  'PRICE_CHANGED',
);
check('a price that moved after the quote is refused', moved.ok, moved.message);

if (moved.ok) {
  const payload = JSON.parse(
    moved.message.slice(moved.message.indexOf('PRICE_CHANGED:') + 'PRICE_CHANGED:'.length),
  );
  check(
    'the refusal carries both numbers, so the app can ask',
    payload.quoted_total_paise !== payload.new_total_paise &&
      payload.new_total_paise === qMove.total_paise + 1000,
    JSON.stringify(payload),
  );
  check('and the new breakdown', payload.breakdown?.total_paise === payload.new_total_paise);
}

check('no order was created by the refusal', (await countOrders()) === ordersBefore);
check('no stock stayed held', (await reservedOf(SP_A)) === reservedBefore);
check(
  'the promo counter did not move',
  (await db.query(`select used_count from public.promotions where code = 'PROOF10'`)).rows[0]
    .used_count === promoBefore,
);
check(
  'the quote is still open — the customer can confirm',
  (await db.query(`select consumed_at from public.checkout_quotes where id = $1`, [qMove.quote_id]))
    .rows[0].consumed_at === null,
);

/* Confirming means a fresh quote at the new price, which then charges. */
const qMoved = await quote(CUSTOMER_A, ADDR_A, items(1));
check(
  're-quoting picks up the new price',
  qMoved.subtotal_paise === 11000,
  String(qMoved.subtotal_paise),
);
const cartMoved = (
  await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
    CUSTOMER_A,
  ])
).rows[0].id;
await asUser(CUSTOMER_A);
const confirmed = await db.query(
  `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null) as r`,
  [cartMoved, ADDR_A, '33333333-aaaa-4aaa-8aaa-aaaaaaaaaaaa', items(1), qMoved.quote_id],
);
check(
  'the confirmed price is what is charged',
  confirmed.rows[0].r.total_paise === qMoved.total_paise,
);

/* ------------------------------------------------------ quote is not a token */
const qReuse = await quote(CUSTOMER_A, ADDR_A, items(1));
await db.query(
  `insert into public.carts (user_id, store_id, status) values ($1, $2, 'active')
   on conflict (user_id, store_id) do update set status = 'active'`,
  [CUSTOMER_A, shop.store_id],
);
const cartReuse = (
  await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
    CUSTOMER_A,
  ])
).rows[0].id;

// foreign quote
await asUser(CUSTOMER_B);
const cartB = (
  await db.query(
    `insert into public.carts (user_id, store_id, status) values ($1, $2, 'active')
     on conflict (user_id, store_id) do update set status = 'active' returning id`,
    [CUSTOMER_B, shop.store_id],
  )
).rows[0].id;
const foreign = await expectError(
  db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null)`,
    [cartB, ADDR_B, '44444444-aaaa-4aaa-8aaa-aaaaaaaaaaaa', items(1), qReuse.quote_id],
  ),
  'Checkout quote not found',
);
check("another customer's quote cannot be spent", foreign.ok, foreign.message);

// expired
await db.query(
  `update public.checkout_quotes set expires_at = now() - interval '1 second' where id = $1`,
  [qReuse.quote_id],
);
await asUser(CUSTOMER_A);
const expired = await expectError(
  db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null)`,
    [cartReuse, ADDR_A, '55555555-aaaa-4aaa-8aaa-aaaaaaaaaaaa', items(1), qReuse.quote_id],
  ),
  'Checkout quote expired',
);
check('an expired quote cannot be spent', expired.ok, expired.message);

// intent mismatch: quoted with a coupon, ordered without
const qIntent = await quote(CUSTOMER_A, ADDR_A, items(1), { coupon: 'PROOF10' });
const mismatch = await expectError(
  db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null)`,
    [cartReuse, ADDR_A, '66666666-aaaa-4aaa-8aaa-aaaaaaaaaaaa', items(1), qIntent.quote_id],
  ),
  'does not match this order',
);
check('a quote is bound to the intent it was priced for', mismatch.ok, mismatch.message);

// replay of a spent quote
const spentReuse = await expectError(
  db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null)`,
    [cartReuse, ADDR_A, '77777777-aaaa-4aaa-8aaa-aaaaaaaaaaaa', items(1), q1.quote_id],
  ),
  'Checkout quote',
);
check('a spent quote cannot fund a second order', spentReuse.ok, spentReuse.message);

/* ------------------------------------------------------------- stock rules */
await asUser(CUSTOMER_A);
/* max_qty_per_order is the first gate; stock is the second. Raise the cap so the
 * proof is about inventory, not about the per-order limit. */
await db.query(`update public.store_products set max_qty_per_order = 50 where id = $1`, [SP_A]);
const qTooMany = await expectError(quote(CUSTOMER_A, ADDR_A, items(50)), 'Insufficient stock');
check('quoting more than exists is refused', qTooMany.ok, qTooMany.message);

await db.query(`update public.inventory set on_hand_qty = 1 where store_product_id = $1`, [SP_B]);
await db.query(`update public.store_products set max_qty_per_order = 50 where id = $1`, [SP_B]);
await db.query(`update public.store_products set max_qty_per_order = 50 where id = $1`, [SP_B]);
const qScarce = await quote(CUSTOMER_A, ADDR_A, items(1, 1));
const scarceCart = (
  await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
    CUSTOMER_A,
  ])
).rows[0].id;
const ordersBeforeScarce = await countOrders();
const oversellKey = '88888888-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

/* The order's own transaction is what has to refuse — the quote may be stale by
 * design, and the reservation pass runs after pricing. */
await db.query(`update public.inventory set on_hand_qty = 0 where store_product_id = $1`, [SP_B]);
const oversell = await expectError(
  db.query(
    `select public.create_checkout_order($1, $2, 'cod', $3, null, false, $4::jsonb, $5, null)`,
    [scarceCart, ADDR_A, oversellKey, items(1, 1), qScarce.quote_id],
  ),
  'Insufficient stock',
);
check('an order cannot outrun stock that vanished after the quote', oversell.ok, oversell.message);
check('and the failure leaves no order', (await countOrders()) === ordersBeforeScarce);

/* --------------------------------------------- listing ids, snapshots (140) */

/* A cart line may name the LISTING (store_product_id), not only the product. */
await db.query(`update public.inventory set on_hand_qty = 1 where store_product_id = $1`, [SP_B]);
const qListing = await quote(
  CUSTOMER_A,
  ADDR_A,
  JSON.stringify([{ store_product_id: SP_B, quantity: 1 }]),
);
check(
  'a quote accepts a seller listing id instead of a product id',
  qListing.subtotal_paise === 10000 && qListing.lines.length === 1,
  JSON.stringify({ subtotal: qListing.subtotal_paise }),
);

const otherShopListing = (
  await db.query(`select id from public.store_products where store_id <> $1 limit 1`, [
    shop.store_id,
  ])
).rows[0]?.id;
const foreignListing = await expectError(
  quote(CUSTOMER_A, ADDR_A, JSON.stringify([{ store_product_id: otherShopListing, quantity: 1 }])),
  'not available at this store',
);
check(
  "another shop's listing id cannot be staged into this cart",
  foreignListing.ok,
  foreignListing.message,
);

const structured = await db.query(
  `select taxable_value_paise, line_total_paise, tax_paise, sku_snapshot from public.order_items where order_id = $1`,
  [order.order_id],
);
check(
  'the invoice taxable value is stored, not recalculated later',
  structured.rows[0].taxable_value_paise ===
    structured.rows[0].line_total_paise - structured.rows[0].tax_paise,
  JSON.stringify(structured.rows[0]),
);

const negative = await expectError(
  db.query(`update public.inventory set on_hand_qty = -1 where store_product_id = $1`, [SP_B]),
  'check constraint',
);
check('stock cannot go negative', negative.ok, negative.message);

/* ------------------------------------------- failed payment, then the sweep */

const paidHold = await reservedOf(SP_B);
const rzpQuote = await quote(
  CUSTOMER_A,
  ADDR_A,
  JSON.stringify([{ store_product_id: SP_B, quantity: 1 }]),
  {
    paymentMethod: 'razorpay',
  },
);
await asUser(CUSTOMER_A);
const rzpCart = (
  await db.query(`select id from public.carts where user_id = $1 and status = 'active'`, [
    CUSTOMER_A,
  ])
).rows[0].id;
const rzpOrder = (
  await db.query(
    `select public.create_checkout_order($1, $2, 'razorpay', $3, null, false, $4::jsonb, $5, null) as r`,
    [
      rzpCart,
      ADDR_A,
      '99999999-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      JSON.stringify([{ store_product_id: SP_B, quantity: 1 }]),
      rzpQuote.quote_id,
    ],
  )
).rows[0].r;
check('an unpaid online order starts in payment_pending', rzpOrder.status === 'payment_pending');

await db.query(`update public.payments set status = 'failed' where order_id = $1`, [
  rzpOrder.order_id,
]);
const afterFail = await db.query(`select status, payment_state from public.orders where id = $1`, [
  rzpOrder.order_id,
]);
check(
  'a failed payment is recorded without cancelling the order the customer may retry',
  afterFail.rows[0].payment_state === 'failed' && afterFail.rows[0].status === 'payment_pending',
  JSON.stringify(afterFail.rows[0]),
);
check(
  'and the stock it holds is still held (not silently dropped)',
  (await reservedOf(SP_B)) === paidHold + 1,
);

/* The sweeper is what releases an abandoned payment window (cron: every 15 min). */
await db.query(
  `update public.orders set created_at = now() - interval '45 minutes' where id = $1`,
  [rzpOrder.order_id],
);
const swept = await db.query(`select public.expire_stale_payment_pending_orders(30) as r`);
check(
  'the sweep picked up the abandoned order',
  (swept.rows[0].r.order_ids ?? []).includes(rzpOrder.order_id),
  JSON.stringify(swept.rows[0].r),
);
const expiredOrder = await db.query(`select status from public.orders where id = $1`, [
  rzpOrder.order_id,
]);
check('an abandoned payment window cancels the order', expiredOrder.rows[0].status === 'cancelled');
check('and releases its stock', (await reservedOf(SP_B)) === paidHold);
const openHolds = await db.query(
  `select count(*)::int as n from public.inventory_reservations where order_id = $1 and state = 'held'`,
  [rzpOrder.order_id],
);
check('with no hold left behind', openHolds.rows[0].n === 0);

/* ------------------------------------------------ lifecycle vs payment state */

const statusDef = (
  await db.query(
    `select pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid = 'public.orders'::regclass and contype = 'c'
        and pg_get_constraintdef(oid) like '%payment_pending%'`,
  )
).rows[0].def;
for (const status of [
  'created',
  'payment_pending',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'refund_pending',
  'refunded',
]) {
  check(`the lifecycle permits ${status}`, statusDef.includes(`'${status}'`));
}

const beforeLifecycle = (
  await db.query(`select payment_state from public.orders where id = $1`, [order.order_id])
).rows[0].payment_state;
await db.query(`update public.orders set status = 'accepted' where id = $1`, [order.order_id]);
await db.query(`update public.orders set status = 'preparing' where id = $1`, [order.order_id]);
check(
  'moving the order through fulfilment does not move its payment state',
  (await db.query(`select payment_state from public.orders where id = $1`, [order.order_id]))
    .rows[0].payment_state === beforeLifecycle,
);

const unknownStatus = await expectError(
  db.query(`update public.orders set status = 'packing' where id = $1`, [order.order_id]),
  'orders_status_check',
);
check('an invented status is refused', unknownStatus.ok, unknownStatus.message);

for (const [paymentStatus, expected] of [
  ['refund_pending', 'refund_pending'],
  ['refunded', 'refunded'],
]) {
  await db.query(`update public.payments set status = $2 where order_id = $1`, [
    order.order_id,
    paymentStatus,
  ]);
  check(
    `payments.status=${paymentStatus} becomes payment_state=${expected}`,
    (await db.query(`select payment_state from public.orders where id = $1`, [order.order_id]))
      .rows[0].payment_state === expected,
  );
}

/* ------------------------------------------------------------ immutability */
await db.query(
  `update public.store_products set selling_price_paise = 99999, mrp_paise = 99999 where id = $1`,
  [SP_A],
);
await db.query(`update public.products set sku = 'RESKU-PROOF', name = 'Renamed' where id = $1`, [
  PRODUCT_A,
]);
const after = await db.query(
  `select unit_price_paise, mrp_paise, sku_snapshot, product_name_snapshot from public.order_items where order_id = $1`,
  [order.order_id],
);
check('a later price edit does not rewrite a sold order', after.rows[0].unit_price_paise === 10000);
check('nor its MRP', after.rows[0].mrp_paise === 12000);
check('nor its SKU', after.rows[0].sku_snapshot !== 'RESKU-PROOF');
check('nor its product name', after.rows[0].product_name_snapshot !== 'Renamed');

/* ------------------------------------------------ payment state vs fulfilment */
const statusBeforeCapture = (
  await db.query(`select status from public.orders where id = $1`, [order.order_id])
).rows[0].status;
await db.query(`update public.payments set status = 'captured' where order_id = $1`, [
  order.order_id,
]);
check(
  'payment captured makes the order paid',
  (await db.query(`select payment_state from public.orders where id = $1`, [order.order_id]))
    .rows[0].payment_state === 'paid',
);
check(
  'and does not touch the fulfilment status',
  (await db.query(`select status from public.orders where id = $1`, [order.order_id])).rows[0]
    .status === statusBeforeCapture,
);
await db.query(`update public.payments set status = 'failed' where order_id = $1`, [
  order.order_id,
]);
check(
  'a failed payment is recorded as failed, not as unpaid-but-delivered',
  (await db.query(`select payment_state from public.orders where id = $1`, [order.order_id]))
    .rows[0].payment_state === 'failed',
);

/* --------------------------------------------------------------- the client */
/* The session above is `postgres`, which bypasses grants and RLS by design —
 * postgres is the server. A client is `authenticated`, so the claims change with
 * the role, exactly as the JWT does in production. */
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

const clientUpdate = await asRole(
  'authenticated',
  CUSTOMER_A,
  `update public.checkout_quotes set total_paise = 1 where id = $1`,
  [qIntent.quote_id],
);
check(
  'a client cannot edit a quote',
  !clientUpdate.ok && clientUpdate.error.includes('permission denied'),
  clientUpdate.error,
);

const clientInsert = await asRole(
  'authenticated',
  CUSTOMER_A,
  `insert into public.checkout_quotes (customer_id, store_id, address_id, payment_method, items, breakdown, lines_hash, total_paise, expires_at)
   values ($1, $2, $3, 'cod', '[]'::jsonb, '{}'::jsonb, 'x', 1, now() + interval '1 day')`,
  [CUSTOMER_A, shop.store_id, ADDR_A],
);
check(
  'a client cannot mint a quote',
  !clientInsert.ok && clientInsert.error.includes('permission denied'),
  clientInsert.error,
);

const clientOrderWrite = await asRole(
  'authenticated',
  CUSTOMER_A,
  `update public.orders set status = 'delivered' where id = $1`,
  [order.order_id],
);
check(
  'a client still cannot move an order (138 holds)',
  !clientOrderWrite.ok && clientOrderWrite.error.includes('permission denied'),
  clientOrderWrite.error,
);

const anonQuote = await asRole(
  'anon',
  '',
  `select public.create_checkout_quote($1, $2, 'cod', null, false, $3::jsonb)`,
  [shop.store_id, ADDR_A, items(1)],
);
check(
  'an anonymous caller cannot ask for a quote',
  !anonQuote.ok && anonQuote.error.includes('permission denied'),
  anonQuote.error,
);

await asUser(CUSTOMER_A);

/* --------------------------------------------------------------- the ledger */
const drift = await db.query(`select * from public.inventory_reservation_drift()`);
check(
  'the reservation ledger still agrees with inventory',
  drift.rows.length === 0,
  JSON.stringify(drift.rows),
);


/* ------------------------------------------- 209 tiers + 227 zone (255) */
/*
 * Executable guard for a real regression: 227 re-issued compute_checkout_pricing
 * from 154's slab body, which would have replaced 209's founder-decided flat
 * tiers the moment it applied — and dropped the free_delivery waiver. 255
 * carries tiers + zone boundary together; these assertions fail if either
 * half regresses (the pricing-parity node test only regex-checks files).
 */
await db.query(
  `update public.service_zones
      set base_delivery_fee_paise = 3000,
          mid_delivery_fee_paise = 1500,
          free_delivery_threshold_paise = 19900,
          free_delivery_threshold2_paise = 29900
    where id = $1`,
  [shop.zone_id],
);

await setPrice(SP_A, 15000);
const qTierLow = await quote(CUSTOMER_A, ADDR_A, items(1));
check(
  '209 tiers: basket below \u20b9199 pays the base fee (\u20b930)',
  qTierLow.delivery_fee_paise === 3000,
  JSON.stringify(qTierLow),
);

await setPrice(SP_A, 25000);
const qTierMid = await quote(CUSTOMER_A, ADDR_A, items(1));
check(
  '209 tiers: basket \u20b9199\u2013\u20b9298 pays the mid fee (\u20b915)',
  qTierMid.delivery_fee_paise === 1500,
  JSON.stringify(qTierMid),
);

await setPrice(SP_A, 35000);
const qTierFree = await quote(CUSTOMER_A, ADDR_A, items(1));
check(
  '209 tiers: basket at \u20b9299+ ships free',
  qTierFree.delivery_fee_paise === 0,
  JSON.stringify(qTierFree),
);

/* LAUNCH15's waiver: a free_delivery promo zeroes the fee (227 dropped this). */
await db.query(
  `insert into public.promotions (code, title, discount_type, discount_value, min_order_paise, store_id, starts_at, ends_at, is_active)
   values ('LAUNCH15PROOF', 'proof', 'free_delivery', 0, 0, $1, now() - interval '1 day', now() + interval '1 day', true)
   on conflict (code) do update set used_count = 0, is_active = true`,
  [shop.store_id],
);
await setPrice(SP_A, 15000);
const qWaived = await quote(CUSTOMER_A, ADDR_A, items(1), { coupon: 'LAUNCH15PROOF' });
check(
  'a free_delivery coupon waives the tier fee (LAUNCH15)',
  qWaived.delivery_fee_paise === 0,
  JSON.stringify(qWaived),
);

/* Zone boundary (227 via 255): a polygon decides; outside it the quote is
 * refused before any money arithmetic — mirroring cart-preview's 422. */
await db.query(
  `update public.service_zones
      set geojson_polygon = '{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,1],[0,0]]]}'::jsonb
    where id = $1`,
  [shop.zone_id],
);
const zoneRefusal = await expectError(quote(CUSTOMER_A, ADDR_A, items(1)), 'outside service zone');
check(
  'an address outside the zone polygon is refused at quote time',
  zoneRefusal.ok,
  zoneRefusal.message,
);
await db.query(`update public.service_zones set geojson_polygon = null where id = $1`, [
  shop.zone_id,
]);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}
