/**
 * The payment-verification primitives (supabase/functions/_shared/razorpay.ts).
 *
 * These functions ARE the security boundary of the Razorpay work: every
 * "mark this paid" decision in the Edge Functions passes through them. So the
 * proof is written against the ways the decision can be wrong:
 *
 *   - a forged signature that is the right length and the wrong last byte
 *   - an odd-length / non-hex / empty signature (must not throw, must not pass)
 *   - the order-id swap: a genuine signature for a cheap order offered for an
 *     expensive one (this is why the check uses OUR stored id)
 *   - a webhook body re-serialised after parsing (signature over raw bytes only)
 *   - an amount off by one paisa, and a currency that only looks the same
 *   - `authorized` treated as collected (a hold is not money)
 *
 * The checkout signature formula and the webhook formula are different secrets
 * over different messages; a test that mixes them up would "pass" while the real
 * integration fails, so both are pinned against the documented shapes.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  amountsMatch,
  hmacSha256Hex,
  hexToBytes,
  isCollectedStatus,
  normalizePaymentStatus,
  signaturesMatch,
  terminalStatusFilter,
  timingSafeEqual,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from '../../../supabase/functions/_shared/razorpay.ts';

/** Razorpay's own documentation example (Test key secret style). */
const KEY_SECRET = 'EnLs21M47BllR3X8PSFtjtbd';
const WEBHOOK_SECRET = 'whsec_zaff_proof_secret';
const ORDER_ID = 'order_IEIaMR65cu6nz3';
const PAYMENT_ID = 'pay_IH4NVgf4Dreq1l';

test('hexToBytes: accepts only clean hex', () => {
  assert.deepEqual(hexToBytes('00ff10'), new Uint8Array([0, 255, 16]));
  assert.deepEqual(hexToBytes('  ABcd '), new Uint8Array([0xab, 0xcd]));
  assert.equal(hexToBytes('abc'), null, 'odd length');
  assert.equal(hexToBytes('zz'), null, 'not hex');
  assert.equal(hexToBytes(''), null);
  assert.equal(hexToBytes(null), null);
  assert.equal(hexToBytes(undefined), null);
});

test('timingSafeEqual: byte equality, never string equality', () => {
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2])), false);
});

test('signaturesMatch: right length, wrong last byte → false', async () => {
  const expected = await hmacSha256Hex(KEY_SECRET, `${ORDER_ID}|${PAYMENT_ID}`);
  assert.equal(signaturesMatch(expected, expected), true);

  const last = expected.at(-1);
  const forged = expected.slice(0, -1) + (last === '0' ? '1' : '0');
  assert.equal(forged.length, expected.length);
  assert.equal(signaturesMatch(expected, forged), false);

  assert.equal(signaturesMatch(expected, null), false);
  assert.equal(signaturesMatch(expected, ''), false);
  assert.equal(signaturesMatch(expected, expected.toUpperCase()), true, 'hex is case-insensitive');
});

test('checkout signature: Razorpay’s documented formula', async () => {
  const signature = await hmacSha256Hex(KEY_SECRET, `${ORDER_ID}|${PAYMENT_ID}`);

  assert.equal(
    await verifyCheckoutSignature({
      orderId: ORDER_ID,
      paymentId: PAYMENT_ID,
      signature,
      keySecret: KEY_SECRET,
    }),
    true,
  );

  // Wrong secret (e.g. test/live key mix-up).
  assert.equal(
    await verifyCheckoutSignature({
      orderId: ORDER_ID,
      paymentId: PAYMENT_ID,
      signature,
      keySecret: 'rzp_wrong_secret',
    }),
    false,
  );

  // Signature for a different payment id.
  assert.equal(
    await verifyCheckoutSignature({
      orderId: ORDER_ID,
      paymentId: 'pay_SOMEONEElseS',
      signature,
      keySecret: KEY_SECRET,
    }),
    false,
  );

  // Missing inputs never pass and never throw.
  assert.equal(
    await verifyCheckoutSignature({
      orderId: null,
      paymentId: PAYMENT_ID,
      signature,
      keySecret: KEY_SECRET,
    }),
    false,
  );
  assert.equal(
    await verifyCheckoutSignature({
      orderId: ORDER_ID,
      paymentId: PAYMENT_ID,
      signature: null,
      keySecret: KEY_SECRET,
    }),
    false,
  );
  assert.equal(
    await verifyCheckoutSignature({
      orderId: ORDER_ID,
      paymentId: PAYMENT_ID,
      signature,
      keySecret: '',
    }),
    false,
  );
});

test('checkout signature: the order-id swap is refused', async () => {
  /*
   * The attack: pay ₹1 for a cheap Razorpay order, then present its genuine
   * signature for the expensive order. Because verification hashes OUR stored
   * order id, the cheap signature cannot settle the expensive row.
   */
  const cheapOrder = 'order_CHEAP00000001';
  const cheapSignature = await hmacSha256Hex(KEY_SECRET, `${cheapOrder}|${PAYMENT_ID}`);

  assert.equal(
    await verifyCheckoutSignature({
      orderId: cheapOrder,
      paymentId: PAYMENT_ID,
      signature: cheapSignature,
      keySecret: KEY_SECRET,
    }),
    true,
  );
  assert.equal(
    await verifyCheckoutSignature({
      orderId: ORDER_ID, // the expensive order we stored
      paymentId: PAYMENT_ID,
      signature: cheapSignature,
      keySecret: KEY_SECRET,
    }),
    false,
  );
});

test('webhook signature: raw body, webhook secret, nothing else', async () => {
  const raw = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: PAYMENT_ID } } },
  });
  const signature = await hmacSha256Hex(WEBHOOK_SECRET, raw);

  assert.equal(await verifyWebhookSignature(raw, signature, WEBHOOK_SECRET), true);

  // Re-serialised body (different key order / whitespace) must FAIL: this is
  // the classic "JSON.parse then JSON.stringify" bug.
  const reserialized = JSON.stringify(JSON.parse(raw), Object.keys(JSON.parse(raw)).reverse());
  assert.notEqual(reserialized, raw);
  assert.equal(await verifyWebhookSignature(reserialized, signature, WEBHOOK_SECRET), false);

  // The key secret is not the webhook secret.
  assert.equal(await verifyWebhookSignature(raw, signature, KEY_SECRET), false);

  // Empty secret / missing header never pass.
  assert.equal(await verifyWebhookSignature(raw, signature, ''), false);
  assert.equal(await verifyWebhookSignature(raw, null, WEBHOOK_SECRET), false);
});

test('amountsMatch: exact paise, exact currency', () => {
  assert.deepEqual(
    amountsMatch({ amountPaise: 50000, currency: 'INR' }, { amount: 50000, currency: 'INR' }),
    {
      ok: true,
    },
  );

  const onePaisaShort = amountsMatch(
    { amountPaise: 50000, currency: 'INR' },
    { amount: 49999, currency: 'INR' },
  );
  assert.equal(onePaisaShort.ok, false);
  assert.equal(!onePaisaShort.ok && onePaisaShort.reason, 'amount');

  const wrongCurrency = amountsMatch(
    { amountPaise: 50000, currency: 'INR' },
    { amount: 50000, currency: 'USD' },
  );
  assert.equal(wrongCurrency.ok, false);
  assert.equal(!wrongCurrency.ok && wrongCurrency.reason, 'currency');

  // Lower-case provider currency is not a mismatch.
  assert.equal(
    amountsMatch({ amountPaise: 500, currency: 'INR' }, { amount: 500, currency: 'inr' }).ok,
    true,
  );

  // A missing field is "unknown", never "match".
  assert.equal(
    amountsMatch({ amountPaise: 500, currency: 'INR' }, { amount: 500, currency: null }).ok,
    false,
  );
  assert.equal(
    amountsMatch({ amountPaise: null, currency: 'INR' }, { amount: 500, currency: 'INR' }).ok,
    false,
  );
});

test('only `captured` counts as collected', () => {
  assert.equal(isCollectedStatus('captured'), true);
  assert.equal(isCollectedStatus('CAPTURED'), true);
  assert.equal(isCollectedStatus('authorized'), false, 'a hold is not money');
  assert.equal(isCollectedStatus('created'), false);
  assert.equal(isCollectedStatus('failed'), false);
  assert.equal(isCollectedStatus('refunded'), false);
  assert.equal(isCollectedStatus('something_new'), false);
  assert.equal(isCollectedStatus(null), false);

  assert.equal(normalizePaymentStatus('authorized'), 'authorized');
  assert.equal(normalizePaymentStatus('nonsense'), 'unknown');
  assert.equal(normalizePaymentStatus(undefined), 'unknown');
});

test('the terminal-status filter names every state a capture may not overwrite', () => {
  const filter = terminalStatusFilter();
  assert.equal(filter, '("captured","refunded","partially_refunded")');
  /*
   * `partially_refunded` is why 142 exists: it is a real payments.status value
   * now, so this filter is live text rather than a filter on an impossible
   * value (which is what it was before 142).
   */
  assert.match(filter, /partially_refunded/);
});
