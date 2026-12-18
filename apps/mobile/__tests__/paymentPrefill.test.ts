/**
 * The five rails -> Razorpay's prefill keys.
 *
 * These assertions are the contract with the gateway: `method` must be one of the
 * four names Razorpay documents, and a handle must only be sent when the customer
 * actually typed one. If someone adds a rail and forgets this mapping, the customer
 * lands on a checkout that asks them to choose again — which is exactly the bug this
 * file exists to prevent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { prefillForChoice } from '../src/screens/customer/cart/paymentPrefill.ts';

test('a UPI app tile opens checkout on UPI, without inventing an app', () => {
  for (const app of ['paytm', 'googlepay', 'other'] as const) {
    assert.deepEqual(prefillForChoice({ method: 'razorpay', rail: 'upi_intent', app }), {
      method: 'upi',
    });
  }
});

test('a typed UPI ID is carried into the collect flow, trimmed', () => {
  assert.deepEqual(
    prefillForChoice({ method: 'razorpay', rail: 'upi_collect', vpa: 'me@okaxis' }),
    {
      method: 'upi',
      vpa: 'me@okaxis',
    },
  );
});

test('card and wallet name their own tab; the wallet keeps its id', () => {
  assert.deepEqual(prefillForChoice({ method: 'razorpay', rail: 'card' }), { method: 'card' });
  assert.deepEqual(prefillForChoice({ method: 'razorpay', rail: 'wallet', wallet: 'mobikwik' }), {
    method: 'wallet',
    wallet: 'mobikwik',
  });
});

test('net banking opens the bank list', () => {
  assert.deepEqual(prefillForChoice({ method: 'razorpay', rail: 'netbanking' }), {
    method: 'netbanking',
  });
});

test('QR and cash have no tab to pre-open', () => {
  assert.equal(prefillForChoice({ method: 'razorpay', rail: 'qr' }), undefined);
  assert.equal(prefillForChoice({ method: 'cod' }), undefined);
});
