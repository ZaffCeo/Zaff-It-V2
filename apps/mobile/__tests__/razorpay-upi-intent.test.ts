import assert from 'node:assert/strict';
import test from 'node:test';
import { isExternalUpiScheme } from '../src/integrations/razorpay/upiIntent.ts';

test('detects all Android UPI and bank intent schemes cleanly', () => {
  const valid = [
    'upi://pay?pa=merchant@okaxis&am=357',
    'intent://pay?pa=test@ybl#Intent;scheme=upi;end',
    'tez://upi/pay?pa=shop@okicici',
    'phonepe://pay?pa=shop@ybl',
    'paytmmp://pay?pa=shop@paytm',
    'paytm://upi/pay?pa=shop@paytm',
    'gpay://upi/pay?pa=shop@okaxis',
    'bhim://upi/pay?pa=shop@upi',
    'credpay://upi/pay?pa=shop@axisb',
    '  PHONEPE://pay?pa=upper@ybl ',
  ];
  for (const url of valid) {
    assert.equal(isExternalUpiScheme(url), true, `Expected UPI scheme true for ${url}`);
  }
});

test('does not hijack normal checkout web URLs or unsafe protocols', () => {
  const nonUpi = [
    'https://checkout.razorpay.com/v1/checkout.js',
    'http://localhost:8081',
    'about:blank',
    'javascript:void(0)',
    'tel:+919999999999',
    '',
  ];
  for (const url of nonUpi) {
    assert.equal(isExternalUpiScheme(url), false, `Expected UPI scheme false for ${url}`);
  }
});
