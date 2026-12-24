/**
 * Backend integration tests for the order-delivery and cart paths.
 *
 * These run the *real* edge functions (order-lifecycle, checkout-create-order)
 * and the *real* SQL functions against an in-process PostgREST (see
 * scripts/lib/edge-local.mjs). No mocking of the database, so a broken status
 * transition, a missing column or a constraint the app violates all surface here.
 *
 * Run: node --test --test-concurrency=1 scripts/test-backend-delivery.mjs
 * (concurrency 1: each backend replaces globalThis.fetch, so tests must not run
 * their backends in parallel.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBackend, seedMarket } from './lib/edge-local.mjs';
import { randomUUID as u } from 'node:crypto';

async function setup() {
  const B = await startBackend({});
  const M = await seedMarket(B);
  return { B, M };
}

/** Drive an order to rider_assigned via the real order-lifecycle function (which
 *  creates the delivery task + OTP and lets the rider claim it). */
async function toReady(B, M) {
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
  for (const action of ['accept', 'preparing', 'ready_for_pickup']) {
    const r = await B.fn('order-lifecycle', {
      user: M.shopkeeper,
      body: { action, order_id: orderId },
    });
    assert.equal(r.status, 200, `${action}: ${JSON.stringify(r.body)}`);
  }
  // The rider claims the (possibly unassigned) task.
  const claimed = await B.fn('order-lifecycle', {
    user: M.rider,
    body: { action: 'assign', order_id: orderId },
  });
  assert.equal(claimed.status, 200, `assign: ${JSON.stringify(claimed.body)}`);
  return orderId;
}

/** Read the handover OTP (deny-all RLS → only the service role may) and deliver. */
async function deliverOneTap(B, M, orderId, cash = 23500) {
  await B.service(
    `select set_config('request.jwt.claims','{"role":"service_role"}',false),
            set_config('request.jwt.claim.role','service_role',false),
            set_config('request.jwt.claim.sub','',false)`,
  );
  const row = await B.one(
    'select delivery_otp from delivery_handover_otps where task_id = (select id from delivery_tasks where order_id = $1)',
    [orderId],
  );
  assert.ok(row, 'a handover OTP must exist once the order is ready');
  return B.fn('order-lifecycle', {
    user: M.rider,
    body: {
      action: 'delivered',
      order_id: orderId,
      otp: row.delivery_otp,
      cash_collected_paise: cash,
    },
  });
}

test('bug 4: rider can deliver in one tap from rider_assigned', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const before = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(before.status, 'rider_assigned', 'auto-assign should leave order rider_assigned');

  const res = await deliverOneTap(B, M, orderId);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, 'delivered');

  const after = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(after.status, 'delivered');
  await B.stop();
});

test('bug 4 (regression): a wrong OTP does not deliver the order', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const res = await B.fn('order-lifecycle', {
    user: M.rider,
    body: { action: 'delivered', order_id: orderId, otp: '0000', cash_collected_paise: 23500 },
  });
  assert.notEqual(res.status, 200);
  const after = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(after.status, 'rider_assigned');
  await B.stop();
});

test('bug H-5: a failure after OTP verification rolls the consumption back — same code retries', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const otpRow = await B.one(
    'select delivery_otp from delivery_handover_otps where task_id = (select id from delivery_tasks where order_id = $1)',
    [orderId],
  );
  assert.ok(otpRow, 'a handover OTP must exist');

  // Force the final orders flip to fail inside complete_delivery.
  await B.db.query(
    `create or replace function public.zaff_h5_boom() returns trigger language plpgsql as
     $$ begin raise exception 'simulated write failure'; end $$`,
  );
  await B.db.query(
    `create trigger zaff_h5_boom before update on public.orders
       for each row when (new.status = 'delivered' and new.id = '${orderId}')
       execute function public.zaff_h5_boom()`,
  );
  const attempt = await B.fn('order-lifecycle', {
    user: M.rider,
    body: {
      action: 'delivered',
      order_id: orderId,
      otp: otpRow.delivery_otp,
      cash_collected_paise: 23500,
    },
  });
  assert.notEqual(
    attempt.status,
    200,
    `the forced failure must surface: ${JSON.stringify(attempt.body)}`,
  );
  const vault = await B.one(
    'select consumed_at, failed_attempts from delivery_handover_otps where task_id = (select id from delivery_tasks where order_id = $1)',
    [orderId],
  );
  assert.equal(
    vault.consumed_at,
    null,
    'the OTP must NOT be consumed when the handover rolls back',
  );
  assert.equal(
    Number(vault.failed_attempts),
    0,
    'a correct code must not count as a failed attempt',
  );
  const mid = await B.one('select status from public.orders where id = $1', [orderId]);
  assert.equal(mid.status, 'rider_assigned', 'the order must be untouched after the rollback');
  const cod = await B.one(
    'select count(*)::int as n from public.shield_cod_collections where order_id = $1',
    [orderId],
  );
  assert.equal(cod.n, 0, 'no COD collection may survive the rollback');

  // Remove the fault: the SAME code now completes the delivery.
  await B.db.query('drop trigger zaff_h5_boom on public.orders');
  await B.db.query('drop function public.zaff_h5_boom()');
  const retry = await B.fn('order-lifecycle', {
    user: M.rider,
    body: {
      action: 'delivered',
      order_id: orderId,
      otp: otpRow.delivery_otp,
      cash_collected_paise: 23500,
    },
  });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  const after = await B.one('select status from public.orders where id = $1', [orderId]);
  assert.equal(after.status, 'delivered');
  await B.stop();
});

test('bug 5: one active cart per (user, store); a second store is allowed', async () => {
  const { B, M } = await setup();
  const c1 = await B.rest('POST', 'carts', {
    user: M.customer,
    body: { user_id: M.customer, store_id: M.shopA.id, status: 'active' },
    headers: { 'Idempotency-Key': u() },
    prefer: 'return=representation',
  });
  assert.equal(c1.status, 201, JSON.stringify(c1.body));

  // Same user, same store, different idempotency key → unique violation (409).
  const dup = await B.rest('POST', 'carts', {
    user: M.customer,
    body: { user_id: M.customer, store_id: M.shopA.id, status: 'active' },
    headers: { 'Idempotency-Key': u() },
    prefer: 'return=representation',
  });
  assert.equal(dup.status, 409, 'second cart for the same store must be rejected');

  // Same user, different store → allowed.
  const c2 = await B.rest('POST', 'carts', {
    user: M.customer,
    body: { user_id: M.customer, store_id: M.shopB.id, status: 'active' },
    headers: { 'Idempotency-Key': u() },
    prefer: 'return=representation',
  });
  assert.equal(c2.status, 201, 'a cart for a second store must be allowed');
  await B.stop();
});

test('bug 4a/4b: merchant RPC ready creates a task; rider pickup advances the order', async () => {
  const { B, M } = await setup();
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

  // The seller app calls this RPC directly (not order-lifecycle) for merchant steps.
  for (const s of ['accepted', 'preparing', 'ready_for_pickup']) {
    const r = await B.rpc('merchant_set_order_status', {
      user: M.shopkeeper,
      body: { p_order_id: orderId, p_status: s },
    });
    assert.equal(r.status, 200, `${s}: ${JSON.stringify(r.body)}`);
  }

  const task = await B.one('select id, status, rider_id from delivery_tasks where order_id = $1', [
    orderId,
  ]);
  assert.ok(task, 'ready_for_pickup must create a delivery task');
  const otp = await B.one(
    'select delivery_otp, delivery_otp_hash from delivery_handover_otps where task_id = $1',
    [task.id],
  );
  assert.ok(otp?.delivery_otp, 'ready_for_pickup must issue handover OTPs');
  assert.equal(
    otp.delivery_otp_hash,
    (await B.one('select public.shield_otp_hash($1, $2) as h', [task.id, otp.delivery_otp])).h,
    'stored OTP hash must match the issued code',
  );

  // Rider claims, accepts, then confirms pickup via the rider RPCs.
  const claimed = await B.fn('order-lifecycle', {
    user: M.rider,
    body: { action: 'assign', order_id: orderId },
  });
  assert.equal(claimed.status, 200, `assign: ${JSON.stringify(claimed.body)}`);
  const accepted = await B.rpc('respond_to_delivery_offer', {
    user: M.rider,
    body: { p_task_id: task.id, p_intent: 'accept' },
  });
  assert.equal(accepted.status, 200, `accept offer: ${JSON.stringify(accepted.body)}`);

  const picked = await B.rpc('rider_confirm_pickup', {
    user: M.rider,
    body: { p_task_id: task.id },
  });
  assert.equal(picked.status, 200, `pickup: ${JSON.stringify(picked.body)}`);
  assert.equal(picked.body.status, 'picked_up');
  assert.equal(picked.body.order_status, 'picked_up');

  const after = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(after.status, 'picked_up', 'pickup must advance the order, not only the task');
  await B.stop();
});

test('bug 4d: rider can record a failed delivery attempt', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const res = await B.fn('order-lifecycle', {
    user: M.rider,
    body: { action: 'record_failure', order_id: orderId, reason: 'customer_unreachable' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.ok, true);
  await B.stop();
});

test('bug 7: a prepaid order cancelled by the shop enters refund_pending with a claim', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  await B.db.query(
    `update public.payments
        set provider = 'razorpay', status = 'captured', razorpay_payment_id = 'pay_test_7',
            amount_paise = (select total_paise from public.orders where id = $1)
      where order_id = $1`,
    [orderId],
  );

  const res = await B.rpc('merchant_set_order_status', {
    user: M.shopkeeper,
    body: { p_order_id: orderId, p_status: 'cancelled', p_reason: 'Out of stock' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, 'refund_pending');

  const order = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(order.status, 'refund_pending');
  const payment = await B.one('select status, provider from payments where order_id = $1', [
    orderId,
  ]);
  assert.equal(payment.status, 'refund_pending');
  assert.equal(payment.provider, 'razorpay');
  const refund = await B.one('select status, amount_paise from refunds where order_id = $1', [
    orderId,
  ]);
  assert.ok(refund, 'a refund claim must exist for the captured payment');
  assert.equal(refund.status, 'pending');
  const task = await B.one('select status from delivery_tasks where order_id = $1', [orderId]);
  assert.equal(task.status, 'cancelled');
  await B.stop();
});

test('bug 7: a final RTO on a prepaid order enters refund_pending with a claim', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  await B.db.query(
    `update public.payments
        set provider = 'razorpay', status = 'captured', razorpay_payment_id = 'pay_test_7rto',
            amount_paise = (select total_paise from public.orders where id = $1)
      where order_id = $1`,
    [orderId],
  );

  const res = await B.fn('order-lifecycle', {
    user: M.rider,
    body: { action: 'record_failure', order_id: orderId, reason: 'customer_refused' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const order = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(order.status, 'refund_pending');
  const payment = await B.one('select status from payments where order_id = $1', [orderId]);
  assert.equal(payment.status, 'refund_pending');
  const refund = await B.one('select status from refunds where order_id = $1', [orderId]);
  assert.ok(refund, 'a refund claim must exist for the captured payment');
  const task = await B.one('select status from delivery_tasks where order_id = $1', [orderId]);
  assert.equal(task.status, 'failed');
  await B.stop();
});

test("bug 14: a live order's stock hold survives expiry and is consumed on delivery", async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const inv = await B.one(
    `select i.on_hand_qty, i.reserved_qty from public.inventory i
      join public.store_products sp on sp.id = i.store_product_id
      join public.order_items oi on oi.store_product_id = sp.id
     where oi.order_id = $1`,
    [orderId],
  );
  assert.equal(inv.reserved_qty, 1, 'checkout must hold the unit');

  await B.db.query(
    "update public.inventory_reservations set expires_at = now() - interval '1 minute' where order_id = $1",
    [orderId],
  );
  await B.db.query('select public.expire_inventory_reservations(10)');
  const held = await B.one('select state from inventory_reservations where order_id = $1', [
    orderId,
  ]);
  assert.equal(held.state, 'held', 'expiry must not release a live confirmed order');
  const inv2 = await B.one(
    `select i.reserved_qty from public.inventory i
      join public.store_products sp on sp.id = i.store_product_id
      join public.order_items oi on oi.store_product_id = sp.id
     where oi.order_id = $1`,
    [orderId],
  );
  assert.equal(inv2.reserved_qty, 1);

  const res = await deliverOneTap(B, M, orderId);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const consumed = await B.one('select state from inventory_reservations where order_id = $1', [
    orderId,
  ]);
  assert.equal(consumed.state, 'consumed', 'delivery must consume the hold');
  const inv3 = await B.one(
    `select i.on_hand_qty, i.reserved_qty from public.inventory i
      join public.store_products sp on sp.id = i.store_product_id
      join public.order_items oi on oi.store_product_id = sp.id
     where oi.order_id = $1`,
    [orderId],
  );
  assert.equal(inv3.reserved_qty, 0);
  assert.equal(
    Number(inv3.on_hand_qty),
    Number(inv.on_hand_qty) - 1,
    'on-hand must drop by the delivered unit',
  );
  await B.stop();
});

test('bug 16: COD is refused once the active cash-order cap is reached', async () => {
  const { B, M } = await setup();
  const p = await M.product(M.shopA.id);
  const a = await M.address(M.customer);
  const place = () =>
    B.fn('checkout-create-order', {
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

  assert.equal((await place()).status, 201);
  assert.equal((await place()).status, 201);
  const third = await place();
  assert.equal(third.status, 403, JSON.stringify(third.body));
  assert.equal(third.body.error?.code, 'COD_NOT_ALLOWED');
  await B.stop();
});

test('bug 17: a referred first order still delivers with no funded coin pot', async () => {
  const { B, M } = await setup(); // no fundCoins: wallet_credit refuses (129)
  await B.db.query(
    `insert into public.referrals (referrer_id, referee_id, code_used, device_hash)
     values ($1, $2, 'TESTCODE', 'dev1')`,
    [M.shopkeeper, M.customer],
  );
  const orderId = await toReady(B, M);
  const res = await deliverOneTap(B, M, orderId);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const after = await B.one('select status from orders where id = $1', [orderId]);
  assert.equal(after.status, 'delivered', 'the delivery must survive the refused referral credit');
  const ref = await B.one('select status from referrals where referee_id = $1', [M.customer]);
  assert.equal(ref.status, 'signed_up', 'a failed reward must not be recorded as rewarded');
  const audit = await B.one(
    "select action from audit_logs where action = 'referral.reward_failed' and entity_id in (select id from referrals where referee_id = $1)",
    [M.customer],
  );
  assert.ok(audit, 'the failed reward must be auditable for support');
  await B.stop();
});

test('bug 17: a delivery rating is saved even when the +20 coin award is refused', async () => {
  const { B, M } = await setup(); // no funded pot
  const orderId = await toReady(B, M);
  const res = await deliverOneTap(B, M, orderId);
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const fb = await B.rpc('submit_delivery_feedback', {
    user: M.customer,
    body: { p_order_id: orderId, p_stars: 5 },
  });
  assert.equal(fb.status, 200, JSON.stringify(fb.body));
  assert.equal(fb.body.coins_awarded, 0);
  const rating = await B.one('select id from rider_ratings where order_id = $1', [orderId]);
  assert.ok(rating, 'the rating row must survive the refused coin award');
  await B.stop();
});

test('bug 17: cancelling a coin order and the payment-expiry sweep survive an unfunded pot', async () => {
  const { B, M } = await setup();
  const campaignId = await M.fundCoins(1000000);
  const lot = await B.one('select id from coin_funding_lots where campaign_id = $1', [campaignId]);
  // Give the customer spendable coins directly (funded earn row, 90-day expiry).
  await B.db.query(
    `insert into public.wallet_ledger
       (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after, expires_at,
        campaign_id, funding_lot_id)
     values ($1, 'earn', 'earn', 5000, 5000, 'test grant', 5000, now() + interval '90 days', $2, $3)`,
    [M.customer, campaignId, lot.id],
  );
  const p = await M.product(M.shopA.id);
  const a = await M.address(M.customer);
  const place = (payment_method) =>
    B.fn('checkout-create-order', {
      user: M.customer,
      headers: { 'idempotency-key': u() },
      body: {
        store_id: M.shopA.id,
        address_id: a,
        payment_method,
        use_wallet: true,
        items: [{ product_id: p.product, quantity: 1 }],
      },
    });

  const cod = await place('cod');
  assert.equal(cod.status, 201, JSON.stringify(cod.body));
  const online = await place('cod');
  assert.equal(online.status, 201, JSON.stringify(online.body));
  // Turn the second order into an abandoned online checkout: the sweep keys
  // off status='payment_pending', and the edge razorpay rail needs live keys.
  await B.db.query("update public.orders set status = 'payment_pending' where id = $1", [
    online.body.order_id,
  ]);
  const codCoins = await B.one('select wallet_coins_used from orders where id = $1', [
    cod.body.order_id,
  ]);
  assert.ok(Number(codCoins.wallet_coins_used) > 0, 'the COD order must have spent coins');

  // The pot disappears: wallet_credit now refuses every credit.
  await B.db.query("update public.coin_campaigns set status = 'paused'");

  const cancel = await B.rpc('cancel_order_and_release_stock', {
    user: M.customer,
    body: { p_order_id: cod.body.order_id, p_reason: 'customer_cancelled' },
  });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  assert.equal(cancel.body.status, 'cancelled');
  assert.equal(cancel.body.wallet_refund_failed, true, 'the refused coin return must be flagged');

  // The abandoned online order must not stop the expiry sweep.
  await B.db.query(
    "update public.orders set created_at = now() - interval '2 hours' where id = $1",
    [online.body.order_id],
  );
  const swept = await B.one('select public.expire_stale_payment_pending_orders(30) as r');
  assert.ok(Number(swept.r.expired_count) >= 1, JSON.stringify(swept.r));
  const after = await B.one('select status from orders where id = $1', [online.body.order_id]);
  assert.equal(after.status, 'cancelled');
  await B.stop();
});

test('bug 18: merchant_khata_detail runs instead of dying on its missing FROM', async () => {
  const { B, M } = await setup();
  const r = await B.rpc('merchant_khata_detail', { user: M.shopkeeper, body: { p_days: 7 } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.bound, true);
  await B.stop();
});

test('bug 21: a shop can add a catalogue dish with the argument names the app now sends', async () => {
  const { B, M } = await setup();
  const dish = await B.one(
    'select id from public.food_dishes where is_active order by sort_order limit 1',
  );
  assert.ok(dish, 'seed data must contain a catalogue dish');
  const r = await B.rpc('merchant_add_food_dish', {
    user: M.shopkeeper,
    body: {
      p_store_id: M.shopA.id,
      p_food_dish_id: dish.id,
      p_mrp_paise: 12000,
      p_selling_paise: 10000,
      p_on_hand: 5,
    },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const shelf = await B.one(
    'select id from public.store_products where store_id = $1 and product_id in (select id from public.products where food_dish_id = $2)',
    [M.shopA.id, dish.id],
  );
  assert.ok(shelf, 'the dish must land on the shop shelf');
  await B.stop();
});

test('bug 20: a Request-It ticket and its photo upload are accepted for a customer', async () => {
  const B = await startBackend({
    env: {
      R2_ACCOUNT_ID: 'acc',
      R2_ACCESS_KEY_ID: 'key',
      R2_SECRET_ACCESS_KEY: 'secret',
      R2_BUCKET_NAME: 'bucket',
    },
  });
  const M = await seedMarket(B);

  const ticket = await B.rest('POST', 'support_tickets', {
    user: M.customer,
    body: {
      ticket_number: `TKT-REQ-${u().slice(0, 8)}`,
      user_id: M.customer,
      category: 'request_it',
      subject: 'Request-It: test item',
      description: 'Item: test item please',
      priority: 'normal',
    },
    prefer: 'return=representation',
  });
  assert.equal(ticket.status, 201, JSON.stringify(ticket.body));

  // The seeded customer has no user_roles row; the photo presign must still work.
  const presign = await B.fn('r2-presign-upload', {
    user: M.customer,
    body: {
      purpose: 'customer_request_photo',
      content_type: 'image/jpeg',
      file_ext: 'jpg',
      size_bytes: 12345,
    },
  });
  assert.equal(presign.status, 200, JSON.stringify(presign.body));
  assert.ok(presign.body.upload_url, 'a presigned upload URL must be returned');
  await B.stop();
});

test('bug 22: account deletion retains (not hard-fails) for a ReUse deal holder', async () => {
  const { B, M } = await setup();
  const listing = await B.one(
    `insert into public.reuse_listings (seller_id, title, category_slug, price_paise)
     values ($1, 'Old chair', 'furniture', 50000) returning id`,
    [M.shopkeeper],
  );
  await B.db.query(
    `insert into public.reuse_deals (listing_id, buyer_id, seller_id, mode, amount_paise)
     values ($1, $2, $3, 'direct_pickup', 50000)`,
    [listing.id, M.customer2, M.shopkeeper],
  );
  const res = await B.fn('auth-delete-account', { user: M.customer2, body: {} });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, 'anonymized_retained');
  const profile = await B.one('select full_name, is_active from public.profiles where id = $1', [
    M.customer2,
  ]);
  assert.equal(profile.full_name, 'Deleted User');
  await B.stop();
});

test('bug 22: deleting a shop owner closes the shop instead of leaving it open ownerless', async () => {
  const { B, M } = await setup();
  const res = await B.fn('auth-delete-account', { user: M.shopkeeper, body: {} });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const store = await B.one('select is_active, is_open from public.stores where id = $1', [
    M.shopA.id,
  ]);
  assert.equal(store.is_active, false);
  assert.equal(store.is_open, false);
  await B.stop();
});

test('bug 24: a shop owner cannot self-verify or zero commission, but can toggle open', async () => {
  const { B, M } = await setup();
  const bad = await B.rest('PATCH', `merchants?id=eq.${M.shopA.merchant}`, {
    user: M.shopkeeper,
    body: { kyc_status: 'verified', commission_bps: 0 },
    prefer: 'return=representation',
  });
  assert.ok(bad.status >= 400, `protected field change must fail, got ${bad.status}`);
  const okToggle = await B.rest('PATCH', `stores?id=eq.${M.shopA.id}`, {
    user: M.shopkeeper,
    body: { is_open: false },
    prefer: 'return=representation',
  });
  assert.equal(okToggle.status, 200, JSON.stringify(okToggle.body));
  const adminOk = await B.rest('PATCH', `merchants?id=eq.${M.shopA.merchant}`, {
    user: M.admin,
    body: { kyc_status: 'verified' },
    prefer: 'return=representation',
  });
  assert.equal(adminOk.status, 200, JSON.stringify(adminOk.body));
  await B.stop();
});

test('bug 25: a customer cannot insert a paid, verified medicine order directly', async () => {
  const { B, M } = await setup();
  const r = await B.rest('POST', 'medicine_orders', {
    user: M.customer,
    body: {
      customer_id: M.customer,
      items_paise: 0,
      delivery_paise: 0,
      total_paise: 0,
      status: 'delivered',
      payment_status: 'paid',
      prescription_verified: true,
    },
    prefer: 'return=representation',
  });
  assert.ok(r.status >= 400, `direct medicine-order insert must be refused, got ${r.status}`);
  await B.stop();
});

test('bug 26: app_events_prune is not callable by anon or a signed-in customer', async () => {
  const { B, M } = await setup();
  const asCustomer = await B.rpc('app_events_prune', { user: M.customer, body: { p_days: 1 } });
  assert.ok(asCustomer.status >= 400, JSON.stringify(asCustomer.body));
  const asAnon = await B.rpc('app_events_prune', { role: 'anon', body: { p_days: 1 } });
  assert.ok(asAnon.status >= 400, JSON.stringify(asAnon.body));
  await B.stop();
});

test('bug 27: strangers cannot burn a delivery OTP or read other users money internals', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);

  const burn = await B.rpc('verify_delivery_otp', {
    user: M.customer,
    body: { p_order_id: orderId, p_otp: '0000' },
  });
  // PostgREST may answer 403 (revoked grant) or the function verdict FORBIDDEN.
  assert.ok(
    burn.status >= 400 || burn.body?.code === 'FORBIDDEN',
    `direct OTP verify must be refused, got ${burn.status} ${JSON.stringify(burn.body)}`,
  );
  const vault = await B.one(
    'select locked, failed_attempts from public.delivery_handover_otps where task_id = (select id from delivery_tasks where order_id = $1)',
    [orderId],
  );
  assert.equal(vault.locked, false);
  assert.equal(Number(vault.failed_attempts), 0, 'a stranger call must not count as an attempt');

  const health = await B.rpc('finance_ledger_health', { user: M.customer, body: {} });
  assert.ok(health.status >= 400, JSON.stringify(health.body));
  const payable = await B.rpc('seller_payable_paise', {
    user: M.customer,
    body: { p_merchant_id: M.shopA.merchant },
  });
  assert.ok(payable.status >= 400, JSON.stringify(payable.body));
  const funded = await B.rpc('wallet_spendable_funded', {
    user: M.customer,
    body: { p_user_id: M.shopkeeper },
  });
  assert.ok(funded.status >= 400, JSON.stringify(funded.body));
  const plan = await B.rpc('store_plan_state', {
    user: M.shopkeeper2,
    body: { p_store_id: M.shopA.id },
  });
  assert.ok(plan.status >= 400, JSON.stringify(plan.body));
  const ownPlan = await B.rpc('store_plan_state', {
    user: M.shopkeeper,
    body: { p_store_id: M.shopA.id },
  });
  assert.equal(ownPlan.status, 200, JSON.stringify(ownPlan.body));
  await B.stop();
});

test('bug 29: a ₹100 coin pot cannot pay out more than ₹100 of coins', async () => {
  const { B, M } = await setup();
  await M.fundCoins(10000); // collected_paise = ₹100
  await B.service('select public.award_coins($1, 1000, $$test$$, $$order$$, null)', [M.customer]);
  let err = null;
  try {
    await B.service('select public.award_coins($1, 100, $$test2$$, $$order$$, null)', [M.customer]);
  } catch (e) {
    err = e;
  }
  assert.ok(err && /budget exhausted/i.test(err.message), `second grant must refuse: ${err}`);
  await B.stop();
});

test('bug 30: the coin redemption cap is 10% of the payable basket', async () => {
  const { B, M } = await setup();
  const campaignId = await M.fundCoins(100000000);
  const lot = await B.one('select id from coin_funding_lots where campaign_id = $1', [campaignId]);
  await B.db.query(
    `insert into public.wallet_ledger
       (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after, expires_at,
        campaign_id, funding_lot_id)
     values ($1, 'earn', 'earn', 100000, 100000, 'test grant', 100000, now() + interval '90 days', $2, $3)`,
    [M.customer, campaignId, lot.id],
  );
  await B.db.query(
    'update public.coin_platform_config set redemption_enabled = true, min_cart_paise_for_redemption = 0, max_redemption_paise_per_order = 100000000',
  );
  const q = await B.rpc('zaffcoin_redemption_quote', {
    user: M.customer,
    body: { p_user_id: M.customer, p_cart_paise: 100000, p_coupon_paise: 0 },
  });
  assert.equal(q.status, 200, JSON.stringify(q.body));
  // ₹1,000 basket: 10% = ₹100 = 1,000 coins (not 10,000 coins = 100%).
  assert.equal(Number(q.body.coins), 1000);
  assert.equal(Number(q.body.paise), 10000);
  await B.stop();
});

test('bug 33: checkout refuses an address outside the zone radius', async () => {
  const { B, M } = await setup();
  const p = await M.product(M.shopA.id);
  const far = await M.address(M.customer, { at: [M.zone.lat + 0.08, M.zone.lng] }); // ~9 km north
  const r = await B.fn('checkout-create-order', {
    user: M.customer,
    headers: { 'idempotency-key': u() },
    body: {
      store_id: M.shopA.id,
      address_id: far,
      payment_method: 'cod',
      use_wallet: false,
      items: [{ product_id: p.product, quantity: 1 }],
    },
  });
  assert.equal(r.status, 422, JSON.stringify(r.body));
  assert.equal(r.body.error?.code, 'OUT_OF_SERVICE_ZONE');
  await B.stop();
});

test('bug 28: preview prices the wallet flag once; Pro pays no fees; WELCOMEFREE waives delivery', async () => {
  const { B, M } = await setup();
  const p = await M.product(M.shopA.id);
  const a = await M.address(M.customer);
  const campaignId = await M.fundCoins(100000000);
  const lot = await B.one('select id from coin_funding_lots where campaign_id = $1', [campaignId]);
  await B.db.query(
    `insert into public.wallet_ledger
       (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after, expires_at,
        campaign_id, funding_lot_id)
     values ($1, 'earn', 'earn', 100000, 100000, 'test grant', 100000, now() + interval '90 days', $2, $3)`,
    [M.customer, campaignId, lot.id],
  );
  await B.db.query(
    'update public.coin_platform_config set min_cart_paise_for_redemption = 0, max_redemption_paise_per_order = 100000000',
  );
  const items = [{ product_id: p.product, quantity: 1 }];
  const preview = (extra) =>
    B.fn('cart-preview', {
      user: M.customer,
      body: { store_id: M.shopA.id, address_id: a, items, ...extra },
    });

  // The wallet toggle is part of the quote: OFF must not subtract coins
  // (the screen used to subtract them again on top of a total that already had).
  const off = await preview({ use_wallet: false });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.ok(
    off.body.wallet.usable_paise > 0,
    'the balance must be usable for this test to mean anything',
  );
  assert.equal(
    off.body.total_paise,
    off.body.subtotal_paise +
      off.body.delivery_fee_paise +
      off.body.handling_fee_paise -
      off.body.discount_paise,
    'use_wallet=false: total must carry no coin subtraction',
  );
  const on = await preview({ use_wallet: true });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.equal(
    on.body.total_paise,
    on.body.subtotal_paise +
      on.body.delivery_fee_paise +
      on.body.handling_fee_paise -
      on.body.discount_paise -
      on.body.wallet.usable_paise,
    'use_wallet=true: coins subtracted exactly once',
  );

  // Pro (customer plan, active): free delivery AND free handling, as in the RPC.
  await B.db.query(
    `insert into public.pro_memberships (user_id, plan, status, expires_at)
     values ($1, 'customer', 'active', now() + interval '30 days')`,
    [M.customer],
  );
  const pro = await preview({ use_wallet: false });
  assert.equal(pro.status, 200, JSON.stringify(pro.body));
  assert.equal(pro.body.delivery_fee_paise, 0, 'Pro delivery must be free in the preview');
  assert.equal(pro.body.handling_fee_paise, 0, 'Pro handling must be free in the preview');

  // WELCOMEFREE: the preview must waive the delivery fee like pricing does.
  const wf = await preview({ coupon_code: 'WELCOMEFREE', use_wallet: false });
  assert.equal(wf.status, 200, JSON.stringify(wf.body));
  assert.equal(wf.body.delivery_fee_paise, 0, 'WELCOMEFREE must waive delivery in the preview');
  await B.stop();
});

test('bug 40: a paid planned campaign gets its window stamped and the sweep starts it', async () => {
  const { B, M } = await setup();
  const mkCampaign = async (planned) => {
    const c = await B.one(
      `insert into public.ad_campaigns
         (store_id, merchant_id, placement_type, headline, days, budget_paise, status, payment_status, planned_start)
       values ($1, $2, 'category_banner', 'Sale', 7, 10000, 'approved', 'pending', $3) returning id`,
      [M.shopA.id, M.shopkeeper, planned],
    );
    const tx = await B.one(
      `insert into public.ad_transactions (campaign_id, amount_paise, status) values ($1, 10000, 'created') returning id`,
      [c.id],
    );
    return { campaignId: c.id, txId: tx.id };
  };
  const activate = (txId, suffix) =>
    B.service('select public.activate_ad_campaign_payment($1, $2, $3, $4, true)', [
      txId,
      `order_${suffix}`,
      `pay_${suffix}`,
      10000,
    ]);

  // Future planned start: scheduled, WITH the window stamped (was NULL forever).
  const future = await mkCampaign(new Date(Date.now() + 86400000));
  await activate(future.txId, 'f40a');
  let row = await B.one(
    'select status, starts_at, ends_at, planned_start from public.ad_campaigns where id = $1',
    [future.campaignId],
  );
  assert.equal(row.status, 'scheduled');
  assert.ok(row.starts_at, 'starts_at must be stamped at payment activation');
  assert.equal(new Date(row.starts_at).getTime(), new Date(row.planned_start).getTime());
  assert.equal(new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime(), 7 * 86400000);

  // The sweep (now cron-scheduled by 231) starts it when its time comes.
  await B.db.query(
    `update public.ad_campaigns set starts_at = now() - interval '1 minute' where id = $1`,
    [future.campaignId],
  );
  await B.service('select public.zaff_ads_schedule_sweep()');
  row = await B.one('select status from public.ad_campaigns where id = $1', [future.campaignId]);
  assert.equal(row.status, 'active', 'the sweep must activate a due campaign');

  // Past planned start: active immediately on payment, window stamped.
  const past = await mkCampaign(new Date(Date.now() - 3600000));
  await activate(past.txId, 'f40b');
  row = await B.one('select status, starts_at from public.ad_campaigns where id = $1', [
    past.campaignId,
  ]);
  assert.equal(row.status, 'active');
  assert.ok(row.starts_at, 'starts_at must be stamped for past-planned campaigns too');
  await B.stop();
});

test('bug 41: a settlement is paid once across the batch and payout doors', async () => {
  const { B, M } = await setup();
  const mkSettlement = async () =>
    (
      await B.one(
        `insert into public.seller_settlements
           (store_id, merchant_id, order_count, gross_paise, commission_paise, net_paise, period_start, period_end)
         values ($1, $2, 1, 10000, 1000, 9000, now() - interval '1 day', now()) returning id`,
        [M.shopA.id, M.shopA.merchant],
      )
    ).id;
  const mkPayout = async (sid) =>
    (
      await B.one(
        `insert into public.seller_payouts
           (settlement_id, store_id, merchant_id, amount_paise, status, idempotency_key, request_fingerprint)
         values ($1, $2, $3, 9000, 'approved', $4, 'fp-test') returning id`,
        [sid, M.shopA.id, M.shopA.merchant, `key-${u()}`],
      )
    ).id;
  const settle = (sid, utr) =>
    B.rpc('settle_seller_batch', {
      user: M.admin,
      body: { p_settlement_id: sid, p_utr: utr, p_override: true },
    });
  const markPaid = (pid, utr) =>
    B.rpc('mark_seller_payout_paid', { user: M.admin, body: { p_payout_id: pid, p_utr: utr } });
  const refused = (r, why) =>
    assert.ok(r.status !== 200 || r.body?.ok !== true, `${why} — got ${JSON.stringify(r.body)}`);

  // Batch door first; the payout door must refuse a second, different payment.
  const s1 = await mkSettlement();
  const r1 = await settle(s1, 'UTRAAAA1');
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  const p1 = await mkPayout(s1);
  refused(
    await markPaid(p1, 'UTRBBBB1'),
    'payout door must refuse a different UTR after batch settlement',
  );
  const dup1 = await markPaid(p1, 'UTRAAAA1');
  assert.equal(dup1.status, 200, JSON.stringify(dup1.body));
  assert.equal(dup1.body.deduplicated, true, 'same-UTR replay stays deduplicated');

  // Payout door first; the batch door must refuse a different UTR.
  const s2 = await mkSettlement();
  const p2 = await mkPayout(s2);
  const r2 = await markPaid(p2, 'UTRCCCC1');
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  refused(await settle(s2, 'UTRDDDD1'), 'batch door must refuse a different UTR after payout');
  const dup2 = await settle(s2, 'UTRCCCC1');
  assert.equal(dup2.status, 200, JSON.stringify(dup2.body));
  assert.equal(dup2.body.deduplicated, true);

  // An approved payout blocks the batch door until it is paid or cancelled.
  const s3 = await mkSettlement();
  await mkPayout(s3);
  refused(await settle(s3, 'UTREEEE1'), 'an approved payout must block batch settlement');

  // And none of this is open to non-admins.
  const s4 = await mkSettlement();
  refused(
    await B.rpc('settle_seller_batch', {
      user: M.customer,
      body: { p_settlement_id: s4, p_utr: 'UTRFFFF1', p_override: true },
    }),
    'a customer must not settle batches',
  );
  await B.stop();
});

test('bug 43: a legacy (hash-less) idempotent replay compares items by qty, not 500', async () => {
  const { B, M } = await setup();
  const p = await M.product(M.shopA.id);
  const a = await M.address(M.customer);
  const key = u();
  const body = {
    store_id: M.shopA.id,
    address_id: a,
    payment_method: 'cod',
    use_wallet: false,
    items: [{ product_id: p.product, quantity: 2 }],
  };
  const first = await B.fn('checkout-create-order', {
    user: M.customer,
    headers: { 'idempotency-key': key },
    body,
  });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  // Simulate a pre-payload-hash legacy order row.
  await B.db.query('update public.orders set payload_hash = null where id = $1', [
    first.body.order_id,
  ]);

  const replay = await B.fn('checkout-create-order', {
    user: M.customer,
    headers: { 'idempotency-key': key },
    body,
  });
  assert.notEqual(replay.status, 500, `legacy replay must not 500: ${JSON.stringify(replay.body)}`);
  assert.equal(replay.body.order_id, first.body.order_id);

  // Same key, changed quantity against the legacy row -> conflict, not a new order.
  const changed = await B.fn('checkout-create-order', {
    user: M.customer,
    headers: { 'idempotency-key': key },
    body: { ...body, items: [{ product_id: p.product, quantity: 3 }] },
  });
  assert.equal(changed.status, 409, JSON.stringify(changed.body));
  await B.stop();
});

test('bug 44: notify_sweep_state carries the receipt_cursor the sweep rotates', async () => {
  const { B, M } = await setup();
  const col = await B.one(
    `select data_type, column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'notify_sweep_state' and column_name = 'receipt_cursor'`,
  );
  assert.ok(col, 'receipt_cursor column must exist (223)');
  assert.equal(col.data_type, 'integer');
  // The state row the sweep updates (id = 1) must round-trip a cursor value.
  await B.db.query('update public.notify_sweep_state set receipt_cursor = 42 where id = 1');
  const state = await B.one('select receipt_cursor from public.notify_sweep_state where id = 1');
  assert.equal(Number(state.receipt_cursor), 42);
  await B.stop();
});

test('bug 47: the closed-shop guard prints real times, not %:02s artefacts', async () => {
  const { B, M } = await setup();
  // Move the zone window three IST hours into the future so "now" is outside it.
  const istHour = Number(
    new Date()
      .toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hourCycle: 'h23', hour: 'numeric' })
      .match(/\d+/)[0],
  );
  const open = `${String((istHour + 3) % 24).padStart(2, '0')}:00:00`;
  const close = `${String((istHour + 4) % 24).padStart(2, '0')}:00:00`;
  await B.db.query(
    'update public.service_zones set service_open_time = $1, service_close_time = $2, night_close_time = null where id = $3',
    [open, close, M.zone.id],
  );
  const p = await M.product(M.shopA.id);
  const a = await M.address(M.customer);
  const r = await B.fn('checkout-create-order', {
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
  assert.notEqual(r.status, 201, `checkout outside hours must refuse: ${JSON.stringify(r.body)}`);
  const text = JSON.stringify(r.body);
  assert.match(text, /outside service hours/i);
  assert.match(
    text,
    new RegExp(`${open.replace(/:/g, '\\:')}`),
    'the message must carry the real open time',
  );
  assert.doesNotMatch(text, /02s/, 'no %:02s artefacts may leak into the message');
  await B.stop();
});

test('bugs S-5/S-6: money endpoints are rate-limited, lifecycle bodies capped, uploads declare signed size', async () => {
  // S-6 + the r2 endpoint's own limiter, with the R2 env the fn requires.
  const B = await startBackend({
    env: {
      R2_ACCOUNT_ID: 'acc',
      R2_ACCESS_KEY_ID: 'key',
      R2_SECRET_ACCESS_KEY: 'secret',
      R2_BUCKET_NAME: 'bucket',
    },
  });
  const M = await seedMarket(B);
  const presign = (body) => B.fn('r2-presign-upload', { user: M.customer, body });

  const noSize = await presign({
    purpose: 'customer_request_photo',
    content_type: 'image/jpeg',
    file_ext: 'jpg',
  });
  assert.equal(noSize.status, 400, 'size_bytes is required now (S-6)');

  const tooBig = await presign({
    purpose: 'customer_request_photo',
    content_type: 'image/jpeg',
    file_ext: 'jpg',
    size_bytes: 6 * 1024 * 1024,
  });
  assert.equal(tooBig.status, 400, 'a 6 MB image exceeds the 5 MB cap');

  const ok = await presign({
    purpose: 'customer_request_photo',
    content_type: 'image/jpeg',
    file_ext: 'jpg',
    size_bytes: 12345,
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.required_headers['Content-Length'], '12345');
  assert.ok(
    decodeURIComponent(ok.body.upload_url).includes(
      'X-Amz-SignedHeaders=content-length;content-type;host',
    ),
    'content-length must be inside the signature',
  );
  await B.stop();

  // S-5: cart-preview refuses past its per-user budget; order-lifecycle caps body size.
  const { B: B2, M: M2 } = await setup();
  const pr = await M2.product(M2.shopA.id);
  const addr = await M2.address(M2.customer);
  let saw429 = false;
  for (let i = 0; i < 70 && !saw429; i++) {
    const r = await B2.fn('cart-preview', {
      user: M2.customer,
      body: {
        store_id: M2.shopA.id,
        address_id: addr,
        items: [{ product_id: pr.product, quantity: 1 }],
      },
    });
    if (r.status === 429) saw429 = true;
    else assert.equal(r.status, 200, `call ${i}: ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  assert.ok(saw429, 'cart-preview must 429 past 60/min per user');

  const huge = await B2.fn('order-lifecycle', {
    user: M2.rider,
    raw: JSON.stringify({ action: 'accept', order_id: u(), pad: 'x'.repeat(70000) }),
  });
  assert.equal(
    huge.status,
    413,
    `an oversized lifecycle body must be refused: ${JSON.stringify(huge.body).slice(0, 200)}`,
  );
  await B2.stop();
});

test('audit D1: place_order (the dead second checkout) is not callable by clients', async () => {
  const { B, M } = await setup();
  for (const user of [M.customer, M.shopkeeper]) {
    const r = await B.rpc('place_order', {
      user,
      body: {
        p_store_id: M.shopA.id,
        p_lines: [],
        p_address: {},
        p_payment_method: 'cod',
        p_idempotency_key: null,
      },
    });
    assert.notEqual(r.status, 200, `place_order must refuse client roles (got ${r.status})`);
  }
  await B.stop();
});

test('bug 37: Zaffy selects match the schema, stock embeds 1:1, and a failed write never confirms', async () => {
  const { B, M } = await setup();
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
  const num = (
    await B.one('select order_number from public.orders where id = $1', [placed.body.order_id])
  ).order_number;

  // The exact select get_my_order_details runs (payment_status does not exist on orders).
  const details = await B.rest(
    'GET',
    `orders?select=${encodeURIComponent('id, order_number, status, payment_method, total_paise, placed_at, delivered_at, store_id, stores(name), order_items(product_id, products(name), qty, unit_price_paise), payments(provider, status, amount_paise, razorpay_order_id), delivery_tasks(status, rider_id, assigned_at, delivered_at)')}&order_number=eq.${num}`,
    { user: M.customer },
  );
  assert.equal(details.status, 200, JSON.stringify(details.body).slice(0, 400));

  // track_my_order's task select (picked_up_at, not picked_at) and prepareCheckout's addresses (line1).
  const task = await B.rest(
    'GET',
    'delivery_tasks?select=status, assigned_at, picked_up_at, delivered_at&limit=1',
    { user: M.customer },
  );
  assert.equal(task.status, 200, JSON.stringify(task.body).slice(0, 300));
  const addrs = await B.rest('GET', 'addresses?select=id, label, line1, city, pincode&limit=5', {
    user: M.customer,
  });
  assert.equal(addrs.status, 200, JSON.stringify(addrs.body).slice(0, 300));
  assert.ok(
    Array.isArray(addrs.body) && addrs.body.length >= 1,
    'the saved address must come back',
  );

  // add_to_cart's offers embed: inventory is a 1:1 OBJECT — reading [0] was the always-out-of-stock bug.
  const offers = await B.rest(
    'GET',
    `store_products?select=id, inventory(available_to_sell)&id=eq.${p.storeProduct}`,
    { role: 'service_role' },
  );
  assert.equal(offers.status, 200, JSON.stringify(offers.body).slice(0, 300));
  const inv = offers.body[0].inventory;
  assert.ok(
    inv && typeof inv === 'object' && !Array.isArray(inv),
    'inventory must embed as a 1:1 object',
  );
  assert.ok(Number(inv.available_to_sell) > 0, 'stock must read positive');

  // Proposal confirm, happy path: the price change lands and confirms.
  const mkProposal = async (price) =>
    (
      await B.one(
        `insert into public.zaffy_action_proposals (user_id, action_type, action_payload, idempotency_key)
         values ($1, 'update_product_price', $2::jsonb, $3) returning id`,
        [
          M.shopkeeper,
          JSON.stringify({
            store_id: M.shopA.id,
            product_id: p.product,
            selling_price_paise: price,
          }),
          u(),
        ],
      )
    ).id;
  const confirm = (pid) =>
    B.fn('zaffy-ai-assistant', { user: M.shopkeeper, path: `/actions/${pid}/confirm`, body: {} });
  const spId = p.storeProduct;
  const okId = await mkProposal(15000);
  const okRes = await confirm(okId);
  assert.equal(okRes.status, 200, JSON.stringify(okRes.body).slice(0, 400));
  assert.equal(okRes.body.confirmed, true);
  let sp = await B.one('select selling_price_paise from public.store_products where id = $1', [
    spId,
  ]);
  assert.equal(Number(sp.selling_price_paise), 15000);

  // Forced write failure: the confirm must FAIL (502 WRITE_FAILED, proposal failed), never confirm.
  await B.db.query(
    `create or replace function public.zaffy_test_boom() returns trigger language plpgsql as
     $$ begin raise exception 'simulated write failure'; end $$`,
  );
  await B.db.query(
    `create trigger zaffy_test_boom before update on public.store_products
       for each row when (new.selling_price_paise = 16000) execute function public.zaffy_test_boom()`,
  );
  const badId = await mkProposal(16000);
  const badRes = await confirm(badId);
  assert.equal(badRes.status, 502, JSON.stringify(badRes.body).slice(0, 400));
  assert.equal(badRes.body.error?.code, 'WRITE_FAILED');
  const prop = await B.one('select status from public.zaffy_action_proposals where id = $1', [
    badId,
  ]);
  assert.equal(
    prop.status,
    'failed',
    'a failed write must mark the proposal failed, not completed',
  );
  sp = await B.one('select selling_price_paise from public.store_products where id = $1', [spId]);
  assert.equal(
    Number(sp.selling_price_paise),
    15000,
    'the price must be unchanged after the failed write',
  );
  await B.db.query('drop trigger zaffy_test_boom on public.store_products');
  await B.db.query('drop function public.zaffy_test_boom()');
  await B.stop();
});

test('bugs 34+50: accepting an offer closes the listing; expired offers actually expire', async () => {
  const { B, M } = await setup();
  const listing = await B.one(
    `insert into public.reuse_listings (seller_id, title, category_slug, price_paise)
     values ($1, 'Study table', 'furniture', 50000) returning id`,
    [M.shopkeeper],
  );
  const offer = await B.rest('POST', 'reuse_offers', {
    user: M.customer,
    body: { listing_id: listing.id, buyer_id: M.customer, amount_paise: 40000 },
    prefer: 'return=representation',
  });
  assert.equal(offer.status, 201, JSON.stringify(offer.body));

  // The seller may not rewrite the buyer's offer amount.
  const rewrite = await B.rest('PATCH', `reuse_offers?id=eq.${offer.body[0].id}`, {
    user: M.shopkeeper,
    body: { amount_paise: 1000 },
    prefer: 'return=representation',
  });
  assert.ok(rewrite.status >= 400, `offer rewrite must be refused, got ${rewrite.status}`);

  // Nor badge their own listing.
  const badge = await B.rest('PATCH', `reuse_listings?id=eq.${listing.id}`, {
    user: M.shopkeeper,
    body: { verified_neighbor: true },
    prefer: 'return=representation',
  });
  assert.ok(badge.status >= 400, `self-badging must be refused, got ${badge.status}`);

  const dealId = await B.rpc('reuse_accept_offer', {
    user: M.shopkeeper,
    body: { p_offer_id: offer.body[0].id },
  });
  assert.equal(dealId.status, 200, JSON.stringify(dealId.body));
  assert.ok(dealId.body, 'a deal id must come back');
  const after = await B.one('select status from public.reuse_listings where id = $1', [listing.id]);
  assert.equal(after.status, 'closed', 'the listing must leave the market on accept');

  // Row 50: an expired offer is marked expired (and the call does not commit a deal).
  const listing2 = await B.one(
    `insert into public.reuse_listings (seller_id, title, category_slug, price_paise)
     values ($1, 'Desk lamp', 'furniture', 20000) returning id`,
    [M.shopkeeper],
  );
  const offer2 = await B.rest('POST', 'reuse_offers', {
    user: M.customer,
    body: { listing_id: listing2.id, buyer_id: M.customer, amount_paise: 15000 },
    prefer: 'return=representation',
  });
  assert.equal(offer2.status, 201, JSON.stringify(offer2.body));
  await B.db.query(
    'update public.reuse_offers set expires_at = now() - interval $$1 hour$$ where id = $1',
    [offer2.body[0].id],
  );
  const late = await B.rpc('reuse_accept_offer', {
    user: M.shopkeeper,
    body: { p_offer_id: offer2.body[0].id },
  });
  assert.equal(late.body, null, 'an expired accept must not create a deal');
  const expired = await B.one('select status from public.reuse_offers where id = $1', [
    offer2.body[0].id,
  ]);
  assert.equal(expired.status, 'expired');
  await B.stop();
});

test('bug 38: direct rating inserts are refused; the guarded RPC still works', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const delivered = await deliverOneTap(B, M, orderId);
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));

  const forged = await B.rest('POST', 'rider_ratings', {
    user: M.customer2,
    body: { order_id: orderId, customer_id: M.customer2, rider_id: M.rider, stars: 1 },
    prefer: 'return=representation',
  });
  assert.ok(forged.status >= 400, `stranger rating insert must be refused, got ${forged.status}`);

  const fb = await B.rpc('submit_delivery_feedback', {
    user: M.customer,
    body: { p_order_id: orderId, p_stars: 5 },
  });
  assert.equal(fb.status, 200, JSON.stringify(fb.body));
  await B.stop();
});

test('bug 39: pack-specs refuses a merchant who does not sell the product', async () => {
  const { B, M } = await setup();
  const p = await M.product(M.shopA.id);
  const body = { product_id: p.product, image_base64: 'x'.repeat(200), mime: 'image/jpeg' };
  const stranger = await B.fn('pack-specs', { user: M.shopkeeper2, body });
  assert.equal(stranger.status, 403, JSON.stringify(stranger.body));
  assert.equal(stranger.body.error ?? stranger.body.code, 'NOT_YOUR_PRODUCT');
  const own = await B.fn('pack-specs', { user: M.shopkeeper, body });
  assert.notEqual(
    own.status,
    403,
    `own product must pass ownership, got ${JSON.stringify(own.body)}`,
  );
  await B.stop();
});

test('wallet: coins are awarded to the customer when an order is delivered', async () => {
  const { B, M } = await setup();
  await M.fundCoins(1000000);
  const orderId = await toReady(B, M);
  const res = await deliverOneTap(B, M, orderId);
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const bal = await B.rpc('wallet_spendable', {
    user: M.customer,
    body: { p_user_id: M.customer },
  });
  assert.equal(bal.status, 200);
  assert.ok(Number(bal.body) >= 10, `balance should include awarded coins, got ${bal.body}`);
  await B.stop();
});

test('S-8: rider_payout_paise is not customer-readable; the rider reads it via RPC', async () => {
  const { B, M } = await setup();
  const orderId = await toReady(B, M);
  const task = await B.one(
    'select id, rider_id, rider_payout_paise from public.delivery_tasks where order_id = $1',
    [orderId],
  );
  assert.ok(task, 'expected a delivery task for the order');
  assert.equal(task.rider_id, M.rider);

  // Customer direct column read → refused (237 column grant excludes it).
  const leak = await B.rest('GET', `delivery_tasks?select=rider_payout_paise&id=eq.${task.id}`, {
    user: M.customer,
  });
  assert.ok(
    leak.status >= 400,
    `customer read rider_payout_paise (status ${leak.status}, ${JSON.stringify(leak.body)})`,
  );

  // The tracking screen's columns stay readable by the customer.
  const track = await B.rest(
    'GET',
    `delivery_tasks?select=status,escalation_level,customer_choice_required&id=eq.${task.id}`,
    { user: M.customer },
  );
  assert.equal(track.status, 200, JSON.stringify(track.body));

  // Customer via the payout RPC → NULL (no value, no existence leak).
  const custRpc = await B.rpc('rider_task_payout', {
    user: M.customer,
    body: { p_task_id: task.id },
  });
  assert.equal(custRpc.status, 200, JSON.stringify(custRpc.body));
  assert.equal(custRpc.body, null);

  // The assigned rider via the RPC → the stamped payout.
  const riderRpc = await B.rpc('rider_task_payout', {
    user: M.rider,
    body: { p_task_id: task.id },
  });
  assert.equal(riderRpc.status, 200, JSON.stringify(riderRpc.body));
  assert.equal(Number(riderRpc.body), Number(task.rider_payout_paise));

  // A different rider → NULL.
  const strangerRpc = await B.rpc('rider_task_payout', {
    user: M.rider2,
    body: { p_task_id: task.id },
  });
  assert.equal(strangerRpc.body, null);
  await B.stop();
});
