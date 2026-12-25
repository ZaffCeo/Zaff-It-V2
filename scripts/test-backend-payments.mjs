/**
 * Backend integration tests for the Razorpay webhook / refund / reconcile paths
 * (rows 8–13 of docs/BUG_SCAN_2026-12-22.md). Real edge functions and SQL over
 * the in-process backend; only Razorpay's HTTP API is stubbed at the fetch
 * boundary, the way startBackend's `external` hook intends.
 *
 * Run: node --test --test-concurrency=1 scripts/test-backend-payments.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID as u } from 'node:crypto';
import { startBackend, seedMarket } from './lib/edge-local.mjs';

const WEBHOOK_SECRET = 'whsec_test';

function sign(raw) {
  return createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
}

async function setup(external) {
  const B = await startBackend({
    env: {
      RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
      RAZORPAY_KEY_ID: 'rzp_test_key',
      RAZORPAY_KEY_SECRET: 'rzp_test_secret',
    },
    external,
  });
  const M = await seedMarket(B);
  return { B, M };
}

async function placedOrderId(B, M, { status = null } = {}) {
  const p = await M.product(M.shopA.id);
  const a = await M.address(M.customer);
  const placed = await B.fn('checkout-create-order', {
    user: M.customer,
    headers: { 'idempotency-key': u() },
    body: {
      store_id: M.shopA.id,
      address_id: a,
      payment_method: 'cod',
      use_wallet: false,
      items: [{ product_id: p.product, quantity: 1 }],
    },
  });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const orderId = placed.body.order_id;
  if (status)
    await B.db.query('update public.orders set status = $2 where id = $1', [orderId, status]);
  return orderId;
}

async function makeRazorpayPayment(
  B,
  orderId,
  { status = 'created', rzpOrderId = 'order_test_1', rzpPaymentId = null } = {},
) {
  await B.db.query(
    `update public.payments
        set provider = 'razorpay', status = $2, razorpay_order_id = $3, razorpay_payment_id = $4,
            amount_paise = (select total_paise from public.orders where id = $1), currency = 'INR'
      where order_id = $1`,
    [orderId, status, rzpOrderId, rzpPaymentId],
  );
  const order = await B.one('select total_paise from orders where id = $1', [orderId]);
  return order.total_paise;
}

async function postWebhook(B, payload) {
  const raw = JSON.stringify(payload);
  return B.fn('razorpay-webhook', {
    headers: { 'x-razorpay-signature': sign(raw) },
    raw,
  });
}

function capturedEvent({ rzpOrderId, rzpPaymentId, amount }) {
  return {
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: rzpPaymentId,
          order_id: rzpOrderId,
          amount,
          currency: 'INR',
          status: 'captured',
        },
      },
    },
  };
}

test('row 9: a captured retry still places an order left payment_pending', async () => {
  const { B, M } = await setup();
  const orderId = await placedOrderId(B, M, { status: 'payment_pending' });
  const amount = await makeRazorpayPayment(B, orderId, {
    status: 'captured',
    rzpOrderId: 'order_row9',
    rzpPaymentId: 'pay_row9',
  });

  const res = await postWebhook(
    B,
    capturedEvent({ rzpOrderId: 'order_row9', rzpPaymentId: 'pay_row9', amount }),
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const order = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(order.status, 'placed', 'the retry must repair the order the first delivery lost');
  await B.stop();
});

test('row 8: a late capture on a cancelled order becomes a refund claim', async () => {
  const { B, M } = await setup();
  const orderId = await placedOrderId(B, M, { status: 'cancelled' });
  const amount = await makeRazorpayPayment(B, orderId, {
    status: 'created',
    rzpOrderId: 'order_row8',
  });

  const res = await postWebhook(
    B,
    capturedEvent({ rzpOrderId: 'order_row8', rzpPaymentId: 'pay_row8', amount }),
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const order = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(order.status, 'refund_pending');
  const payment = await B.one(
    'select status, razorpay_payment_id from payments where order_id = $1',
    [orderId],
  );
  assert.equal(payment.status, 'refund_pending');
  assert.equal(payment.razorpay_payment_id, 'pay_row8');
  const refund = await B.one('select status, amount_paise from refunds where order_id = $1', [
    orderId,
  ]);
  assert.ok(refund, 'the late capture must create a refund claim');
  assert.equal(refund.status, 'pending');
  assert.equal(Number(refund.amount_paise), amount);
  await B.stop();
});

test('row 13: a capture event never overwrites a refund in flight', async () => {
  const { B, M } = await setup();
  const orderId = await placedOrderId(B, M, { status: 'refund_pending' });
  const amount = await makeRazorpayPayment(B, orderId, {
    status: 'refund_pending',
    rzpOrderId: 'order_row13',
    rzpPaymentId: 'pay_original',
  });
  const claimed = await B.db.query('select public.claim_order_refund($1) as c', [orderId]);
  assert.equal(claimed.rows[0].c.ok, true, JSON.stringify(claimed.rows[0].c));

  const res = await postWebhook(
    B,
    capturedEvent({ rzpOrderId: 'order_row13', rzpPaymentId: 'pay_late_copy', amount }),
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const payment = await B.one(
    'select status, razorpay_payment_id from payments where order_id = $1',
    [orderId],
  );
  assert.equal(payment.status, 'refund_pending');
  assert.equal(
    payment.razorpay_payment_id,
    'pay_original',
    'the refunding payment id must not be replaced',
  );
  await B.stop();
});

test('row 11: a pending Razorpay refund stays pending and can still fail', async () => {
  const external = async (request) => {
    assert.match(request.url, /\/payments\/pay_row11\/refund$/);
    return new Response(JSON.stringify({ id: 'rfnd_row11', status: 'pending' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const { B, M } = await setup(external);
  const orderId = await placedOrderId(B, M, { status: 'refund_pending' });
  await makeRazorpayPayment(B, orderId, {
    status: 'refund_pending',
    rzpOrderId: 'order_row11',
    rzpPaymentId: 'pay_row11',
  });
  await B.db.query('select public.claim_order_refund($1)', [orderId]);

  const res = await B.fn('razorpay-create-refund', { user: M.admin, body: { order_id: orderId } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(
    res.body.status,
    'pending',
    'a pending provider refund must not be recorded as processed',
  );

  let refund = await B.one('select status, razorpay_refund_id from refunds where order_id = $1', [
    orderId,
  ]);
  assert.equal(refund.status, 'pending');
  assert.equal(refund.razorpay_refund_id, 'rfnd_row11');
  const payment = await B.one('select status from payments where order_id = $1', [orderId]);
  assert.equal(payment.status, 'refund_pending');

  const failed = await postWebhook(B, {
    event: 'refund.failed',
    payload: {
      refund: {
        entity: { id: 'rfnd_row11', payment_id: 'pay_row11', amount: 23500, status: 'failed' },
      },
    },
  });
  assert.equal(failed.status, 200, JSON.stringify(failed.body));
  refund = await B.one('select status from refunds where order_id = $1', [orderId]);
  assert.equal(
    refund.status,
    'failed',
    'a later refund.failed must land, not be ignored as a replay',
  );
  await B.stop();
});

test('row 10: the reconcile work list includes recently failed local payments', async () => {
  const { B, M } = await setup();
  const recentOrder = await placedOrderId(B, M, { status: 'payment_pending' });
  await makeRazorpayPayment(B, recentOrder, {
    status: 'failed',
    rzpOrderId: 'order_recent_failed',
  });
  await B.db.query(
    "update public.payments set created_at = now() - interval '20 minutes' where order_id = $1",
    [recentOrder],
  );

  const oldOrder = await placedOrderId(B, M, { status: 'payment_pending' });
  await makeRazorpayPayment(B, oldOrder, { status: 'failed', rzpOrderId: 'order_old_failed' });
  await B.db.query(
    "update public.payments set created_at = now() - interval '3 days' where order_id = $1",
    [oldOrder],
  );

  const work = await B.rpc('payments_needing_reconciliation', {
    role: 'service_role',
    body: { p_limit: 25 },
  });
  assert.equal(work.status, 200, JSON.stringify(work.body));
  const ids = (work.body ?? []).map((r) => r.razorpay_order_id);
  assert.ok(
    ids.includes('order_recent_failed'),
    `recent failed payment must be listed, got ${ids.join(',')}`,
  );
  assert.ok(
    !ids.includes('order_old_failed'),
    'failed payments older than 24h must not starve the work list',
  );
  await B.stop();
});
