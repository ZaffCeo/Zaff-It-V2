import assert from 'node:assert/strict';
import test from 'node:test';

import { codAvailabilityFor } from '../src/features/checkout/codAvailability.ts';

const status = {
  codAvailable: true,
  explanation: 'Cash on Delivery is available.',
  activeCodOrders: 1,
  maxCodOrders: 2,
  highValueThresholdPaise: 500000,
};

test('the kill switch beats a server that says cash is fine', () => {
  /* The two inputs are independent: shield may have cleared this customer, and the
   * platform can still have taken COD away for the whole zone. The switch wins. */
  assert.deepEqual(codAvailabilityFor(true, status), { available: false, reason: null });
});

test('a switched-off zone shows no Shield prose', () => {
  const verdict = codAvailabilityFor(true, {
    ...status,
    codAvailable: false,
    explanation: 'Too many unpaid orders.',
  });
  assert.equal(verdict?.reason, null, 'the customer did nothing wrong here, so no accusation');
});

test('a failed status probe does not remove a payment method', () => {
  assert.equal(
    codAvailabilityFor(false, null),
    undefined,
    'undefined = selector default (available)',
  );
});

test('a server verdict is passed through with its own sentence', () => {
  const verdict = codAvailabilityFor(false, {
    ...status,
    codAvailable: false,
    explanation: 'Two cash orders are already open.',
  });
  assert.deepEqual(verdict, {
    available: false,
    reason: 'Two cash orders are already open.',
    activeOrders: 1,
    maxOrders: 2,
    highValueThresholdPaise: 500000,
  });
});

test('a null threshold is omitted rather than sent as null', () => {
  const verdict = codAvailabilityFor(false, { ...status, highValueThresholdPaise: null });
  assert.equal('highValueThresholdPaise' in (verdict ?? {}), false);
});
