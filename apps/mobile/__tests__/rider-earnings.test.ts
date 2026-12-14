/**
 * Rider earnings: the payload parser and the deposit selection.
 *
 * The rider app had no earnings screen at all — the `RiderEarnings` tab was
 * hosting the handover OTP screen, so a rider could not see what they had earned
 * or how much cash they were holding. The RPC (`my_rider_earnings`) was already
 * deployed and tested by SQL; what was missing was a client that reads it without
 * guessing.
 *
 * These tests exist because both halves fail silently. A parser that coerces
 * garbage to 0 shows "₹0 earned" to a rider who earned ₹840; a deposit check that
 * accepts a partial selection gets rejected by the server after the rider has
 * already counted the notes into an envelope.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EMPTY_EARNINGS,
  codState,
  daysWaiting,
  depositCheck,
  isEmptyEarnings,
  openDeposits,
  parseRiderEarnings,
  perDeliveryPaise,
  type CodOrder,
  type RiderEarnings,
} from '../src/features/rider/earnings-types.ts';

const PAYLOAD = {
  today_payout_paise: 8400,
  today_tasks: 4,
  week_payout_paise: 42_000,
  total_payout_paise: 512_300,
  pending_cod_paise: 124_000,
  overdue_cod: false,
  cod_orders: [
    { order_id: 'a1111111-1111-4111-8111-111111111111', order_number: 'ZAF-90001', cod_paise: 59_000, delivered_at: '2026-11-25T10:00:00Z' },
    { order_id: 'b2222222-2222-4222-8222-222222222222', order_number: 'ZAF-90002', cod_paise: 65_000, delivered_at: '2026-11-25T12:30:00Z' },
  ],
  deposits: [
    { id: 'd1', status: 'verified', amount_paise: 30_000, orders: 2, deposit_date: '2026-11-20', created_at: '2026-11-19T18:00:00Z', verified_at: '2026-11-20T09:00:00Z', note: null },
    { id: 'd2', status: 'pending', amount_paise: 12_000, orders: 1, deposit_date: null, created_at: '2026-11-24T18:00:00Z', verified_at: null, note: 'Counted at counter' },
  ],
};

test('a real payload survives parsing with its money intact', () => {
  const e = parseRiderEarnings(PAYLOAD);
  assert.equal(e.todayPayoutPaise, 8400);
  assert.equal(e.todayTasks, 4);
  assert.equal(e.weekPayoutPaise, 42_000);
  assert.equal(e.totalPayoutPaise, 512_300);
  assert.equal(e.codOrders.length, 2);
  assert.equal(e.deposits.length, 2);
  assert.equal(e.deposits[0]?.status, 'verified');
  assert.equal(e.deposits[1]?.note, 'Counted at counter');
});

test('the pending cash figure is the sum of the orders, not the payload claim', () => {
  const tampered = { ...PAYLOAD, pending_cod_paise: 1 };
  assert.equal(parseRiderEarnings(tampered).pendingCodPaise, 124_000);
});

test('garbage becomes zero, never NaN or a plausible wrong number', () => {
  for (const junk of [null, undefined, 42, 'payload', [], { today_payout_paise: 'lots' }]) {
    const e = parseRiderEarnings(junk);
    assert.deepEqual(
      Number.isNaN(e.todayPayoutPaise) || Number.isNaN(e.totalPayoutPaise),
      false,
      `NaN from ${JSON.stringify(junk)}`,
    );
  }
  assert.equal(parseRiderEarnings({ today_payout_paise: '8400' }).todayPayoutPaise, 0);
  assert.equal(parseRiderEarnings({ today_payout_paise: -5000 }).todayPayoutPaise, -5000);
});

test('an order without an id cannot be deposited and is dropped', () => {
  const e = parseRiderEarnings({ cod_orders: [{ cod_paise: 5_000 }, { order_id: 'x', cod_paise: 1_000 }] });
  assert.equal(e.codOrders.length, 1);
  assert.equal(e.codOrders[0]?.orderNumber, 'x');
});

test('a deposit selection totals exactly what was selected', () => {
  const e = parseRiderEarnings(PAYLOAD);
  const one = depositCheck(e.codOrders, [e.codOrders[0]!.orderId]);
  assert.equal(one.ok, true);
  assert.equal(one.amountPaise, 59_000);

  const both = depositCheck(e.codOrders, e.codOrders.map((o) => o.orderId));
  assert.equal(both.ok, true);
  assert.equal(both.amountPaise, 124_000);
});

test('nothing selected is a quiet state, not an error', () => {
  const e = parseRiderEarnings(PAYLOAD);
  const result = depositCheck(e.codOrders, []);
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, 'none');
});

test('a stale id from before a refresh cannot be deposited', () => {
  const e = parseRiderEarnings(PAYLOAD);
  const result = depositCheck(e.codOrders, ['stale-id-from-yesterday']);
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, 'none');
});

test('a zero-value selected order is refused before the network is touched', () => {
  const orders: CodOrder[] = [
    { orderId: 'z', orderNumber: 'Z', codPaise: 0, deliveredAt: null },
  ];
  const result = depositCheck(orders, ['z']);
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, 'invalid');
});

test('cash state distinguishes owed from overdue', () => {
  const owed = parseRiderEarnings(PAYLOAD);
  assert.equal(codState(owed), 'owed');
  assert.equal(codState({ ...owed, overdueCod: true }), 'overdue');
  assert.equal(codState({ ...owed, codOrders: [], pendingCodPaise: 0 }), 'none');
  assert.equal(codState(EMPTY_EARNINGS), 'none');
});

test('average per delivery is whole paise, null with no deliveries', () => {
  const e = parseRiderEarnings(PAYLOAD);
  assert.equal(perDeliveryPaise(e), 2100);
  assert.equal(perDeliveryPaise({ ...e, todayTasks: 0 }), null);
  assert.equal(perDeliveryPaise({ ...e, todayTasks: 3, todayPayoutPaise: 100 }), 33);
});

test('empty means empty, and one deposit is not empty', () => {
  assert.equal(isEmptyEarnings(EMPTY_EARNINGS), true);
  const e = parseRiderEarnings(PAYLOAD);
  assert.equal(isEmptyEarnings(e), false);
  assert.equal(isEmptyEarnings({ ...EMPTY_EARNINGS, deposits: e.deposits }), false);
});

test('only pending deposits are open', () => {
  const e: RiderEarnings = parseRiderEarnings(PAYLOAD);
  assert.deepEqual(openDeposits(e).map((d) => d.id), ['d2']);
});

test('days waiting is whole days and never negative', () => {
  const e = parseRiderEarnings(PAYLOAD);
  const now = Date.parse('2026-11-26T18:00:00Z');
  assert.equal(daysWaiting(e.deposits[1]!, now), 2);
  assert.equal(daysWaiting(e.deposits[1]!, Date.parse('2026-11-20T00:00:00Z')), 0);
  assert.equal(daysWaiting({ ...e.deposits[1]!, createdAt: 'not a date' }, now), 0);
});
