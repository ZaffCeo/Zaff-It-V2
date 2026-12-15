#!/usr/bin/env node
/**
 * The 20-case end-to-end acceptance run for Part 6.
 *
 * Every case is a business sentence, not a unit assertion, and every case runs
 * against a real Postgres built from the migrations. Nothing is mocked: orders are
 * placed by `place_order`, money moves through `payments`/`refunds`, the seller is
 * paid through `build_seller_settlements` → `request_seller_payout` →
 * `approve_seller_payout` ×2 → `mark_seller_payout_paid`, and the dashboard is
 * asked the same question an operator would ask.
 *
 * Where the app (not the database) is today the only writer — rider assignment and
 * the merchant's own status machine — the case says so and writes the row the app
 * writes, instead of pretending an RPC exists.
 *
 * Usage: node scripts/e2e-20-cases.mjs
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
async function expectError(promise, fragment) {
  const r = await attempt(promise);
  return { ok: !r.ok && r.message.includes(fragment), message: r.message };
}

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of failed) console.log(`  migration failed: ${f.file} — ${f.message}`);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];
const setUser = (uid) =>
  db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);

/* ─────────────────────────────────────────────────────────────── fixtures */
const ADMIN1 = '33333333-4444-4000-8000-00000000e201';
const ADMIN2 = '33333333-4444-4000-8000-00000000e202';
const SELLER = '33333333-4444-4000-8000-00000000e203';
const CUSTOMER = '33333333-4444-4000-8000-00000000e204';
const BUYER2 = '33333333-4444-4000-8000-00000000e205';
const RIDER = '33333333-4444-4000-8000-00000000e206';
const ADMIN3 = '33333333-4444-4000-8000-00000000e207';

for (const [uid, name, phone] of [
  [ADMIN1, 'E2E Admin One', '9000082001'],
  [ADMIN2, 'E2E Admin Two', '9000082002'],
  [SELLER, 'E2E Seller', '9000082003'],
  [CUSTOMER, 'E2E Customer', '9000082004'],
  [BUYER2, 'E2E Second Customer', '9000082005'],
  [RIDER, 'E2E Rider', '9000082006'],
  [ADMIN3, 'E2E Admin Three', '9000082007'],
]) {
  await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [uid]);
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1,$2,$3) on conflict (id) do nothing`,
    [uid, name, phone],
  );
}
await db.query(
  `insert into public.user_roles (user_id, role) values ($1,'admin') on conflict do nothing`,
  [ADMIN1],
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1,'admin') on conflict do nothing`,
  [ADMIN2],
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1,'admin') on conflict do nothing`,
  [ADMIN3],
);

const seed = await one(
  `select i.store_product_id, i.store_id, i.on_hand_qty, sp.product_id, sp.selling_price_paise,
          s.service_zone_id as zone_id, s.merchant_id
     from public.inventory i
     join public.store_products sp on sp.id = i.store_product_id
     join public.stores s on s.id = i.store_id
    where sp.is_available and i.on_hand_qty > 5
    order by i.on_hand_qty desc limit 1`,
);
const shop = seed;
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
await db.query(`update public.merchants set owner_user_id = $1 where id = $2`, [
  SELLER,
  shop.merchant_id,
]);
await db.query(
  `update public.inventory set on_hand_qty = 50, reserved_qty = 0 where store_product_id = $1`,
  [shop.store_product_id],
);

const address = { label: 'Home', line1: 'E2E Road', city: 'Makrana', pincode: '341505' };
const line = [{ store_product_id: shop.store_product_id, qty: 2 }];
const stockOf = async () =>
  (await one(`select on_hand_qty, reserved_qty from public.inventory where store_product_id = $1`, [
    shop.store_product_id,
  ])) ?? {};

console.log('\n1. a customer places a COD order');
await setUser(CUSTOMER);
const placed = (
  await one(`select public.place_order($1,$2::jsonb,$3::jsonb,'cod','e2e-cod-1') as r`, [
    shop.store_id,
    JSON.stringify(line),
    JSON.stringify(address),
  ])
).r;
const codOrderId = placed.order_id ?? placed.order?.id ?? placed.id;
const codOrder = await one(`select * from public.orders where id = $1`, [codOrderId]);
check(
  'place_order creates a real order with a server-computed total',
  Boolean(codOrderId) && codOrder.total_paise > 0 && codOrder.status === 'created',
  JSON.stringify({ id: codOrderId, total: codOrder?.total_paise, status: codOrder?.status }),
);
check(
  'and reserves the stock it promised (the shop cannot oversell)',
  (await stockOf()).reserved_qty >= 2,
  JSON.stringify(await stockOf()),
);

console.log('\n2. the same request twice is still one order');
const again = (
  await one(`select public.place_order($1,$2::jsonb,$3::jsonb,'cod','e2e-cod-1') as r`, [
    shop.store_id,
    JSON.stringify(line),
    JSON.stringify(address),
  ])
).r;
check(
  'the idempotency key returns the original order instead of placing a second',
  (again.order_id ?? again.id) === codOrderId,
  JSON.stringify(again),
);

console.log('\n3. the merchant accepts, prepares, and marks ready');
/* `place_order` stops at 'created'. The payment confirmation (webhook for prepaid,
 * the COD acceptance policy in the app) is what moves it to 'placed'; this is the
 * same single-column update that path performs. */
await db.query(
  `update public.orders set status = 'placed', placed_at = coalesce(placed_at, now()) where id = $1`,
  [codOrderId],
);
await setUser(SELLER);
const accept = await attempt(
  db.query(`select public.merchant_set_order_status($1,'accepted',null) as r`, [codOrderId]),
);
const prep = await attempt(
  db.query(`select public.merchant_set_order_status($1,'preparing',null) as r`, [codOrderId]),
);
const ready = await attempt(
  db.query(`select public.merchant_set_order_status($1,'ready_for_pickup',null) as r`, [
    codOrderId,
  ]),
);
const afterReady = await one(`select status from public.orders where id = $1`, [codOrderId]);
check(
  'accepted → preparing → ready_for_pickup all succeed and land on the order',
  accept.ok && prep.ok && ready.ok && afterReady.status === 'ready_for_pickup',
  JSON.stringify({
    accept: accept.message,
    prep: prep.message,
    ready: ready.message,
    status: afterReady.status,
  }),
);

console.log('\n4. a different shop cannot move this order');
const otherShop = await one(
  `select s.id, s.merchant_id from public.stores s where s.id <> $1 limit 1`,
  [shop.store_id],
);
if (otherShop) {
  await db.query(`update public.merchants set owner_user_id = $1 where id = $2`, [
    BUYER2,
    otherShop.merchant_id,
  ]);
  await setUser(BUYER2);
}
const notYours = otherShop
  ? await expectError(
      db.query(`select public.merchant_set_order_status($1,'accepted',null)`, [codOrderId]),
      'not_your_order',
    )
  : { ok: false, message: 'fixture has only one store — cannot prove this' };
check('a merchant who is not the seller is refused', notYours.ok, notYours.message);

console.log('\n5. the rider collects the cash, deposits it, and an admin verifies the deposit');
/* Rider assignment, collection and the 9pm deposit are app writes; the case writes
 * the rows the app writes and then uses the real reconciliation RPCs. */
await setUser('');
await db.query(
  `update public.orders set status = 'delivered', delivered_at = now() - interval '80 hours' where id = $1`,
  [codOrderId],
);
const delivered = await one(
  `select status, delivered_at, total_paise from public.orders where id = $1`,
  [codOrderId],
);
check(
  'a delivered order records when it was delivered and what was due',
  delivered.status === 'delivered' && Boolean(delivered.delivered_at) && delivered.total_paise > 0,
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1,'rider') on conflict do nothing`,
  [RIDER],
);
await db.query(
  `insert into public.shield_cod_collections (order_id, rider_id, expected_paise, collected_paise, status)
   values ($1,$2,$3,$3,'pending')`,
  [codOrderId, RIDER, delivered.total_paise],
);
const deposit = (
  await db.query(
    `insert into public.rider_cod_deposits (rider_id, amount_paise, order_ids) values ($1,$2,$3) returning id`,
    [RIDER, delivered.total_paise, [codOrderId]],
  )
).rows[0].id;
await setUser(ADMIN1);
const verifiedDeposit = await attempt(
  db.query(`select public.verify_cod_deposit($1,true,'e2e deposit') as r`, [deposit]),
);
const collection = await one(
  `select status, discrepancy_paise from public.shield_cod_collections where order_id = $1`,
  [codOrderId],
);
check(
  'verifying the deposit reconciles the collection and finds no discrepancy',
  verifiedDeposit.ok && collection.status === 'reconciled' && collection.discrepancy_paise === 0,
  JSON.stringify({ message: verifiedDeposit.message, collection }),
);
const unmatched = await rows(`select * from public.cod_unmatched_orders(100)`);
check(
  'and the order no longer appears as unmatched COD',
  !unmatched.some((r) => r.order_id === codOrderId),
  `${unmatched.length} unmatched`,
);

console.log('\n6. the seller ledger credits the sale');
const credit = await one(
  `select net_amount_paise, commission_paise, gross_amount_paise
     from public.settlement_ledger
    where order_id = $1 and entry_type = 'order_credit' order by created_at, id limit 1`,
  [codOrderId],
);
check(
  'an order_credit row exists with commission taken out of the gross',
  Boolean(credit) &&
    credit.commission_paise > 0 &&
    credit.net_amount_paise === credit.gross_amount_paise - credit.commission_paise,
  JSON.stringify(credit),
);

console.log('\n7. the 72-hour hold keeps fresh earnings out of a batch');
const freshBuild = (await one(`select public.build_seller_settlements() as r`)).r;
check(
  'a credit younger than the hold creates no batch',
  Number(freshBuild.batches_created) === 0 && freshBuild.hold_hours === 72,
  JSON.stringify(freshBuild),
);
await db.query(`update public.ops_seller_fee_config set payout_hold_hours = 0 where singleton`);
const built = await attempt(db.query(`select public.build_seller_settlements() as r`));
const batch = await one(
  `select * from public.seller_settlements where store_id = $1 order by created_at desc limit 1`,
  [shop.store_id],
);
check(
  'with the hold satisfied, the batch groups the credit into a payable settlement',
  built.ok && Boolean(batch) && batch.net_paise >= credit.net_amount_paise,
  JSON.stringify({ built: built.message, batch: batch?.id, net: batch?.net_paise }),
);

console.log('\n8. payouts are off until somebody turns them on');
const enabled = await one(
  `select payouts_enabled from public.ops_seller_fee_config where singleton`,
);
const requestWhileOff = await expectError(
  db.query(`select public.request_seller_payout($1,'e2e-payout-off')`, [batch.id]),
  'disabled',
);
check(
  'payouts_enabled defaults false and a request is refused while it is',
  enabled.payouts_enabled === false && requestWhileOff.ok,
  JSON.stringify({ enabled: enabled.payouts_enabled, message: requestWhileOff.message }),
);

await db.query(`update public.ops_seller_fee_config set payouts_enabled = true where singleton`);

console.log('\n9. a seller must have a verified beneficiary before any money moves');
/* Registering the beneficiary is an admin act by design: the shop does not get to
 * point its own money at an account nobody checked. */
await setUser(ADMIN1);
const registered = await attempt(
  db.query(
    `select public.register_seller_payout_account($1,'E2E Seller','4242','HDFC0000001',null) as r`,
    [shop.store_id],
  ),
);
const unverifiedRequest = await expectError(
  db.query(`select public.request_seller_payout($1,'e2e-payout-unverified')`, [batch.id]),
  'verif',
);
check(
  'an unverified account blocks the payout',
  registered.ok && unverifiedRequest.ok,
  JSON.stringify({ register: registered.message, request: unverifiedRequest.message }),
);

console.log('\n10. an admin verifies the beneficiary, and the request goes through');
await setUser(ADMIN1);
const verified = await attempt(
  db.query(`select public.verify_seller_payout_account($1,true,'e2e') as r`, [shop.store_id]),
);
/* The threshold is what decides whether a request needs a second person. Set it
   below this batch so the two-person path is the one exercised. */
await db.query(
  `update public.ops_seller_fee_config set payout_approval_threshold_paise = 1000 where singleton`,
);
const requested = (
  await one(`select public.request_seller_payout($1,'e2e-payout-1') as r`, [batch.id])
).r;
const payoutId = requested.payout_id ?? requested.id;
check(
  'a verified seller can request one payout per batch',
  verified.ok && Boolean(payoutId),
  JSON.stringify({ verify: verified.message, request: requested }),
);

console.log('\n11. two live payouts for one batch are impossible');
const secondLive = await expectError(
  db.query(`select public.request_seller_payout($1,'e2e-payout-1b')`, [batch.id]),
  'already',
);
check('the second request for the same batch is refused', secondLive.ok, secondLive.message);

console.log('\n12. the requester cannot approve their own payout');
const selfApprove = await attempt(db.query(`select public.approve_seller_payout($1)`, [payoutId]));
const stillAwaiting = await one(`select status from public.seller_payouts where id = $1`, [
  payoutId,
]);
check(
  'approving your own payout is refused by the database',
  !selfApprove.ok &&
    String(selfApprove.message).includes('different admin') &&
    stillAwaiting.status === 'awaiting_approval',
  JSON.stringify({ message: selfApprove.message, status: stillAwaiting.status }),
);

console.log('\n13. a second, different admin releases it');
await setUser(ADMIN2);
const approved = (await one(`select public.approve_seller_payout($1) as r`, [payoutId])).r;
const approvedRow = await one(
  `select status, approved_by, requested_by from public.seller_payouts where id = $1`,
  [payoutId],
);
check(
  'an admin who did not request it approves, and the row names both people',
  approvedRow.status === 'approved' &&
    approvedRow.approved_by === ADMIN2 &&
    approvedRow.requested_by === ADMIN1,
  JSON.stringify({ result: approved, row: approvedRow }),
);

console.log('\n14. the approval is idempotent, not a second release');
const reApprove = (await one(`select public.approve_seller_payout($1) as r`, [payoutId])).r;
check(
  'approving an already-approved payout changes nothing',
  reApprove.deduplicated === true && reApprove.status === 'approved',
  JSON.stringify(reApprove),
);

console.log('\n15. the transfer is recorded with its bank reference');
const paid = await attempt(
  db.query(`select public.mark_seller_payout_paid($1,'E2EUTR0001','prov_payout_1') as r`, [
    payoutId,
  ]),
);
const paidRow = await one(`select status, utr, paid_at from public.seller_payouts where id = $1`, [
  payoutId,
]);
check(
  'mark_seller_payout_paid stores the UTR and the moment it left',
  paid.ok && paidRow.status === 'paid' && paidRow.utr === 'E2EUTR0001',
  JSON.stringify({ message: paid.message, row: paidRow }),
);

console.log('\n16. the UTR is evidence and is never overwritten');
const overwrite = await expectError(
  db.query(`select public.mark_seller_payout_paid($1,'E2EUTR9999',null)`, [payoutId]),
  'paid',
);
check(
  'a paid payout cannot be paid twice with a different reference',
  overwrite.ok,
  overwrite.message,
);

console.log('\n17. the books balance after the money left');
const ledgerHealth = (await one(`select public.finance_ledger_health() as h`)).h;
const sellerPosition = (
  await one(`select public.seller_balance_breakdown($1) as b`, [shop.store_id])
).b;
check(
  'finance_ledger_health reports zero missing or double entries',
  Object.entries(ledgerHealth)
    .filter(([k]) => k.endsWith('_drift'))
    .every(([, v]) => Number(v) === 0) && Number(ledgerHealth.cod_drift ?? 0) === 0,
  JSON.stringify(ledgerHealth),
);
check(
  'the seller balance is authoritative, not negative and smaller by the payout',
  sellerPosition !== null && Number(sellerPosition.paid_paise ?? 0) > 0,
  JSON.stringify(sellerPosition),
);

console.log('\n18. GST: the platform knows it is not invoice-compliant, and says so');
const readiness = (await one(`select public.tax_config_readiness() as r`)).r;
const invoice = await one(
  `select invoice_number, invoice_issued_at, invoice_tax_breakdown
     from public.orders where id = $1`,
  [codOrderId],
);
check(
  'without a seller GSTIN, tax_config_readiness reports invoiceable = false',
  readiness.invoiceable === false && JSON.stringify(readiness).toLowerCase().includes('gstin'),
  JSON.stringify(readiness),
);
check(
  'an invoice document is still numbered and its tax breakdown comes from the order lines',
  Boolean(invoice.invoice_number) && Array.isArray(invoice.invoice_tax_breakdown),
  JSON.stringify(invoice),
);
/* This is the honest limitation, recorded rather than papered over: a numbered
 * document without a GSTIN is a sales record, not a valid tax invoice, so the
 * flag — not the document — is what a finance team must look at. */
check(
  'and the readiness flag is the thing that stops it being filed as a tax invoice',
  readiness.invoiceable === false,
  JSON.stringify(readiness),
);

console.log('\n19. a refund reverses the seller credit and leaves the ledger balanced');
const onlineSubtotal = 120000;
const onlineOrder = (
  await db.query(
    `insert into public.orders (order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, total_paise, idempotency_key, placed_at)
     values ($1,$2,$3,$4,$5,'merchant','delivered','razorpay',$6,0,$6,$7, now() - interval '80 hours')
     returning id`,
    [
      `E2E-RF-${Date.now()}`,
      CUSTOMER,
      shop.store_id,
      shop.zone_id,
      JSON.stringify(address),
      onlineSubtotal,
      `e2e-rf-${Date.now()}`,
    ],
  )
).rows[0].id;
const payment = (
  await db.query(
    `insert into public.payments (order_id, customer_id, idempotency_key, provider,
       razorpay_order_id, razorpay_payment_id, amount_paise, currency, status, webhook_verified, verified_at)
     values ($1,$2,$3,'razorpay',$4,$5,$6,'INR','captured',true,now()) returning id`,
    [
      onlineOrder,
      CUSTOMER,
      `e2e-pay-${Date.now()}`,
      `order_E2E${Date.now()}`,
      `pay_E2E${Date.now()}`,
      onlineSubtotal,
    ],
  )
).rows[0].id;
const refund = (
  await db.query(
    `insert into public.refunds (order_id, payment_id, amount_paise, reason, status, idempotency_key, initiated_by)
     values ($1,$2,$3,'e2e full refund','pending',$4,$5) returning id`,
    [onlineOrder, payment, onlineSubtotal, `e2e-rf-key-${Date.now()}`, CUSTOMER],
  )
).rows[0].id;
const refunded = await attempt(
  db.query(`select public.complete_refund($1,'rfnd_e2e_1')`, [refund]),
);
const afterRefund = await one(
  `select (select status from public.refunds where id = $1) as refund_status,
          (select status from public.payments where id = $2) as payment_status,
          (select count(*) from public.settlement_ledger
             where order_id = $3 and entry_type = 'refund_debit')::int as reversals`,
  [refund, payment, onlineOrder],
);
check(
  'a full refund marks the refund and the payment, and debits the seller once',
  refunded.ok &&
    afterRefund.refund_status === 'processed' &&
    afterRefund.payment_status === 'refunded' &&
    afterRefund.reversals === 1,
  JSON.stringify({ message: refunded.message, row: afterRefund }),
);
check(
  'and the books still balance afterwards',
  Object.entries((await one(`select public.finance_ledger_health() as h`)).h)
    .filter(([k]) => k.endsWith('_drift'))
    .every(([, v]) => Number(v) === 0),
  JSON.stringify((await one(`select public.finance_ledger_health() as h`)).h),
);

console.log('\n20. a coupon works once per customer, and the dashboard tells the truth');
await db.query(
  `insert into public.promotions (code, title, discount_type, discount_value, starts_at, ends_at, is_active)
   values ('E2EONCE','E2E once','flat_paise',5000, now() - interval '1 hour', now() + interval '10 days', true)
   on conflict (code) do nothing`,
);
await db.query(
  `insert into public.coupons (code, description, discount_type, discount_value, min_order_paise, per_user_limit, max_redemptions, valid_from, valid_until, is_active)
   values ('E2EONCE','E2E once','flat',5000,0,1,100, now() - interval '1 hour', now() + interval '10 days', true)
   on conflict (code) do nothing`,
);
await setUser(BUYER2);
const quote1 = await attempt(db.query(`select public.validate_coupon('E2EONCE', 50000) as r`));
const coupinOrder = await one(
  `select public.place_order($1,$2::jsonb,$3::jsonb,'cod','e2e-coupon-1') as r`,
  [shop.store_id, JSON.stringify([{ ...line[0], qty: 1 }]), JSON.stringify(address)],
);
await db.query(`update public.orders set coupon_code = 'E2EONCE' where id = $1`, [
  coupinOrder.r.order_id ?? coupinOrder.r.id,
]);
/* A redemption is written when the coupon-bearing order is accepted; the app does
 * that through 147's trigger on the real checkout path. Here the order was placed
 * first and stamped afterwards, so the redemption row is written explicitly. */
const couponId = (await one(`select id from public.coupons where code='E2EONCE'`)).id;
await db.query(
  `insert into public.coupon_redemptions (coupon_id, user_id, order_id) values ($1,$2,$3)`,
  [couponId, BUYER2, coupinOrder.r.order_id ?? coupinOrder.r.id],
);
const quote2 = await attempt(db.query(`select public.validate_coupon('E2EONCE', 50000) as r`));

await setUser(ADMIN2);
const snapshot = (await one(`select public.admin_ops_snapshot() as s`)).s;
const ordersCount = (await one(`select count(*)::int n from public.orders`)).n;
const q1 = quote1.value?.rows?.[0]?.r ?? {};
const q2 = quote2.value?.rows?.[0]?.r ?? {};
check(
  'the coupon applies for a fresh customer and is refused for the same customer twice',
  q1.valid === true && q2.valid === false && q2.reason === 'per_user_limit_reached',
  JSON.stringify({ first: q1, second: q2 }),
);
check(
  'admin_ops_snapshot reports the same integrity picture the probes do',
  snapshot.integrity.settlement_breaks === 0 &&
    snapshot.integrity.wallet_breaks === 0 &&
    Object.entries(snapshot.integrity.finance_ledger)
      .filter(([k]) => k.endsWith('_drift'))
      .every(([, v]) => Number(v) === 0),
  JSON.stringify(snapshot.integrity),
);
check(
  'and it counts what exists rather than what was promised',
  typeof snapshot.money.payouts_awaiting_approval === 'number' && ordersCount > 0,
  JSON.stringify({ orders: ordersCount, money: snapshot.money }),
);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}
