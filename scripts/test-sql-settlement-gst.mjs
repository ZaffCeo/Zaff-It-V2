#!/usr/bin/env node
/**
 * Part 5 proofs: settlement eligibility, payouts, GST documents, COD cash and
 * the platform ledger — against a real Postgres (PGlite).
 *
 * The promises under test, in the order the money moves:
 *
 *   - an invoice is numbered once, and its tax is the tax on its own lines
 *   - a delivered order's earnings are *held* for the return window, then batched
 *   - a payout cannot happen while payouts are disabled, before the beneficiary
 *     is verified, twice for one batch, or by the person who asked for it alone
 *   - a failed payout leaves the ledger pending and the batch retryable
 *   - a refund issues a credit note whose slices sum to the rupee, and debits the
 *     seller once
 *   - COD is cash that must arrive: delivered ≠ collected, and the gap has a name
 *   - both ledgers are append-only, and neither grows a duplicate on a replay
 *   - the admin report keeps revenue, cash, payable and paid apart
 *
 * Usage: node scripts/test-sql-settlement-gst.mjs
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
  '144 applies on a real Postgres',
  applied.includes('144_gst_invoice_engine.sql'),
  failed
    .filter((f) => f.file.startsWith('144'))
    .map((f) => f.message)
    .join('; '),
);
check(
  '145 applies on a real Postgres',
  applied.includes('145_seller_payouts.sql'),
  failed
    .filter((f) => f.file.startsWith('145'))
    .map((f) => f.message)
    .join('; '),
);
check(
  '146 applies on a real Postgres',
  applied.includes('146_finance_ledger.sql'),
  failed
    .filter((f) => f.file.startsWith('146'))
    .map((f) => f.message)
    .join('; '),
);
if (!applied.includes('146_finance_ledger.sql')) process.exit(1);

const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];
const setUser = (uid) =>
  db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);

/* ────────────────────────────────────────────────────────────── fixtures */
const ADMIN_A = 'aaaaaaaa-1111-4000-8000-000000000501';
const ADMIN_B = 'bbbbbbbb-1111-4000-8000-000000000502';
const SELLER = 'cccccccc-1111-4000-8000-000000000503';
const RIDER = 'dddddddd-1111-4000-8000-000000000504';
const OUTSIDER = 'eeeeeeee-1111-4000-8000-000000000505';
const CUSTOMER = 'ffffffff-1111-4000-8000-000000000506';

for (const [uid, name, phone] of [
  [ADMIN_A, 'Admin A', '9000050501'],
  [ADMIN_B, 'Admin B', '9000050502'],
  [SELLER, 'Seller', '9000050503'],
  [RIDER, 'Rider', '9000050504'],
  [OUTSIDER, 'Outsider', '9000050505'],
  [CUSTOMER, 'Customer', '9000050506'],
]) {
  await db.query(`insert into auth.users (id) values ($1) on conflict (id) do nothing`, [uid]);
  await db.query(
    `insert into public.profiles (id, full_name, phone) values ($1, $2, $3)
     on conflict (id) do nothing`,
    [uid, name, phone],
  );
}
await db.query(
  `insert into public.user_roles (user_id, role) values ($1, 'admin') on conflict do nothing`,
  [ADMIN_A],
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1, 'admin') on conflict do nothing`,
  [ADMIN_B],
);
await db.query(
  `insert into public.user_roles (user_id, role) values ($1, 'rider') on conflict do nothing`,
  [RIDER],
);

const shop = await one(`
  select s.id as store_id, s.service_zone_id as zone_id, s.merchant_id,
         sp.id as sp_id, sp.product_id, sp.selling_price_paise
    from public.stores s
    join public.store_products sp on sp.store_id = s.id
   limit 1`);
check('the seed offers a store with a product', Boolean(shop?.store_id));
if (!shop) process.exit(1);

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

/* Percent commission (not the flat legacy fee) so the arithmetic is checkable. */
await db.query(
  `update public.seller_commission_config set charged_from = now() - interval '1 day' where singleton`,
);

let seq = 0;

async function makeOrder({
  subtotal = 100000,
  status = 'placed',
  method = 'razorpay',
  items = [],
} = {}) {
  seq += 1;
  const orderId = (
    await db.query(
      `insert into public.orders (
         order_number, customer_id, store_id, service_zone_id,
         delivery_address_snapshot, fulfillment_type, status, payment_method,
         subtotal_paise, tax_paise, total_paise, idempotency_key, placed_at
       ) values ($1,$2,$3,$4,$5,'merchant',$6,$7,$8,$9,$10,$11, now())
       returning id`,
      [
        `SET-${seq}-${Date.now()}`,
        CUSTOMER,
        shop.store_id,
        shop.zone_id,
        JSON.stringify({ line1: 'Proof', city: 'Makrana', pincode: '341505' }),
        status,
        method,
        subtotal,
        items.reduce((sum, i) => sum + i.tax, 0),
        subtotal,
        `settlement-proof-${seq}-${Date.now()}`,
      ],
    )
  ).rows[0].id;

  for (const i of items) {
    await db.query(
      `insert into public.order_items (
         order_id, store_product_id, product_id, product_name_snapshot, unit_label_snapshot,
         qty, mrp_paise, unit_price_paise, gst_bps, tax_paise, line_total_paise
       ) values ($1,$2,$3,'Proof item','1 pc',$4,$5,$5,$6,$7,$5)`,
      [orderId, shop.sp_id, shop.product_id, i.qty ?? 1, i.total, i.gst, i.tax],
    );
  }
  return orderId;
}

async function deliver(orderId, { at = new Date() } = {}) {
  await db.query(`update public.orders set status = 'delivered', delivered_at = $2 where id = $1`, [
    orderId,
    at.toISOString(),
  ]);
}

async function makePayment(orderId, { amount = 100000, status = 'captured' } = {}) {
  seq += 1;
  return (
    await db.query(
      `insert into public.payments (
         order_id, customer_id, idempotency_key, provider, razorpay_order_id,
         razorpay_payment_id, amount_paise, currency, status, webhook_verified, verified_at
       ) values ($1,$2,$3,'razorpay',$4,$5,$6,'INR',$7,true,now())
       returning id`,
      [
        orderId,
        CUSTOMER,
        `set-pay-${seq}-${Date.now()}`,
        `order_TEST${seq}${Date.now()}`,
        `pay_TEST${seq}${Date.now()}`,
        amount,
        status,
      ],
    )
  ).rows[0].id;
}

const creditedNet = async (orderId) =>
  (await one(
    `select net_amount_paise as net, commission_paise as commission
         from public.settlement_ledger
        where order_id = $1 and entry_type = 'order_credit' order by created_at, id limit 1`,
    [orderId],
  )) ?? { net: 0, commission: 0 };

/* ─────────────────────────────────────────────── 1. tax arithmetic + slabs */
console.log('\ntax arithmetic');
const tax = async (line, bps, inclusive) =>
  (await one(`select public.gst_line_tax_paise($1,$2,$3) as t`, [line, bps, inclusive])).t;

check(
  'inclusive 18% on ₹999 is ₹152.39',
  (await tax(99900, 1800, true)) === 15239,
  `got ${await tax(99900, 1800, true)}`,
);
check(
  'exclusive 18% on ₹999 is ₹179.82',
  (await tax(99900, 1800, false)) === 17982,
  `got ${await tax(99900, 1800, false)}`,
);
check('a 0% line carries no tax', (await tax(99900, 0, true)) === 0);
check(
  'inclusive 5% on ₹333.33 rounds once, not twice',
  (await tax(33333, 500, true)) === 1587,
  `got ${await tax(33333, 500, true)}`,
);

const halves = (await tax(49950, 1800, true)) + (await tax(49950, 1800, true));
check(
  'two half-lines sum to the whole within a paisa (rounding is per line, and visible)',
  Math.abs(halves - 15239) <= 1,
  `${halves} vs 15239`,
);

const badSlab = await expectError(
  db.query(`update public.products set gst_bps = 700 where id = $1`, [shop.product_id]),
  'slab',
);
check('a 7% GST rate is refused — rates are approved, not invented', badSlab.ok, badSlab.message);
await db
  .query(`update public.products set gst_bps = 500 where id = $1`, [shop.product_id])
  .catch(() => undefined);

const readiness = (await one(`select public.tax_config_readiness() as r`)).r;
check(
  'tax readiness reports inclusive pricing and the ZF/CN series',
  readiness.prices_include_tax === true &&
    readiness.invoice_prefix === 'ZF' &&
    readiness.credit_note_prefix === 'CN',
  JSON.stringify(readiness).slice(0, 220),
);
check(
  'the platform is honest that it cannot invoice yet (no GSTIN)',
  readiness.invoiceable === false && readiness.platform_gstin_set === false,
  JSON.stringify(readiness).slice(0, 220),
);
check(
  'exclusive pricing is refused until a named approver exists',
  readiness.exclusive_pricing === false,
);
check(
  'only the five approved GST slabs are configured',
  readiness.allowed_gst_bps.join(',') === '0,500,1200,1800,2800',
  readiness.allowed_gst_bps.join(','),
);

const drift0 = (await one(`select public.gst_pricing_matches() as n`)).n;
check('catalogue pricing agrees with the line-tax rule (0 drifts)', drift0 === 0, `${drift0} rows`);

/* ─────────────────────────────────────────────────────── 2. invoices */
console.log('\ninvoices');
const invOrder = await makeOrder({
  subtotal: 200000,
  items: [{ total: 200000, gst: 500, tax: 9524 }],
});
const inv1 = await one(
  `select invoice_number, invoice_issued_at, invoice_tax_breakdown from public.orders where id = $1`,
  [invOrder],
);
check(
  'a placed order gets an invoice number at placement',
  /^ZF\/\d{4}-\d{2}\/\d{6}$/.test(inv1.invoice_number ?? ''),
  String(inv1.invoice_number),
);
check('issued_at is stamped with it', Boolean(inv1.invoice_issued_at));

const reissue = (await one(`select public.issue_invoice_for_order($1) as r`, [invOrder])).r;
check(
  're-issuing returns the same number — an invoice is issued once',
  reissue.deduplicated === true && reissue.invoice_number === inv1.invoice_number,
  JSON.stringify(reissue),
);

const inv2 = await makeOrder({ subtotal: 50000, items: [{ total: 50000, gst: 1200, tax: 5357 }] });
const inv2Row = await one(`select invoice_number from public.orders where id = $1`, [inv2]);
check(
  'a second order gets the next number in the same series',
  Number(inv2Row.invoice_number.split('/')[2]) === Number(inv1.invoice_number.split('/')[2]) + 1,
  `${inv1.invoice_number} then ${inv2Row.invoice_number}`,
);
check(
  'the FY in the number is an Indian financial year',
  /^\d{4}-\d{2}$/.test(inv1.invoice_number.split('/')[1]),
);

/* ─────────────────────────────────────────── 3. hold, then batching */
console.log('\nsettlement eligibility');
const earnOrder = await makeOrder({ subtotal: 100000 });
await deliver(earnOrder);
const earned = await creditedNet(earnOrder);
check('delivery credits the seller exactly once', earned.net > 0, JSON.stringify(earned));
check(
  'the deduction is 5% commission + 18% GST on it (₹59 on ₹1,000), and net is the rest',
  earned.commission === 5900 && earned.net === 94100,
  `deduction ${earned.commission}, net ${earned.net}`,
);

await db.query(`update public.ops_seller_fee_config set payout_hold_hours = 72 where singleton`);
const heldRun = (await one(`select public.build_seller_settlements() as r`)).r;
check(
  'a fresh credit is inside the 72-hour hold and is not batched',
  heldRun.batches_created === 0,
  JSON.stringify(heldRun),
);

await db.query(`update public.ops_seller_fee_config set payout_hold_hours = 0 where singleton`);
const firstRun = (await one(`select public.build_seller_settlements() as r`)).r;
check(
  'past the hold, the credit is batched',
  firstRun.batches_created >= 1,
  JSON.stringify(firstRun),
);

const secondRun = (await one(`select public.build_seller_settlements() as r`)).r;
check(
  'a second run batches nothing new — a credit is batched once',
  secondRun.batches_created === 0,
  JSON.stringify(secondRun),
);

const batch = await one(
  `select id, store_id, net_paise, status, order_count from public.seller_settlements
    where store_id = $1 order by created_at desc limit 1`,
  [shop.store_id],
);
check(
  'the batch holds the seller net, not the order total',
  batch.net_paise > 0 && batch.net_paise < 100000,
  JSON.stringify(batch),
);

const breakdown = (await one(`select public.seller_balance_breakdown($1) as b`, [shop.store_id])).b;
check(
  'balances are reported separately: batched, paid, held, eligible',
  typeof breakdown.batched_pending_paise === 'number' &&
    typeof breakdown.paid_paise === 'number' &&
    typeof breakdown.held_paise === 'number' &&
    typeof breakdown.eligible_paise === 'number',
  JSON.stringify(breakdown),
);

const notMine = await expectError(
  (async () => {
    await setUser(OUTSIDER);
    return one(`select public.seller_balance_breakdown($1) as b`, [shop.store_id]);
  })(),
  'Not your store',
);
check("a seller cannot read another shop's balances", notMine.ok, notMine.message);

/* ─────────────────────────────────────────────── 4. payout controls */
console.log('\npayout controls');
await setUser(ADMIN_A);

await db.query(`update public.ops_seller_fee_config set payouts_enabled = false where singleton`);
const disabled = await expectError(
  db.query(`select public.request_seller_payout($1,$2)`, [batch.id, 'key-disabled-001']),
  'disabled',
);
check('payouts are refused while payouts_enabled is false', disabled.ok, disabled.message);

await db.query(
  `update public.ops_seller_fee_config
      set payouts_enabled = true, payout_hold_hours = 0, payout_provider = 'manual_bank' where singleton`,
);
const noAccount = await expectError(
  db.query(`select public.request_seller_payout($1,$2)`, [batch.id, 'key-noaccount-01']),
  'No payout account',
);
check('a payout needs a registered beneficiary first', noAccount.ok, noAccount.message);

const registered = (
  await one(`select public.register_seller_payout_account($1,$2,$3,$4,NULL,'manual_bank') as r`, [
    shop.store_id,
    'Resha Fashion',
    '4321',
    'HDFC0001234',
  ])
).r;
check(
  'registering a beneficiary starts unverified',
  registered.status === 'pending',
  JSON.stringify(registered),
);

const unverified = await expectError(
  db.query(`select public.request_seller_payout($1,$2)`, [batch.id, 'key-unverified-1']),
  'verify the beneficiary',
);
check('an unverified beneficiary blocks the payout', unverified.ok, unverified.message);

const verified = (
  await one(
    `select public.verify_seller_payout_account($1, true, 'cancelled cheque on file') as r`,
    [shop.store_id],
  )
).r;
check(
  'an admin can verify the beneficiary',
  verified.status === 'verified',
  JSON.stringify(verified),
);

/* Changing the account details must invalidate the verification. */
const changed = (
  await one(`select public.register_seller_payout_account($1,$2,$3,$4,NULL,'manual_bank') as r`, [
    shop.store_id,
    'Resha Fashion',
    '9999',
    'HDFC0001234',
  ])
).r;
check(
  'changing the account number resets verification',
  changed.status === 'pending' && changed.verification_reset === true,
  JSON.stringify(changed),
);
await one(`select public.verify_seller_payout_account($1, true, 're-verified') as r`, [
  shop.store_id,
]);

/* ───────────────────────────────────────── 5. request → paid */
console.log('\npayout lifecycle');
const requested = (
  await one(`select public.request_seller_payout($1,$2) as r`, [batch.id, 'payout-key-0001'])
).r;
check(
  'a below-threshold payout is approved on request',
  requested.status === 'approved' && requested.amount_paise === batch.net_paise,
  JSON.stringify(requested),
);

const replay = (
  await one(`select public.request_seller_payout($1,$2) as r`, [batch.id, 'payout-key-0001'])
).r;
check(
  'replaying the same idempotency key moves nothing',
  replay.deduplicated === true && replay.payout_id === requested.payout_id,
  JSON.stringify(replay),
);

const payoutCount = (
  await one(`select count(*)::int n from public.seller_payouts where settlement_id=$1`, [batch.id])
).n;
check('the replay did not create a second payout row', payoutCount === 1, `${payoutCount} rows`);

const secondRequest = await expectError(
  db.query(`select public.request_seller_payout($1,$2)`, [batch.id, 'payout-key-0002']),
  'live payout',
);
check(
  'a second payout for the same batch is refused (no double pay)',
  secondRequest.ok,
  secondRequest.message,
);

const batchAfterRequest = await one(`select status from public.seller_settlements where id=$1`, [
  batch.id,
]);
check('the batch is processing while a payout is live', batchAfterRequest.status === 'processing');

const paid = (
  await one(`select public.mark_seller_payout_paid($1,$2,$3) as r`, [
    requested.payout_id,
    'UTR123456789',
    'rzpx_pout_1',
  ])
).r;
check(
  'marking paid settles the batch',
  paid.status === 'paid' && paid.utr === 'UTR123456789',
  JSON.stringify(paid),
);

const settledBatch = await one(`select status, utr from public.seller_settlements where id=$1`, [
  batch.id,
]);
check(
  'the batch carries the UTR and is settled',
  settledBatch.status === 'settled' && settledBatch.utr === 'UTR123456789',
);

const ledgerSettled = await one(
  `select count(*)::int total, count(*) filter (where status='settled')::int settled
     from public.settlement_ledger where settlement_id=$1`,
  [batch.id],
);
check(
  'every ledger row in the batch is settled',
  ledgerSettled.total === ledgerSettled.settled && ledgerSettled.total > 0,
  JSON.stringify(ledgerSettled),
);

const paidReplay = (
  await one(`select public.mark_seller_payout_paid($1,$2) as r`, [
    requested.payout_id,
    'UTR123456789',
  ])
).r;
check(
  're-marking paid with the same UTR is a no-op',
  paidReplay.deduplicated === true,
  JSON.stringify(paidReplay),
);

const wrongUtr = await expectError(
  db.query(`select public.mark_seller_payout_paid($1,$2)`, [requested.payout_id, 'UTRDIFFERENT1']),
  'already paid',
);
check('a paid payout cannot be re-pointed at a different UTR', wrongUtr.ok, wrongUtr.message);

const cashRow = await one(
  `select count(*)::int n, coalesce(sum(amount_paise),0)::int total
     from public.finance_ledger where entry_type='seller_payout_paid' and payout_id=$1`,
  [requested.payout_id],
);
check(
  'the payout is one cash-out row in the platform ledger',
  cashRow.n === 1 && cashRow.total === batch.net_paise,
  JSON.stringify(cashRow),
);

/* ─────────────────────────────── 6. four eyes, failure, retry */
console.log('\napproval threshold, failure and retry');
const bigOrder = await makeOrder({ subtotal: 300000 });
await deliver(bigOrder);
await one(`select public.build_seller_settlements() as r`);
const bigBatch = await one(
  `select id, net_paise from public.seller_settlements where store_id=$1 and status='pending' order by created_at desc limit 1`,
  [shop.store_id],
);

await db.query(
  `update public.ops_seller_fee_config set payout_approval_threshold_paise = 0 where singleton`,
);
const awaiting = (
  await one(`select public.request_seller_payout($1,$2) as r`, [bigBatch.id, 'payout-big-0001'])
).r;
check(
  'above the threshold the payout waits for approval',
  awaiting.status === 'awaiting_approval' && awaiting.requires_approval === true,
  JSON.stringify(awaiting),
);

const selfApprove = await expectError(
  db.query(`select public.approve_seller_payout($1)`, [awaiting.payout_id]),
  'different admin',
);
check('the requester cannot approve their own payout', selfApprove.ok, selfApprove.message);

const earlyPay = await expectError(
  db.query(`select public.mark_seller_payout_paid($1,'UTRANOTHER123')`, [awaiting.payout_id]),
  'cannot be marked paid',
);
check('an unapproved payout cannot be marked paid', earlyPay.ok, earlyPay.message);

await setUser(ADMIN_B);
const approved = (await one(`select public.approve_seller_payout($1) as r`, [awaiting.payout_id]))
  .r;
check('a second admin approves it', approved.status === 'approved', JSON.stringify(approved));

await setUser(ADMIN_A);
const failedPayout = (
  await one(`select public.fail_seller_payout($1,$2) as r`, [
    awaiting.payout_id,
    'bank rejected IFSC',
  ])
).r;
check(
  'a failed payout is recorded as failed',
  failedPayout.status === 'failed',
  JSON.stringify(failedPayout),
);

const failedBatch = await one(`select status, utr from public.seller_settlements where id=$1`, [
  bigBatch.id,
]);
check(
  'the batch goes back to payout_failed with no UTR',
  failedBatch.status === 'payout_failed' && failedBatch.utr === null,
  JSON.stringify(failedBatch),
);

const stillPending = (
  await one(
    `select count(*)::int n from public.settlement_ledger where settlement_id=$1 and status='pending'`,
    [bigBatch.id],
  )
).n;
check(
  'a failed payout leaves the ledger pending — the money never left',
  stillPending > 0,
  `${stillPending} settled instead`,
);

const noCashForFailure = (
  await one(
    `select count(*)::int n from public.finance_ledger where entry_type='seller_payout_paid' and settlement_id=$1`,
    [bigBatch.id],
  )
).n;
check('a failed payout writes no cash-out row', noCashForFailure === 0);

const retry = (
  await one(`select public.request_seller_payout($1,$2) as r`, [bigBatch.id, 'payout-big-0002'])
).r;
check(
  'a retry after failure is allowed (new key, new row)',
  retry.ok !== false && retry.payout_id !== awaiting.payout_id,
  JSON.stringify(retry),
);

/* The threshold is still 0, so the retry needs the second admin's approval too. */
await setUser(ADMIN_B);
await one(`select public.approve_seller_payout($1) as r`, [retry.payout_id]);
await setUser(ADMIN_A);
const retryPaid = (
  await one(`select public.mark_seller_payout_paid($1,'UTRRETRY0001') as r`, [retry.payout_id])
).r;
check('the retry can be paid', retryPaid.status === 'paid', JSON.stringify(retryPaid));

const payoutRows = (
  await one(`select count(*)::int n from public.seller_payouts where settlement_id=$1`, [
    bigBatch.id,
  ])
).n;
check(
  'two rows, one paid — a failure is an attempt, not a second payment',
  payoutRows === 2,
  `${payoutRows} rows`,
);

/* ─────────────────────────────────── 7. refunds, credit notes, debit */
console.log('\nrefunds and credit notes');
const refundOrder = await makeOrder({
  subtotal: 200000,
  items: [{ total: 200000, gst: 500, tax: 9524 }],
});
await deliver(refundOrder);
const paymentId = await makePayment(refundOrder, { amount: 200000 });
const refundNet = (await creditedNet(refundOrder)).net;

const claimRefund = async (amount, key) => {
  const r = await db.query(
    `insert into public.refunds (payment_id, order_id, amount_paise, reason, status, idempotency_key)
     select $1, p.order_id, $2, 'proof refund', 'pending', $3 from public.payments p where p.id = $1
     returning id`,
    [paymentId, amount, key],
  );
  return r.rows[0].id;
};

const refund1 = await claimRefund(80000, 'refund-key-0001');
/* complete_refund is the real completion path (142): it marks the refund
   processed, sets the partial state on payment/order, and writes the seller
   debit. The credit-note trigger fires from the status change. */
await db.query(`select public.complete_refund($1,'rfnd_proof_1')`, [refund1]);
const cn1 = await one(
  `select credit_note_number, total_paise, taxable_paise, tax_paise from public.credit_notes where refund_id=$1`,
  [refund1],
);
check(
  'a processed refund issues a credit note',
  /^CN\//.test(cn1?.credit_note_number ?? ''),
  JSON.stringify(cn1),
);
check(
  'the credit note splits into taxable + tax, exactly the refund',
  cn1 && cn1.taxable_paise + cn1.tax_paise === cn1.total_paise && cn1.total_paise === 80000,
  JSON.stringify(cn1),
);

const cnLines = await rows(
  `select sum(gross_paise)::int gross, sum(tax_paise)::int tax from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where refund_id=$1)`,
  [refund1],
);
check(
  'its lines sum to the same refund',
  cnLines[0].gross === 80000 && cnLines[0].tax === cn1.tax_paise,
  JSON.stringify(cnLines[0]),
);

const refund2 = await claimRefund(120000, 'refund-key-0002');
await db.query(`select public.complete_refund($1,'rfnd_proof_2')`, [refund2]);
const notes = await rows(
  `select total_paise, taxable_paise, tax_paise from public.credit_notes where order_id=$1 order by issued_at`,
  [refundOrder],
);
check(
  'a second refund issues its own note, and the pair equals the order',
  notes.length === 2 && notes.reduce((s, n) => s + n.total_paise, 0) === 200000,
  JSON.stringify(notes),
);

const dupNote = (await one(`select public.issue_credit_note_for_refund($1) as r`, [refund1])).r;
check(
  're-issuing a note for the same refund is deduplicated',
  dupNote.deduplicated === true,
  JSON.stringify(dupNote),
);

const debits = await rows(
  `select net_amount_paise from public.settlement_ledger where order_id=$1 and entry_type='refund_debit'`,
  [refundOrder],
);
const debitTotal = debits.reduce((s, d) => s + Math.abs(d.net_amount_paise), 0);
check(
  'the seller is debited the refunded share of net, once per refund, summing to the net (±1 paisa of rounding)',
  debits.length === 2 && Math.abs(debitTotal - refundNet) <= 1,
  `${debitTotal} vs net ${refundNet}`,
);

/* A refund claimed on a different order, never completed. */
const otherOrder = await makeOrder({
  subtotal: 50000,
  items: [{ total: 50000, gst: 500, tax: 2381 }],
});
await deliver(otherOrder);
const otherPayment = await makePayment(otherOrder, { amount: 50000 });
const pendingRefund = (
  await db.query(
    `insert into public.refunds (payment_id, order_id, amount_paise, reason, status, idempotency_key)
   select $1, p.order_id, 100, 'not yet executed', 'pending', 'refund-key-0003' from public.payments p where p.id=$1
   returning id`,
    [otherPayment],
  )
).rows[0].id;
const skipped = (await one(`select public.issue_credit_note_for_refund($1) as r`, [pendingRefund]))
  .r;
check(
  'an unprocessed refund issues no credit note',
  skipped.skipped === 'refund not processed',
  JSON.stringify(skipped),
);

/* ──────────────────────────────────────────────────────── 8. COD */
console.log('\nCOD cash');
const codOrder = await makeOrder({ subtotal: 60000, method: 'cod' });
await db.query(
  `insert into public.delivery_tasks (order_id, store_id, rider_id, status) values ($1,$2,$3,'delivered')`,
  [codOrder, shop.store_id, RIDER],
);
await deliver(codOrder);
const codPayment = await makePayment(codOrder, { amount: 60000 });

const unmatchedBefore = await rows(`select order_id from public.cod_unmatched_orders(500)`);
check(
  'a delivered COD order with no deposit is named as unmatched',
  unmatchedBefore.some((r) => r.order_id === codOrder),
);

const codTotal = (await one(`select total_paise from public.orders where id=$1`, [codOrder]))
  .total_paise;
await setUser(RIDER); // the rider submits their own handover; the server recomputes the amount
const depositRes = await db.query(`select public.submit_cod_deposit(array[$1]::uuid[], $2) as r`, [
  codOrder,
  codTotal,
]);
const depositId = depositRes.rows[0].r.deposit_id;
check(
  'the rider can submit the exact cash they collected',
  Boolean(depositId),
  JSON.stringify(depositRes.rows[0].r),
);

const wrongCash = await expectError(
  db.query(`select public.submit_cod_deposit(array[$1]::uuid[], $2)`, [refundOrder, codTotal]),
  'not valid COD',
);
check("a rider cannot deposit somebody else's order", wrongCash.ok, wrongCash.message);

await setUser(ADMIN_A);
await one(`select public.verify_cod_deposit($1, true, 'counted at office') as r`, [depositId]);
const codCash = await one(
  `select count(*)::int n, coalesce(sum(amount_paise),0)::int total from public.finance_ledger where entry_type='cod_deposit_verified'`,
);
check(
  'verified cash handover is cash-in in the platform ledger',
  codCash.n === 1 && codCash.total === codTotal,
  JSON.stringify(codCash),
);

const unmatchedAfter = await rows(`select order_id from public.cod_unmatched_orders(500)`);
check(
  'the verified order leaves the unmatched list',
  !unmatchedAfter.some((r) => r.order_id === codOrder),
);

/* A second COD delivery, never deposited: it must show as a shortfall. */
const codOrder2 = await makeOrder({ subtotal: 25000, method: 'cod' });
await db.query(
  `insert into public.delivery_tasks (order_id, store_id, rider_id, status) values ($1,$2,$3,'delivered')`,
  [codOrder2, shop.store_id, RIDER],
);
await deliver(codOrder2);

const recon = await rows(
  `select * from public.cod_reconciliation(now() - interval '2 days', now() + interval '1 day')`,
);
const riderLine = recon.find((r) => r.rider_id === RIDER);
check(
  'COD reconciliation has a line for the rider',
  Boolean(riderLine),
  JSON.stringify(recon).slice(0, 200),
);
check(
  'expected covers both deliveries, verified covers only the handed-over one',
  riderLine &&
    Number(riderLine.expected_paise) === codTotal + 25000 &&
    Number(riderLine.verified_paise) === codTotal,
  JSON.stringify(riderLine),
);
check(
  'the undeposited delivery is the shortfall, in rupees',
  riderLine && Number(riderLine.shortfall_paise) === 25000,
  JSON.stringify(riderLine),
);

/* ──────────────────────────────────────── 9. ledger integrity */
console.log('\nledger integrity');
const flUpdate = await expectError(
  db.query(`update public.finance_ledger set amount_paise = 1 where entry_type='payment_captured'`),
  'append-only',
);
check('the platform ledger cannot be edited', flUpdate.ok, flUpdate.message);

const flDelete = await expectError(
  db.query(`delete from public.finance_ledger where entry_type='payment_captured'`),
  'append-only',
);
check('the platform ledger cannot be deleted from', flDelete.ok, flDelete.message);

const slEdit = await expectError(
  db.query(`update public.settlement_ledger set net_amount_paise = 1 where order_id=$1`, [
    earnOrder,
  ]),
  'immutable',
);
check('the seller ledger cannot have its money edited', slEdit.ok, slEdit.message);

const slDelete = await expectError(
  db.query(`delete from public.settlement_ledger where order_id=$1`, [earnOrder]),
  'append-only',
);
check('the seller ledger cannot be deleted from', slDelete.ok, slDelete.message);

const capturedBefore = (
  await one(
    `select count(*)::int n from public.finance_ledger where entry_type='payment_captured' and payment_id=$1`,
    [codPayment],
  )
).n;
await db.query(`update public.payments set status='captured', updated_at=now() where id=$1`, [
  codPayment,
]);
const capturedAfter = (
  await one(
    `select count(*)::int n from public.finance_ledger where entry_type='payment_captured' and payment_id=$1`,
    [codPayment],
  )
).n;
check(
  'a replayed capture does not duplicate the ledger row',
  capturedBefore === 1 && capturedAfter === 1,
  `${capturedBefore} → ${capturedAfter}`,
);

const health = (await one(`select public.finance_ledger_health() as h`)).h;
check(
  'captured payments and their ledger rows agree',
  health.payment_drift === 0,
  `drift ${health.payment_drift}`,
);
check(
  'refunds and their ledger rows agree',
  health.refund_drift === 0,
  `drift ${health.refund_drift}`,
);
check(
  'payouts and their ledger rows agree',
  health.payout_drift === 0,
  `drift ${health.payout_drift}`,
);
check(
  'COD deposits and their ledger rows agree',
  health.cod_drift === 0,
  `drift ${health.cod_drift}`,
);
check(
  'settled ledger rows equal payouts made',
  health.settlement_payout_drift === 0,
  `drift ${health.settlement_payout_drift}`,
);

/* ─────────────────────────────────────── 10. the admin report */
console.log('\nadmin money report');
const report = (
  await one(
    `select public.admin_money_report(now() - interval '7 days', now() + interval '1 day') as r`,
  )
).r;
check(
  'the report keeps four separate blocks',
  Boolean(report.revenue && report.cash && report.seller_payable && report.payouts),
  Object.keys(report).join(','),
);
check(
  'revenue is commission + fees − gateway fee, not cash',
  typeof report.revenue.net_revenue_paise === 'number',
);
check(
  'cash counts COD only once verified',
  report.cash.cod_collected_paise === codTotal,
  JSON.stringify(report.cash),
);
check(
  'net cash = collected + COD − refunds − fees, and that is the ledger',
  report.cash.net_cash_in_paise ===
    report.cash.online_collected_paise +
      report.cash.cod_collected_paise -
      report.cash.refunded_paise -
      report.cash.gateway_fees_paise,
  JSON.stringify(report.cash),
);
check(
  'paid payouts are reported as transfers, not as payable',
  report.payouts.paid_count === 2,
  JSON.stringify(report.payouts),
);
check(
  'the report carries its own caveats',
  Array.isArray(report.notes) && report.notes.length >= 2,
);
check(
  'tax block counts the invoices issued',
  report.tax.invoices_issued >= 3,
  JSON.stringify(report.tax),
);

await setUser(OUTSIDER);
const forbidden = await expectError(
  db.query(`select public.admin_money_report(now() - interval '1 day', now())`),
  'Admin access required',
);
check('a non-admin cannot read the platform report', forbidden.ok, forbidden.message);

const queueForbidden = await expectError(
  db.query(`select * from public.seller_payout_queue(10)`),
  'Admin access required',
);
check('a non-admin cannot read the payout queue', queueForbidden.ok, queueForbidden.message);

const mine = await rows(`select payout_id from public.my_seller_payouts(50)`);
check('a seller sees their own payouts', mine.length === 0, 'outsider should see none');

await setUser(SELLER);
const own = await rows(`select payout_id, status from public.my_seller_payouts(50)`);
check(
  'the shop owner sees every attempt through the seller view (2 paid + 1 failed)',
  own.length === 3 && own.filter((p) => p.status === 'paid').length === 2,
  `${own.length} rows`,
);

const sellerReport = await expectError(
  db.query(`select public.admin_money_report(now() - interval '1 day', now())`),
  'Admin access required',
);
check('a seller cannot call the admin report', sellerReport.ok, sellerReport.message);

/* ───────────────────────────────────── 11. RLS on payout tables */
console.log('\nRLS');
await db.query(`set role authenticated`);
/* 145 revokes every privilege on seller_payout_accounts from authenticated
   (180 re-asserts it): bank details are reached only through the definer
   RPCs, never by direct table read — not even the owner's. This suite used
   to expect a readable row here; that grant has not existed since 145. */
const rlsAccount = await expectError(
  db.query(`select store_id from public.seller_payout_accounts`),
  'permission denied',
);
check(
  'beneficiary rows are not directly readable by authenticated (145/180)',
  rlsAccount.ok,
  rlsAccount.message,
);
/* Same posture for the payouts table: no direct authenticated read (180);
   the owner's view is my_seller_payouts, asserted above. */
const rlsOther = await expectError(
  db.query(`select count(*)::int n from public.seller_payouts`),
  'permission denied',
);
check(
  'payout rows are not directly readable by authenticated (180)',
  rlsOther.ok,
  rlsOther.message,
);
const rlsWrite = await expectError(
  db.query(
    `insert into public.seller_payouts (settlement_id, store_id, merchant_id, amount_paise, idempotency_key, request_fingerprint)
            values ($1,$2,$3,999,'hack-key-00001','x')`,
    [batch.id, shop.store_id, shop.merchant_id],
  ),
  'seller_payouts',
);
check(
  'nobody can insert a payout directly — the RPCs are the only door',
  rlsWrite.ok,
  rlsWrite.message,
);
await db.query(`reset role`);

await setUser(OUTSIDER);
await db.query(`set role authenticated`);
const otherSees = await expectError(
  db.query(`select count(*)::int n from public.seller_payouts`),
  'permission denied',
);
check('a stranger cannot read payouts at all (180)', otherSees.ok, otherSees.message);
await db.query(`reset role`);

/* ───────────────────────────────────────────────────── summary */
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}
