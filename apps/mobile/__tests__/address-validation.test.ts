import assert from 'node:assert/strict';
import test from 'node:test';

import { validateAddressDraft } from '../src/screens/customer/account/addressValidation.ts';

test('a complete draft passes', () => {
  assert.equal(
    validateAddressDraft({ line1: 'Shop 4, Station Road', phone: '9876543210', pincode: '341505' }),
    null,
  );
});

test('phone and pincode are optional, but validated when present', () => {
  assert.equal(validateAddressDraft({ line1: 'Shop 4, Station Road' }), null);
  assert.equal(validateAddressDraft({ line1: 'Shop 4, Station Road', phone: '   ' }), null);
  assert.equal(validateAddressDraft({ line1: 'Shop 4, Station Road', phone: '98765' }), 'phone');
  assert.equal(validateAddressDraft({ line1: 'Shop 4, Station Road', pincode: '3415' }), 'pincode');
});

test('a short line1 is reported first, whatever else is wrong', () => {
  assert.equal(validateAddressDraft({ line1: 'A', phone: 'x', pincode: 'y' }), 'line1');
});

test('whitespace is trimmed before checking', () => {
  assert.equal(validateAddressDraft({ line1: '  12 Main Rd  ', phone: ' 9876543210 ' }), null);
});

test('non-digits in phone or pincode are rejected', () => {
  assert.equal(validateAddressDraft({ line1: '12 Main Rd', phone: '98765-43210' }), 'phone');
  assert.equal(validateAddressDraft({ line1: '12 Main Rd', pincode: '34150a' }), 'pincode');
});
