/**
 * The UPI-ID field in the payment sheet: shape only.
 *
 * A VPA that passes here can still be rejected by Razorpay — this test does not
 * claim otherwise. Its job is the opposite one: never let an obviously wrong string
 * cause a collect request, because every request carries the customer's handle to a
 * third party.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidVpa } from '../src/screens/customer/cart/vpa.ts';

test('accepts the handles Indian banks actually issue', () => {
  for (const vpa of [
    'name@okhdfcbank',
    '9812345678@ybl',
    'first.last@paytm',
    'a_b-c@axl',
    'shop.2024@icici',
  ]) {
    assert.equal(isValidVpa(vpa), true, vpa);
  }
});

test('rejects the shapes that are not VPAs', () => {
  for (const vpa of [
    '',
    'name',
    '@bank',
    'name@',
    'name@@bank',
    'name@bank@bank',
    'na me@bank',
    'name@b',
    'x@bank',
  ]) {
    assert.equal(isValidVpa(vpa), false, JSON.stringify(vpa));
  }
});

test('trims before judging, so a trailing space is not an error the customer sees', () => {
  assert.equal(isValidVpa('  name@okaxis  '), true);
});
