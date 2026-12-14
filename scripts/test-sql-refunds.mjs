#!/usr/bin/env node
/**
 * The refund-engine proofs, against a real Postgres (PGlite).
 *
 * Razorpay refunds are not idempotent, and a partial refund is a normal
 * outcome (one damaged item in a three-item order). The engine's promise:
 *
 *   - a payment can never be refunded for more than was captured, by any caller
 *   - a partial refund is a state of its own, not "refunded"
 *   - a full refund is still a full refund (order + payment agree)
 *   - a replay of the same refund moves nothing and records nothing twice
 *   - a failed refund gives the balance back
 *   - a cancellation after a partial return refund claims only the remainder
 *   - the seller is debited the refunded share, once per share, never twice
 *
 * Usage: node scripts/test-sql-refunds.mjs (or `npm run test:sql`)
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

async function expectOk(promise) {
  try {
    await promise;
    return { ok: true, message: '' };
  } catch (error) {
    return { ok: false, message: String(error?.message ?? error) };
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

const has142 = applied.includes('142_partial_refunds_and_balance_guard.sql');
check(
  '142 applies on a real Postgres',
  has142,
  failed
    .filter((f) => f.file.startsWith('142'))
    .map((f) => f.message)
    .join('; '),
);
if (!has142) process.exit(1);

/* --------------------------------------------------------------- fixtures */
const CUSTOMER = '33333333-3333-4333-8333-333333333333';
try {
  await db.query(`insert into auth.users (id) values ($1)`, [CUSTOMER]);
} catch {
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [
    CUSTOMER,
    `${CUSTOMER}@zaff.test`,
  ]);
}
await db.query(
  `insert into public.profiles (id, full_name, phone) values ($1, 'Refund Proof', '9000000003')
   on conflict (id) do nothing`,
  [CUSTOMER],
);

const shopRow = (
  await db.query(
    `select id as store_id, service_zone_id as zone_id, merchant_id from public.stores limit 1`,
  )
).rows[0];
check('the seed offers a store', Boolean(shopRow));
if (!shopRow) process.exit(1);

/*
 * The refund suite writes orders directly (no cart, no reservation), so the
 * only thing standing between the fixture and the insert is the service-hours
 * guard. Open the store for the whole day, like a shop that never closes —
 * scheduling is proved elsewhere.
 */
await db.query(
  `update public.stores
      set is_open = true, is_active = true, opens_at = '00:00:00', closes_at = '23:59:59'
    where id = $1`,
  [shopRow.store_id],
);
await db.query(
  `update public.service_zones
      set is_active = true,
          service_open_time = '00:00:00',
          service_close_time = '23:59:59'
    where id = $1`,
  [shopRow.zone_id],
);

let seq = 0;
/** A prepaid order. Written directly: refunds never touch inventory, so no
 *  reservation ledger is involved (that is what the checkout suite proves). */
async function makeOrder({ status = 'delivered', total = 50000 } = {}) {
  seq += 1;
  const r = await db.query(
    `insert into public.orders (
       order_number, customer_id, store_id, service_zone_id,
       delivery_address_snapshot, fulfillment_type, status, payment_method,
       subtotal_paise, tax_paise, total_paise, idempotency_key, placed_at
     ) values ($1,$2,$3,$4,$5,'merchant',$6,'razorpay',$7,0,$7,$8, now())
     returning id`,
    [
      `REF-${seq}-${Date.now()}`,
      CUSTOMER,
      shopRow.store_id,
      shopRow.zone_id,
      JSON.stringify({ line1: 'Proof', city: 'Makrana', pincode: '341505' }),
      status,
      total,
      `refund-proof-${seq}-${Date.now()}`,
    ],
  );
  return r.rows[0].id;
}

async function makePayment(orderId, { amount = 50000, status = 'captured', paymentId } = {}) {
  seq += 1;
  const r = await db.query(
    `insert into public.payments (
       order_id, customer_id, idempotency_key, provider,
       razorpay_order_id, razorpay_payment_id, amount_paise, currency, status,
       webhook_verified, verified_at
     ) values ($1,$2,$3,'razorpay',$4,$5,$6,'INR',$7,true,now())
     returning id`,
    [
      orderId,
      CUSTOMER,
      `refund-pay-${seq}-${Date.now()}`,
      `order_TEST${seq}${Date.now()}`,
      paymentId ?? `pay_TEST${seq}${Date.now()}`,
      amount,
      status,
    ],
  );
  return r.rows[0].id;
}

/**
 * A delivered order credits the seller automatically (`trg_seller_earnings`,
 * 134): order_credit.net = subtotal − commission. A reversal is a share of that
 * net, so the proof reads the row the trigger wrote instead of inventing one.
 */
const creditedNet = async (orderId) =>
  (
    await db.query(
      `select net_amount_paise as paise from public.settlement_ledger
        where order_id = $1 and entry_type = 'order_credit'
        order by created_at, id limit 1`,
      [orderId],
    )
  ).rows[0]?.paise ?? 0;
const shareOfNet = (net, part, whole) => Math.round((net * part) / whole);

const claimedRefund = async (paymentId, amount, key) => {
  const r = await db.query(
    `insert into public.refunds (payment_id, order_id, amount_paise, reason, status, idempotency_key)
     select $1, p.order_id, $2, 'proof refund', 'pending', $3
       from public.payments p where p.id = $1
     returning id`,
    [paymentId, amount, key],
  );
  return r.rows[0]?.id;
};

const paymentRow = async (id) =>
  (await db.query(`select status, amount_paise from public.payments where id = $1`, [id])).rows[0];
const orderRow = async (id) =>
  (await db.query(`select status, payment_state from public.orders where id = $1`, [id])).rows[0];
const refundable = async (id) =>
  (await db.query(`select public.payment_refundable_paise($1) as paise`, [id])).rows[0].paise;
const debitTotal = async (orderId) =>
  (
    await db.query(
      `select coalesce(sum(-net_amount_paise), 0)::int as paise
         from public.settlement_ledger
        where order_id = $1 and entry_type = 'refund_debit' and status <> 'reversed'`,
      [orderId],
    )
  ).rows[0].paise;

/* ------------------------------------------------- the vocabulary exists */
{
  const orderId = await makeOrder({ status: 'delivered', total: 50000 });
  const payId = await makePayment(orderId);
  const ok = await expectOk(
    db.query(`update public.payments set status = 'partially_refunded' where id = $1`, [payId]),
  );
  check('payments.status accepts partially_refunded', ok.ok, ok.message);

  const os = await expectOk(
    db.query(`update public.orders set payment_state = 'partially_refunded' where id = $1`, [
      orderId,
    ]),
  );
  check('orders.payment_state accepts partially_refunded', os.ok, os.message);

  const bad = await expectError(
    db.query(`update public.payments set status = 'half_refunded' where id = $1`, [payId]),
    'payments_status_check',
  );
  check('an invented payment status is still refused', bad.ok, bad.message);

  await db.query(`update public.payments set status = 'captured' where id = $1`, [payId]);
}

/* --------------------------------------------------------- the balance */
{
  const orderId = await makeOrder();
  const payId = await makePayment(orderId, { amount: 50000 });

  check('a captured payment is fully refundable', (await refundable(payId)) === 50000);

  const first = await claimedRefund(payId, 30000, 'ret_proof_a');
  check('a 60% partial refund can be claimed', Boolean(first));
  check('a pending claim reduces the refundable balance', (await refundable(payId)) === 20000);

  const over = await expectError(
    claimedRefund(payId, 25000, 'ret_proof_b'),
    'exceed the captured payment',
  );
  check('a claim above the remaining balance is refused', over.ok, over.message);

  const exact = await claimedRefund(payId, 20000, 'ret_proof_c');
  check('a claim of exactly the remaining balance is allowed', Boolean(exact));

  const oneMore = await expectError(
    claimedRefund(payId, 1, 'ret_proof_d'),
    'exceed the captured payment',
  );
  check('nothing can be claimed past 100% of the payment', oneMore.ok, oneMore.message);

  // Raising an existing claim's amount is guarded too.
  const raise = await expectError(
    db.query(`update public.refunds set amount_paise = 40000 where id = $1`, [first]),
    'exceed the captured payment',
  );
  check('raising a claim above the balance is refused', raise.ok, raise.message);
}

/* ------------------------------------- a partial refund is its own state */
{
  const orderId = await makeOrder({ status: 'delivered' });
  const payId = await makePayment(orderId, { amount: 50000 });
  const net = await creditedNet(orderId);
  check('the delivered order credited the seller', net > 0, `net ${net}`);

  const refundId = await claimedRefund(payId, 20000, 'ret_proof_partial');

  const done = (
    await db.query(`select public.complete_refund($1, 'rfnd_TESTPARTIAL') as result`, [refundId])
  ).rows[0].result;

  check(
    'the completion reports a partial refund',
    done.payment_status === 'partially_refunded',
    JSON.stringify(done),
  );
  check(
    'a partial refund leaves the order fulfilled',
    (await orderRow(orderId)).status === 'delivered',
  );
  check(
    'a partial refund shows up on the order as partial',
    (await orderRow(orderId)).payment_state === 'partially_refunded',
  );
  check(
    'the payment row says partially refunded',
    (await paymentRow(payId)).status === 'partially_refunded',
  );
  check('the remainder is known', done.remaining_paise === 30000, JSON.stringify(done));
  check('the refunded total is known', done.refunded_paise === 20000, JSON.stringify(done));

  /* the seller owes the refunded share of their net (net × 20000/50000) */
  const expectedFirst = shareOfNet(net, 20000, 50000);
  check(
    'the seller is debited the refunded share',
    (await debitTotal(orderId)) === expectedFirst,
    `debit ${await debitTotal(orderId)}, expected ${expectedFirst}`,
  );

  /* replay: same refund, processed again */
  const again = (
    await db.query(`select public.complete_refund($1, 'rfnd_TESTPARTIAL') as result`, [refundId])
  ).rows[0].result;
  check(
    'a replayed completion is deduplicated',
    again.deduplicated === true,
    JSON.stringify(again),
  );
  check('a replay moves no additional balance', (await refundable(payId)) === 30000);
  check(
    'a replay does not debit the seller twice',
    (await debitTotal(orderId)) === expectedFirst,
    `debit ${await debitTotal(orderId)}`,
  );

  const refundRows = await db.query(
    `select count(*)::int as n from public.refunds where payment_id = $1`,
    [payId],
  );
  check('a replay creates no second refund row', refundRows.rows[0].n === 1);

  /* second partial brings the payment to fully refunded */
  const second = await claimedRefund(payId, 30000, 'ret_proof_partial_2');
  const final = (
    await db.query(`select public.complete_refund($1, 'rfnd_TESTSECOND') as result`, [second])
  ).rows[0].result;
  check(
    'the final partial completes the refund',
    final.payment_status === 'refunded',
    JSON.stringify(final),
  );
  check(
    'a fully refunded order is marked refunded',
    (await orderRow(orderId)).status === 'refunded',
  );
  check(
    'a fully refunded order says so on payment_state',
    (await orderRow(orderId)).payment_state === 'refunded',
  );
  check(
    'the seller is debited the whole net',
    (await debitTotal(orderId)) === net,
    `debit ${await debitTotal(orderId)}, net ${net}`,
  );
  check('nothing is refundable after a full refund', (await refundable(payId)) === 0);

  const afterFull = await expectError(
    claimedRefund(payId, 100, 'ret_proof_after'),
    'exceed the captured payment',
  );
  check('a refund after a full refund is refused', afterFull.ok, afterFull.message);
}

/* ------------------------------------------- a failed refund returns money */
{
  const orderId = await makeOrder();
  const payId = await makePayment(orderId, { amount: 30000 });
  const refundId = await claimedRefund(payId, 10000, 'ret_proof_fail');
  check('a pending claim holds the balance', (await refundable(payId)) === 20000);

  await db.query(`update public.refunds set status = 'failed' where id = $1`, [refundId]);
  check('a failed refund gives the balance back', (await refundable(payId)) === 30000);

  const retry = await claimedRefund(payId, 10000, 'ret_proof_fail_retry');
  check('the same amount can be claimed again after a failure', Boolean(retry));
}

/* ------------------------------- cancellation claims only the remainder */
{
  const orderId = await makeOrder({ status: 'refund_pending' });
  const payId = await makePayment(orderId, { amount: 40000 });

  const part = await claimedRefund(payId, 10000, 'ret_proof_before_cancel');
  await db.query(`select public.complete_refund($1, 'rfnd_TESTBEFORECANCEL')`, [part]);
  check('the order still has a balance to refund', (await refundable(payId)) === 30000);

  const claim = (await db.query(`select public.claim_order_refund($1) as result`, [orderId]))
    .rows[0].result;
  check(
    'cancellation claims the remaining balance, not the original amount',
    claim.amount_paise === 30000,
    JSON.stringify(claim),
  );
  check(
    'the cancellation claim uses the ord_ key',
    (
      await db.query(`select 1 from public.refunds where id = $1 and idempotency_key = $2`, [
        claim.refund_id,
        `ord_${orderId}`,
      ])
    ).rows.length === 1,
  );

  const done = (
    await db.query(`select public.complete_refund($1, 'rfnd_TESTCANCEL') as result`, [
      claim.refund_id,
    ])
  ).rows[0].result;
  check(
    'cancellation closes the order after the remainder',
    done.payment_status === 'refunded',
    JSON.stringify(done),
  );
  check('the cancelled order ends refunded', (await orderRow(orderId)).status === 'refunded');

  const twice = (await db.query(`select public.claim_order_refund($1) as result`, [orderId]))
    .rows[0].result;
  check(
    'a second cancellation claim is deduplicated',
    twice.deduplicated === true,
    JSON.stringify(twice),
  );
  check(
    'the deduplicated claim still points at the same refund row',
    twice.refund_id === claim.refund_id,
  );
}

/* ------------------------------------ a fully refunded order cannot re-claim */
{
  const orderId = await makeOrder({ status: 'refund_pending' });
  const payId = await makePayment(orderId, { amount: 15000 });
  const refundId = await claimedRefund(payId, 15000, 'ret_proof_full_first');
  await db.query(`select public.complete_refund($1, 'rfnd_TESTFULLFIRST')`, [refundId]);

  const claim = await expectError(
    db.query(`select public.claim_order_refund($1)`, [orderId]),
    'not refund_pending',
  );
  check('a fully refunded order cannot be claimed for a second refund', claim.ok, claim.message);
  const balance = await refundable(payId);
  check('and there is no balance left to claim', balance === 0, `balance ${balance}`);
}

/* ------------------------------------------------ money is never invented */
{
  const orderId = await makeOrder();
  const payId = await makePayment(orderId, { amount: 5000, status: 'failed' });
  check('a failed payment has nothing to refund', (await refundable(payId)) === 0);
  const claim = await expectError(
    claimedRefund(payId, 100, 'ret_proof_failed_pay'),
    'not refundable',
  );
  check('a refund claim against a failed payment is refused', claim.ok, claim.message);

  const codOrder = await makeOrder();
  const codPay = await db.query(
    `insert into public.payments (order_id, customer_id, idempotency_key, provider, amount_paise, status)
     values ($1,$2,$3,'cod',12000,'created') returning id`,
    [codOrder, CUSTOMER, `refund-cod-${Date.now()}`],
  );
  check(
    'a COD payment has nothing to refund through the card rails',
    (await refundable(codPay.rows[0].id)) === 0,
    'created status must not be refundable',
  );
}

/* --------------------------------------------- the reconciliation work list */
/*
 * 143: what the every-30-minutes job is allowed to look at. Three classes and
 * nothing else — a job that "checks everything" is a job that re-writes history.
 */
{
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

  const staleOrder = await makeOrder();
  const stalePay = await makePayment(staleOrder, { amount: 12000, status: 'created' });
  await db.query(
    `update public.payments set created_at = now() - interval '20 minutes' where id = $1`,
    [stalePay],
  );

  const freshOrder = await makeOrder();
  const freshPay = await makePayment(freshOrder, { amount: 12000, status: 'created' });

  const holdOrder = await makeOrder();
  const holdPay = await makePayment(holdOrder, { amount: 9000, status: 'authorized' });

  const noIdOrder = await makeOrder();
  const noIdPay = await makePayment(noIdOrder, { amount: 7000, status: 'captured' });
  await db.query(`update public.payments set razorpay_payment_id = null where id = $1`, [noIdPay]);

  const settledOrder = await makeOrder();
  const settledPay = await makePayment(settledOrder, { amount: 8000, status: 'captured' });

  const failedOrder = await makeOrder();
  const failedPay = await makePayment(failedOrder, { amount: 8000, status: 'failed' });

  const list = (await db.query(`select * from public.payments_needing_reconciliation(50)`)).rows;
  const ids = new Set(list.map((r) => r.payment_id));
  const reasonFor = (id) => list.find((r) => r.payment_id === id)?.reason;

  check('a stale unpaid payment is on the work list', ids.has(stalePay));
  check('its reason is stale_unpaid', reasonFor(stalePay) === 'stale_unpaid', reasonFor(stalePay));
  check('a fresh unpaid payment is NOT on the list', !ids.has(freshPay));
  check('an authorized hold is on the list', ids.has(holdPay));
  check(
    'its reason is authorized_hold',
    reasonFor(holdPay) === 'authorized_hold',
    reasonFor(holdPay),
  );
  check('a captured payment with no provider id is on the list', ids.has(noIdPay));
  check(
    'its reason is captured_without_id',
    reasonFor(noIdPay) === 'captured_without_id',
    reasonFor(noIdPay),
  );
  check('a settled payment is not on the list', !ids.has(settledPay));
  check('a failed payment is not on the list', !ids.has(failedPay));

  const capped = (await db.query(`select * from public.payments_needing_reconciliation(1)`)).rows;
  check('the list honours its limit', capped.length === 1);
  check('the list is oldest-first', capped[0]?.payment_id === stalePay, JSON.stringify(capped[0]));
  const floor = (await db.query(`select * from public.payments_needing_reconciliation(0)`)).rows;
  check('a zero limit still returns one row, never everything', floor.length === 1);

  const token = (
    await db.query(`select count(*)::int as n from public.ops_payment_reconcile_token`)
  ).rows[0];
  check('exactly one reconcile token exists', token.n === 1);

  const customerRead = await asRole(
    'authenticated',
    CUSTOMER,
    `select token_text from public.ops_payment_reconcile_token`,
  );
  check('the client cannot read the reconcile token', !customerRead.ok, customerRead.error);

  const customerRpc = await asRole(
    'authenticated',
    CUSTOMER,
    `select * from public.payments_needing_reconciliation(5)`,
  );
  check('the client cannot run the reconciliation query', !customerRpc.ok, customerRpc.error);

  const customerClaim = await asRole(
    'authenticated',
    CUSTOMER,
    `select public.claim_order_refund($1)`,
    [staleOrder],
  );
  check('the client cannot claim a refund', !customerClaim.ok, customerClaim.error);

  const customerComplete = await asRole(
    'authenticated',
    CUSTOMER,
    `select public.complete_refund($1, 'rfnd_CLIENT')`,
    [crypto.randomUUID()],
  );
  check('the client cannot complete a refund', !customerComplete.ok, customerComplete.error);

  const customerBalance = await asRole(
    'authenticated',
    CUSTOMER,
    `select public.payment_refundable_paise($1)`,
    [stalePay],
  );
  check('the client cannot read a refundable balance', !customerBalance.ok, customerBalance.error);
}

/* ------------------------------------------------------------ the verdict */
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
