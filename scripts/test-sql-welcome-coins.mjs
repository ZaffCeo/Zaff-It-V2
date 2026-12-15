#!/usr/bin/env node
/**
 * The welcome offer, as the founder stated it:
 *   10% of the cart, paid in ZAFF coins, on the first order, once in a lifetime.
 *
 * Every check runs against a real Postgres built from the migrations. Nothing is
 * simulated: the order write goes through the real `enforce_welcome_campaign()`
 * trigger, the delivery is a real status update, and the coins land through the
 * real `wallet_credit()` with its cap and expiry.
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
for (const f of failed) console.log(`  migration failed: ${f.file} — ${f.message}`);

const has151 = applied.includes('151_welcome_coin_benefit.sql');
check('151 applies on a real Postgres', has151, failed.filter((f) => f.file.startsWith('151')).map((f) => f.message).join('; '));
if (!has151) process.exit(1);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

/* ─────────────────────────────────────────────────────────── fixtures */
const C1 = '55555555-6666-4000-8000-00000000f101'; // fresh, takes the offer
const C2 = '55555555-6666-4000-8000-00000000f102'; // fresh, delivery later
const C3 = '55555555-6666-4000-8000-00000000f103'; // ordered before
const C4 = '55555555-6666-4000-8000-00000000f104'; // near the wallet cap

for (const [uid, phone] of [
  [C1, '9000091001'],
  [C2, '9000091002'],
  [C3, '9000091003'],
  [C4, '9000091004'],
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
async function makeOrder({ customer, coupon = null, subtotal = 50000, status = 'placed' } = {}) {
  seq += 1;
  return (
    await db.query(
      `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
         delivery_address_snapshot, fulfillment_type, status, payment_method,
         subtotal_paise, tax_paise, discount_paise, total_paise, idempotency_key,
         coupon_code, placed_at)
       values ($1,$2,$3,$4,$5,'merchant',$6,'razorpay',$7,0,0,$7,$8,$9, now())
       returning id`,
      [
        `WLC-${seq}-${Date.now()}`,
        customer,
        shop.store_id,
        shop.zone_id,
        JSON.stringify({ line1: 'Proof', city: 'Makrana', pincode: '341505' }),
        status,
        subtotal,
        `welcome-proof-${seq}-${Date.now()}`,
        coupon,
      ],
    )
  ).rows[0].id;
}

/* ─────────────────────────────────────────────────────── 1. the offer */
console.log('\nthe offer, as data');
const offer = await one(`select public.welcome_coin_offer() as o`).then((r) => r.o);
check(
  'WELCOME10 is the single active welcome offer, at 10%',
  offer.code === 'WELCOME10' && Number(offer.percent) === 10 && offer.is_active === true,
  JSON.stringify(offer),
);
const legacy = await rows(
  `select code, is_active from public.promo_campaign_codes where code in ('WELCOME30','WELCOME50','WELCOMEFREE') order by code`,
);
check(
  'the three discount codes are deactivated, not deleted',
  legacy.length === 3 && legacy.every((r) => r.is_active === false),
  JSON.stringify(legacy),
);

const preview = async (paise) => (await one(`select public.welcome_coin_preview($1) as p`, [paise])).p;
const p500 = await preview(50000);
check('10% of a ₹500 cart is ₹50 — 500 coins (one coin is 10 paise)', p500.coins === 500 && p500.value_paise === 5000, JSON.stringify(p500));
const p199 = await preview(19900);
check('the conversion is floored, never rounded up: ₹199 → 199 coins', p199.coins === 199, JSON.stringify(p199));
const pEmpty = await preview(0);
check('an empty cart has no offer', pEmpty.available === false, JSON.stringify(pEmpty));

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
  'a funded platform pot makes the offer payable, and says how many bonuses it covers',
  readiness.ready === true && readiness.remaining_paise === 2000000 && readiness.bonuses_affordable_at_500 === 400,
  JSON.stringify(readiness),
);

/* ─────────────────────────────────────────── 2. first order, once, for life */
console.log('\nfirst order only, once in a lifetime');
const order1 = await makeOrder({ customer: C1, coupon: 'WELCOME10' });
const redemption1 = await one(
  `select code, discount_paise, coins_awarded from public.promo_redemptions where order_id = $1`,
  [order1],
);
check(
  'a first order with WELCOME10 is accepted and records no instant discount',
  Boolean(redemption1) && redemption1.code === 'WELCOME10' && redemption1.discount_paise === 0,
  JSON.stringify(redemption1),
);
check('the coins are not paid yet — the order has to be delivered', redemption1.coins_awarded === 0);

const second = await attempt(makeOrder({ customer: C1, coupon: 'WELCOME10' }));
check(
  'the same customer cannot use it on a second order',
  !second.ok && second.message.includes('WELCOME_NOT_FIRST_ORDER'),
  second.message,
);

await makeOrder({ customer: C3 });
const notFirst = await attempt(makeOrder({ customer: C3, coupon: 'WELCOME10' }));
check(
  'a customer who has already ordered cannot use it at all',
  !notFirst.ok && notFirst.message.includes('WELCOME_NOT_FIRST_ORDER'),
  notFirst.message,
);

const inactive = await attempt(makeOrder({ customer: C2, coupon: 'WELCOME30' }));
check(
  'a deactivated discount code is refused by the table, not just hidden in the app',
  !inactive.ok && inactive.message.includes('WELCOME_INACTIVE'),
  inactive.message,
);

/* ─────────────────────────────────────────────────── 3. paid on delivery */
console.log('\npaid on delivery, exactly once');
const beforeDelivery = (await one(`select public.award_welcome_coins($1) as r`, [order1])).r;
check('an undelivered order earns nothing when asked directly', beforeDelivery.awarded === false && beforeDelivery.reason === 'not_delivered', JSON.stringify(beforeDelivery));

await db.query(`update public.orders set status = 'delivered', delivered_at = now() where id = $1`, [order1]);
const afterDelivery = await one(
  `select coins_awarded, coins_awarded_at from public.promo_redemptions where order_id = $1`,
  [order1],
);
check('delivery credits the coins', afterDelivery.coins_awarded === 500 && afterDelivery.coins_awarded_at !== null, JSON.stringify(afterDelivery));

const ledger = await one(
  `select source_type, coins, remaining_coins, reason, reference_id,
          round(extract(epoch from (expires_at - now())) / 86400)::int as days
     from public.wallet_ledger where reference_id = $1`,
  [order1],
);
check(
  'the wallet ledger carries a bonus entry, tied to the order, expiring in 90 days',
  ledger?.source_type === 'bonus' && ledger.coins === 500 && ledger.reference_id === order1 && Math.abs(ledger.days - 90) <= 1,
  JSON.stringify(ledger),
);
check('the customer can spend them', (await one(`select public.wallet_spendable($1) as b`, [C1])).b === 500);

const again = (await one(`select public.award_welcome_coins($1) as r`, [order1])).r;
const ledgerCount = (await one(`select count(*)::int n from public.wallet_ledger where reference_id = $1`, [order1])).n;
check(
  'a retried delivery or a repair call cannot pay twice',
  again.awarded === false && again.reason === 'already_awarded' && ledgerCount === 1,
  JSON.stringify({ again, ledgerCount }),
);

/* a cancelled first order must not pay */
ate: {
  const order2 = await makeOrder({ customer: C2, coupon: 'WELCOME10' });
  await db.query(`update public.orders set status = 'cancelled' where id = $1`, [order2]);
  const cancelled = (await one(`select public.award_welcome_coins($1) as r`, [order2])).r;
  const coins = (await one(`select count(*)::int n from public.wallet_ledger where reference_id = $1`, [order2])).n;
  check(
    'a cancelled first order pays nothing',
    cancelled.awarded === false && coins === 0,
    JSON.stringify({ cancelled, coins }),
  );
}

/* ───────────────────────────────────────────────────────── 4. the cap */
console.log('\nthe wallet cap');
await one(`select public.wallet_credit($1, 99900, 'bonus', 'seed near cap', 90, null, null, false) as r`, [C4]);
const cappedOrder = await makeOrder({ customer: C4, coupon: 'WELCOME10' });
await db.query(`update public.orders set status = 'delivered', delivered_at = now() where id = $1`, [cappedOrder]);
const capped = await one(
  `select coins_awarded from public.promo_redemptions where order_id = $1`,
  [cappedOrder],
);
const balance = (await one(`select public.wallet_spendable($1) as b`, [C4])).b;
check(
  'a welcome bonus near the cap is clamped to what fits (₹10,000 = 100,000 coins), not failed',
  capped.coins_awarded === 100 && balance === 100000,
  JSON.stringify({ capped, balance }),
);

/* ──────────────────────────────── 4b. usable at checkout (152) ────────── */
console.log('\nusable at checkout, still worth nothing off the bill');
const carrier = await one(
  `select discount_type, discount_value, is_active from public.promotions where upper(code) = 'WELCOME10'`,
);
check(
  'the code exists in the table the order RPC reads, as a coins-type ₹0 row',
  carrier?.discount_type === 'coins' && carrier.discount_value === 0 && carrier.is_active === true,
  JSON.stringify(carrier),
);
const discountAttempt = await attempt(
  db.query(`update public.promotions set discount_value = 5000 where upper(code) = 'WELCOME10'`),
);
check(
  'the carrier row cannot be turned into a discount — that would pay the customer twice',
  !discountAttempt.ok && discountAttempt.message.includes('COIN_CODE_CANNOT_DISCOUNT'),
  discountAttempt.message,
);
const percentAttempt = await attempt(
  db.query(`update public.promotions set discount_type = 'percent', discount_value = 10 where upper(code) = 'WELCOME10'`),
);
check('nor into a percentage', !percentAttempt.ok && percentAttempt.message.includes('COIN_CODE_CANNOT_DISCOUNT'), percentAttempt.message);

async function asUser(uid) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
}
const C5 = '55555555-6666-4000-8000-00000000f105';
await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [C5]);
await db.query(`insert into public.profiles (id, full_name, phone) values ($1,'Fresh Preview','9000091005') on conflict (id) do nothing`, [C5]);

await asUser(C5);
const quote = (await one(`select public.validate_coupon('WELCOME10', 50000) as q`)).q;
check(
  'a fresh customer previews the offer: valid, ₹0 off, 500 coins, paid on delivery',
  quote.valid === true && quote.discount_paise === 0 && quote.coins === 500
    && quote.first_order_only === true && quote.once_per_customer === true && quote.paid_on === 'delivery',
  JSON.stringify(quote),
);
await asUser(C3);
const usedQuote = (await one(`select public.validate_coupon('WELCOME10', 50000) as q`)).q;
check(
  'a customer who has already ordered is told why it is not available',
  usedQuote.valid === false && usedQuote.reason === 'not_first_order',
  JSON.stringify(usedQuote),
);
await asUser(null);
const anonQuote = (await one(`select public.validate_coupon('WELCOME10', 50000) as q`)).q;
check('an anonymous caller gets no welcome preview', anonQuote.valid === false, JSON.stringify(anonQuote));
await asUser(null);
const knownCoupon = (await one(`select public.validate_coupon('ZAFFFIRST', 50000) as q`)).q;
check(
  'a normal coupon still prices exactly as before',
  knownCoupon.valid === true && knownCoupon.discount_type === 'flat' && knownCoupon.discount_paise === 5000,
  JSON.stringify(knownCoupon),
);

/* ─────────────────────────────────── 5. it is not a discount by accident */
console.log('\nno accidental discount');
const asCoupon = (await one(`select count(*)::int n from public.coupons where upper(code)='WELCOME10'`)).n;
const asPromotion = await one(
  `select discount_type, discount_value from public.promotions where upper(code)='WELCOME10'`,
);
check(
  'WELCOME10 is in no coupon table and worth ₹0 wherever it is visible',
  asCoupon === 0 && asPromotion?.discount_type === 'coins' && asPromotion.discount_value === 0,
  JSON.stringify({ asCoupon, asPromotion }),
);

/* the cap knob is configuration, not a constant */
await db.query(`update public.promo_campaign_codes set coin_cap_paise = 2000 where code = 'WELCOME10'`);
const cappedPreview = await preview(50000);
check(
  'a configured cap applies to the paise value before conversion (₹20 → 200 coins)',
  cappedPreview.value_paise === 2000 && cappedPreview.coins === 200,
  JSON.stringify(cappedPreview),
);
await db.query(`update public.promo_campaign_codes set coin_cap_paise = null where code = 'WELCOME10'`);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}
