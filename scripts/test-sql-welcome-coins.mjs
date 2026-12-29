#!/usr/bin/env node
/**
 * The welcome offer, as the founder stated it:
 *
 *   "Offer wahi purane rahenge — WELCOME30 / WELCOME50 / WELCOMEFREE — lekin bill
 *    amount pe minus nahi hoga. 30 / 50 rupees wallet mein milege as Zcoin, jo wo
 *    agli shopping mein use kar sakta hai. Coin use karega to maximum 10% of the
 *    cart size ka. Instant discount nahi denge."
 *
 * So: three codes, unchanged names and unchanged rupee values; the benefit is
 * paid as coins after delivery; the bill is not reduced; spending coins is capped
 * at 10% of the cart (that cap lives in 025 and is not touched here).
 *
 * Usage: node scripts/test-sql-welcome-coins.mjs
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
  } catch (e) {
    return { ok: false, value: null, message: String(e?.message ?? e) };
  }
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) {
  if (!f.file.startsWith('010')) console.log(`  migration failed: ${f.file} — ${f.message}`);
}

const has153 = applied.includes('153_welcome_coin_amounts.sql');
check(
  '153 applies on a real Postgres',
  has153,
  failed
    .filter((f) => f.file.startsWith('153'))
    .map((f) => f.message)
    .join('; '),
);
if (!has153) process.exit(1);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

/* ─────────────────────────────────────────────────────────── fixtures */
const C1 = '55555555-6666-4000-8000-00000000f101'; // WELCOME30
const C2 = '55555555-6666-4000-8000-00000000f102'; // cancelled
const C3 = '55555555-6666-4000-8000-00000000f103'; // ordered before
const C4 = '55555555-6666-4000-8000-00000000f104'; // near the wallet cap
const C5 = '55555555-6666-4000-8000-00000000f105'; // WELCOME50
const C6 = '55555555-6666-4000-8000-00000000f106'; // WELCOMEFREE
const C7 = '55555555-6666-4000-8000-00000000f107'; // preview only
const C8 = '55555555-6666-4000-8000-00000000f108'; // below the ₹199 minimum

for (const [uid, phone] of [
  [C1, '9000091001'],
  [C2, '9000091002'],
  [C3, '9000091003'],
  [C4, '9000091004'],
  [C5, '9000091005'],
  [C6, '9000091006'],
  [C7, '9000091007'],
  [C8, '9000091008'],
]) {
  await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [uid]);
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1,'Welcome Test',$2) on conflict (id) do nothing`,
    [uid, phone],
  );
}

const shop = await one(
  `select s.id as store_id, s.service_zone_id as zone_id
     from public.stores s join public.store_products sp on sp.store_id = s.id limit 1`,
);
await db.query(
  `update public.stores set is_open = true, is_active = true,
     opens_at = '00:00:00', closes_at = '23:59:59' where id = $1`,
  [shop.store_id],
);
await db.query(
  `update public.service_zones set is_active = true,
     service_open_time = '00:00:00', service_close_time = '23:59:59' where id = $1`,
  [shop.zone_id],
);

let seq = 0;
async function makeOrder({
  customer,
  coupon = null,
  subtotal = 50000,
  deliveryFee = 2000,
  status = 'placed',
} = {}) {
  seq += 1;
  return (
    await db.query(
      `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
         delivery_address_snapshot, fulfillment_type, status, payment_method,
         subtotal_paise, tax_paise, discount_paise, delivery_fee_paise, total_paise,
         idempotency_key, coupon_code, placed_at)
       values ($1,$2,$3,$4,$5,'merchant',$6,'razorpay',$7,0,0,$8,$9,$10,$11, now())
       returning id`,
      [
        `WLC-${seq}-${Date.now()}`,
        customer,
        shop.store_id,
        shop.zone_id,
        JSON.stringify({ line1: 'Proof', city: 'Makrana', pincode: '341505' }),
        status,
        subtotal,
        deliveryFee,
        subtotal + deliveryFee,
        `welcome-proof-${seq}-${Date.now()}`,
        coupon,
      ],
    )
  ).rows[0].id;
}

/* ─────────────────────────────────────────────────────── 1. the offers */
console.log('\nthe three offers, unchanged names and values, paid in coins');
const codes = await rows(
  `select code, benefit_kind, coin_reward, coin_flat_paise, is_active
     from public.promo_campaign_codes
    where code in ('WELCOME30','WELCOME50','WELCOMEFREE','WELCOME10') order by code`,
);
const byCode = Object.fromEntries(codes.map((c) => [c.code, c]));
check(
  'WELCOME30 pays a flat ₹30 in coins',
  byCode.WELCOME30?.benefit_kind === 'coins' &&
    byCode.WELCOME30.coin_reward === 'flat' &&
    byCode.WELCOME30.coin_flat_paise === 3000 &&
    byCode.WELCOME30.is_active === true,
  JSON.stringify(byCode.WELCOME30),
);
check(
  'WELCOME50 pays a flat ₹50 in coins',
  byCode.WELCOME50?.coin_reward === 'flat' &&
    byCode.WELCOME50.coin_flat_paise === 5000 &&
    byCode.WELCOME50.is_active === true,
  JSON.stringify(byCode.WELCOME50),
);
check(
  'WELCOMEFREE is free delivery, not a coin credit',
  byCode.WELCOMEFREE?.benefit_kind === 'free_delivery' && byCode.WELCOMEFREE.is_active === true,
  JSON.stringify(byCode.WELCOMEFREE),
);
check(
  "151's invented WELCOME10 is switched off (history kept)",
  byCode.WELCOME10?.is_active === false,
  JSON.stringify(byCode.WELCOME10),
);

const offer = await one(`select public.welcome_coin_offer() as o`).then((r) => r.o);
check(
  'the coin-offer list reports the two coin codes, not the free-delivery one',
  Array.isArray(offer) &&
    offer.length === 2 &&
    offer.every((o) => o.code === 'WELCOME30' || o.code === 'WELCOME50'),
  JSON.stringify(offer),
);

/* pricing, in the units the ledger uses: 1 coin = 10 paise */
const preview = async (code, subtotal, fee = null) =>
  (await one(`select public.welcome_coin_preview($1, $2, $3) as p`, [code, subtotal, fee])).p;
check('₹30 = 300 coins', (await preview('WELCOME30', 50000)).coins === 300);
check('₹50 = 500 coins', (await preview('WELCOME50', 50000)).coins === 500);
const freePreview = await preview('WELCOMEFREE', 50000, 2000);
check(
  'WELCOMEFREE has no coin value to preview — it waives the fee instead',
  freePreview.available === false && freePreview.reason === 'no_coin_offer',
  JSON.stringify(freePreview),
);

/* ───────────────────────────────────────────── 1b. who pays for the coins */
console.log('\nfunding: coins are paid out of collected money, never invented');
const notReady = await one(`select public.welcome_coin_readiness() as r`).then((r) => r.r);
check(
  'with an empty pot the offer reports it plainly',
  notReady.ready === false && notReady.reason === 'no_funded_platform_pot',
  JSON.stringify(notReady),
);
const pot = (
  await db.query(
    `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status, starts_at)
     values ('zaff_campaign', 'Welcome pot (proof)', 2000000, 500, 'active', now() - interval '1 day')
     returning id`,
  )
).rows[0].id;
await db.query(
  `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise, reference)
   values ($1, 2000000, 2000000, 'PROOF-WELCOME-POT')`,
  [pot],
);
const readiness = await one(`select public.welcome_coin_readiness() as r`).then((r) => r.r);
check(
  'a funded pot makes the offer payable',
  readiness.ready === true && readiness.remaining_paise === 2000000,
  JSON.stringify(readiness),
);

/* ─────────────────────────────── 1c. offers start above ₹199 (155) ────── */
console.log('\nthe ₹199 floor is real');
const mins = await rows(
  `select upper(code) code, min_order_paise from public.promotions
    where upper(code) in ('WELCOME30','WELCOME50','WELCOMEFREE') order by 1`,
);
check(
  'all three welcome codes require a ₹199 cart',
  mins.length === 3 && mins.every((m) => m.min_order_paise === 19900),
  JSON.stringify(mins),
);
const cheap = await attempt(makeOrder({ customer: C8, coupon: 'WELCOME30', subtotal: 9900 }));
check(
  'a ₹99 cart cannot take the offer, even written straight to the table',
  !cheap.ok && cheap.message.includes('WELCOME_MIN_ORDER'),
  cheap.message,
);
const atFloor = await makeOrder({ customer: C8, coupon: 'WELCOME30', subtotal: 19900 });
check('a ₹199 cart can', Boolean(atFloor));

/* ─────────────────────────────────────────── 2. first order, once, for life */
console.log('\nfirst order only, once in a lifetime');
const order1 = await makeOrder({ customer: C1, coupon: 'WELCOME30' });
const redemption1 = await one(
  `select code, discount_paise, coins_awarded from public.promo_redemptions where order_id = $1`,
  [order1],
);
check(
  'a first order with WELCOME30 is accepted and takes nothing off the bill',
  Boolean(redemption1) && redemption1.code === 'WELCOME30' && redemption1.discount_paise === 0,
  JSON.stringify(redemption1),
);
check('the coins are not paid at checkout', redemption1.coins_awarded === 0);

const second = await attempt(makeOrder({ customer: C1, coupon: 'WELCOME50' }));
check(
  'the same customer cannot take a second welcome offer — not even a different one',
  !second.ok && second.message.includes('WELCOME_NOT_FIRST_ORDER'),
  second.message,
);

await makeOrder({ customer: C3 });
const notFirst = await attempt(makeOrder({ customer: C3, coupon: 'WELCOME30' }));
check(
  'a customer who has already ordered gets none of them',
  !notFirst.ok && notFirst.message.includes('WELCOME_NOT_FIRST_ORDER'),
  notFirst.message,
);

/* ─────────────────────────────────────────────────── 3. paid on delivery */
console.log('\npaid on delivery, exactly once');
await db.query(
  `update public.orders set status = 'delivered', delivered_at = now() where id = $1`,
  [order1],
);
const afterDelivery = await one(
  `select coins_awarded, coins_awarded_at from public.promo_redemptions where order_id = $1`,
  [order1],
);
check(
  'delivery credits 300 coins for ₹30',
  afterDelivery.coins_awarded === 300 && afterDelivery.coins_awarded_at !== null,
  JSON.stringify(afterDelivery),
);

const ledger = await one(
  `select source_type, coins, reason, reference_id,
          round(extract(epoch from (expires_at - now())) / 86400)::int as days
     from public.wallet_ledger where reference_id = $1`,
  [order1],
);
check(
  'the wallet ledger carries a bonus entry naming the offer, expiring in 90 days',
  ledger?.source_type === 'bonus' &&
    ledger.coins === 300 &&
    ledger.reference_id === order1 &&
    ledger.reason.includes('WELCOME30') &&
    Math.abs(ledger.days - 90) <= 1,
  JSON.stringify(ledger),
);
check(
  'the customer can spend them on the next order',
  (await one(`select public.wallet_spendable($1) as b`, [C1])).b === 300,
);

const again = (await one(`select public.award_welcome_coins($1) as r`, [order1])).r;
const ledgerCount = (
  await one(`select count(*)::int n from public.wallet_ledger where reference_id = $1`, [order1])
).n;
check(
  'a retried delivery or a repair call cannot pay twice',
  again.awarded === false && again.reason === 'already_awarded' && ledgerCount === 1,
  JSON.stringify({ again, ledgerCount }),
);

const order2 = await makeOrder({ customer: C2, coupon: 'WELCOME30' });
await db.query(`update public.orders set status = 'cancelled' where id = $1`, [order2]);
const cancelled = (await one(`select public.award_welcome_coins($1) as r`, [order2])).r;
const cancelledCoins = (
  await one(`select count(*)::int n from public.wallet_ledger where reference_id = $1`, [order2])
).n;
check(
  'a cancelled first order pays nothing',
  cancelled.awarded === false && cancelledCoins === 0,
  JSON.stringify(cancelled),
);

/* WELCOME50 and WELCOMEFREE pay their own values */
const order5 = await makeOrder({ customer: C5, coupon: 'WELCOME50' });
await db.query(
  `update public.orders set status = 'delivered', delivered_at = now() where id = $1`,
  [order5],
);
check(
  'WELCOME50 pays 500 coins',
  (await one(`select coins_awarded n from public.promo_redemptions where order_id=$1`, [order5]))
    .n === 500,
);

const order6 = await makeOrder({ customer: C6, coupon: 'WELCOMEFREE', deliveryFee: 0 });
await db.query(
  `update public.orders set status = 'delivered', delivered_at = now() where id = $1`,
  [order6],
);
const freeAward = (await one(`select public.award_welcome_coins($1) as r`, [order6])).r;
check(
  'a free-delivery order earns no coins — the benefit was already on the bill',
  freeAward.awarded === false &&
    freeAward.reason === 'free_delivery_no_coins' &&
    (
      await one(`select count(*)::int n from public.wallet_ledger where reference_id = $1`, [
        order6,
      ])
    ).n === 0,
  JSON.stringify(freeAward),
);

/* ────────────────────── 3b. free delivery through the real pricing body ── */
console.log('\nWELCOMEFREE waives the fee through compute_checkout_pricing');
const sp = await one(
  `select sp.id, sp.selling_price_paise from public.store_products sp
    where sp.store_id = $1 and sp.is_available limit 1`,
  [shop.store_id],
);
const storeGeo = await one(`select lat, lng from public.stores where id = $1`, [shop.store_id]);
/* Make sure there is a fee to waive: no launch-free-delivery, a threshold the
   cart cannot reach, and a cart that clears the store minimum. */
await db.query(
  `update public.service_zones set launch_free_delivery = false,
     free_delivery_threshold_paise = 1000000,
     free_delivery_threshold2_paise = 1000000 where id = $1`,
  [shop.zone_id],
);
await db.query(`update public.inventory set on_hand_qty = 50 where store_product_id = $1`, [sp.id]);
await db.query(`update public.store_products set max_qty_per_order = 20 where id = $1`, [sp.id]);
/* The cart has to clear the ₹199 welcome floor and stay under the zone's
   free-delivery threshold, or there is no fee left to waive. */
const freeQty = Math.max(1, Math.ceil(19900 / sp.selling_price_paise));
await db.query(`update public.inventory set on_hand_qty = 60 where store_product_id = $1`, [sp.id]);

async function quoteFor(user, coupon) {
  const cart = await one(
    `insert into public.carts (user_id, store_id, status) values ($1,$2,'active')
     on conflict (user_id, store_id) do update set status = 'active' returning id`,
    [user, shop.store_id],
  );
  await db.query(`delete from public.cart_items where cart_id = $1`, [cart.id]);
  await db.query(
    `insert into public.cart_items (cart_id, store_product_id, qty) values ($1,$2,$3)`,
    [cart.id, sp.id, freeQty],
  );
  const addr = await one(
    `insert into public.addresses (user_id, label, recipient_name, phone, line1, city, pincode, lat, lng)
     values ($1,'Home','Proof','9000000000','Line 1','Makrana','341505', $2, $3) returning id`,
    [user, storeGeo.lat, storeGeo.lng],
  );
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, ['authenticated']);
  return attempt(
    db.query(`select public.compute_checkout_pricing($1,$2,'cod',$3,false) as p`, [
      cart.id,
      addr.id,
      coupon,
    ]),
  );
}

const freeQuote = await quoteFor(C7, 'WELCOMEFREE');
check(
  'a first-time customer gets ₹0 delivery and the waived amount is reported',
  freeQuote.ok &&
    freeQuote.value.rows[0].p.delivery_fee_paise === 0 &&
    freeQuote.value.rows[0].p.delivery_fee_waived_paise === 3000,
  JSON.stringify(
    freeQuote.ok
      ? {
          fee: freeQuote.value.rows[0].p.delivery_fee_paise,
          waived: freeQuote.value.rows[0].p.delivery_fee_waived_paise,
        }
      : freeQuote.message,
  ),
);
const repeatQuote = await quoteFor(C3, 'WELCOMEFREE');
check(
  'a customer who has already ordered is refused at quote time, not after paying',
  !repeatQuote.ok && repeatQuote.message.includes('WELCOME_NOT_FIRST_ORDER'),
  repeatQuote.message,
);
await db.query(`select set_config('request.jwt.claim.role', '', false)`);

/* ───────────────────────────────────────────────────────── 4. the cap */
console.log('\nthe wallet cap');
await one(
  `select public.wallet_credit($1, 99800, 'bonus', 'seed near cap', 90, null, null, false) as r`,
  [C4],
);
const cappedOrder = await makeOrder({ customer: C4, coupon: 'WELCOME30' });
await db.query(
  `update public.orders set status = 'delivered', delivered_at = now() where id = $1`,
  [cappedOrder],
);
const capped = await one(`select coins_awarded from public.promo_redemptions where order_id = $1`, [
  cappedOrder,
]);
const balance = (await one(`select public.wallet_spendable($1) as b`, [C4])).b;
check(
  'a welcome bonus near the cap is clamped to what fits (₹10,000 = 100,000 coins), not failed',
  capped.coins_awarded === 200 && balance === 100000,
  JSON.stringify({ capped, balance }),
);

/* ──────────────────────────────── 5. no instant discount, ever (152) ──── */
console.log('\nno instant discount on the bill');
const carriers = await rows(
  `select code, discount_type, discount_value, is_active from public.promotions
    where upper(code) in ('WELCOME30','WELCOME50','WELCOMEFREE') order by code`,
);
check(
  'each code exists for checkout as a coins-type ₹0 row',
  carriers.length === 3 &&
    carriers.every((c) => c.discount_type === 'coins' && c.discount_value === 0 && c.is_active),
  JSON.stringify(carriers),
);
const discountAttempt = await attempt(
  db.query(`update public.promotions set discount_value = 3000 where upper(code) = 'WELCOME30'`),
);
check(
  'a welcome code cannot be turned into a discount — the customer would be paid twice',
  !discountAttempt.ok && discountAttempt.message.includes('COIN_CODE_CANNOT_DISCOUNT'),
  discountAttempt.message,
);

async function asUser(uid) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
}
await asUser(C7);
const quote = (await one(`select public.validate_coupon('WELCOME30', 50000) as q`)).q;
check(
  'a fresh customer previews ₹30 back in coins, with ₹0 off the bill',
  quote.valid === true &&
    quote.discount_paise === 0 &&
    quote.coins === 300 &&
    quote.first_order_only === true &&
    quote.paid_on === 'delivery' &&
    quote.spend_cap === '10% of cart',
  JSON.stringify(quote),
);
await asUser(C3);
const usedQuote = (await one(`select public.validate_coupon('WELCOME50', 50000) as q`)).q;
check(
  'a customer who has already ordered is told why',
  usedQuote.valid === false && usedQuote.reason === 'not_first_order',
  JSON.stringify(usedQuote),
);
await asUser(null);
const knownCoupon = (await one(`select public.validate_coupon('ZAFFFIRST', 50000) as q`)).q;
check(
  'a normal coupon still prices exactly as before',
  knownCoupon.valid === true &&
    knownCoupon.discount_type === 'flat' &&
    knownCoupon.discount_paise === 5000,
  JSON.stringify(knownCoupon),
);

/* the spending cap is 025's, unchanged: at most 10% of the cart may be paid in coins */
const capRule = await one(
  `select count(*)::int as n
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('create_checkout_order', 'create_order', 'compute_checkout_pricing')
      and position('wallet_spendable' in pg_get_functiondef(p.oid)) > 0
      and position('/ 100' in pg_get_functiondef(p.oid)) > 0`,
);
check(
  'the 10%-of-cart spending cap is still in the checkout functions',
  capRule?.n >= 1,
  JSON.stringify(capRule),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}
