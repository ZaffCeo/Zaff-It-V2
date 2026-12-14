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
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  EMPTY_CASH_POSITION,
  EMPTY_EARNINGS,
  codState,
  daysWaiting,
  depositCheck,
  isEmptyEarnings,
  openDeposits,
  parseCashPosition,
  parseRiderEarnings,
  perDeliveryPaise,
  shortfallNotice,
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
    {
      order_id: 'a1111111-1111-4111-8111-111111111111',
      order_number: 'ZAF-90001',
      cod_paise: 59_000,
      delivered_at: '2026-11-25T10:00:00Z',
    },
    {
      order_id: 'b2222222-2222-4222-8222-222222222222',
      order_number: 'ZAF-90002',
      cod_paise: 65_000,
      delivered_at: '2026-11-25T12:30:00Z',
    },
  ],
  deposits: [
    {
      id: 'd1',
      status: 'verified',
      amount_paise: 30_000,
      orders: 2,
      deposit_date: '2026-11-20',
      created_at: '2026-11-19T18:00:00Z',
      verified_at: '2026-11-20T09:00:00Z',
      note: null,
    },
    {
      id: 'd2',
      status: 'pending',
      amount_paise: 12_000,
      orders: 1,
      deposit_date: null,
      created_at: '2026-11-24T18:00:00Z',
      verified_at: null,
      note: 'Counted at counter',
    },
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
  const e = parseRiderEarnings({
    cod_orders: [{ cod_paise: 5_000 }, { order_id: 'x', cod_paise: 1_000 }],
  });
  assert.equal(e.codOrders.length, 1);
  assert.equal(e.codOrders[0]?.orderNumber, 'x');
});

test('a deposit selection totals exactly what was selected', () => {
  const e = parseRiderEarnings(PAYLOAD);
  const one = depositCheck(e.codOrders, [e.codOrders[0]!.orderId]);
  assert.equal(one.ok, true);
  assert.equal(one.amountPaise, 59_000);

  const both = depositCheck(
    e.codOrders,
    e.codOrders.map((o) => o.orderId),
  );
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
  const orders: CodOrder[] = [{ orderId: 'z', orderNumber: 'Z', codPaise: 0, deliveredAt: null }];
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
  assert.deepEqual(
    openDeposits(e).map((d) => d.id),
    ['d2'],
  );
});

test('days waiting is whole days and never negative', () => {
  const e = parseRiderEarnings(PAYLOAD);
  const now = Date.parse('2026-11-26T18:00:00Z');
  assert.equal(daysWaiting(e.deposits[1]!, now), 2);
  assert.equal(daysWaiting(e.deposits[1]!, Date.parse('2026-11-20T00:00:00Z')), 0);
  assert.equal(daysWaiting({ ...e.deposits[1]!, createdAt: 'not a date' }, now), 0);
});

/* ------------------------------------------------------------------ *
 * The cash position: `my_cash_position()` (087)
 *
 * The order list cannot answer "is the platform short of cash from me?" — that
 * lives on `shield_cod_collections.status = 'shortfall'`, which reconciliation
 * writes. Before this read the screen said "Cash in hand: ₹0" to a rider whose
 * deposit had come up ₹200 short, so the numbers below are the only place the
 * rider ever learns.
 * ------------------------------------------------------------------ */

const CASH_POSITION = {
  cash_in_hand_paise: 124_000,
  open_shortfall_paise: 20_000,
  undeposited_orders: 2,
  message: 'You are holding ₹1,240 across 2 orders. ₹200 is short from an earlier deposit.',
};

test('cash position parses its four fields', () => {
  assert.deepEqual(parseCashPosition(CASH_POSITION), {
    cashInHandPaise: 124_000,
    openShortfallPaise: 20_000,
    undepositedOrders: 2,
    message: CASH_POSITION.message,
  });
});

test('a malformed cash position reads as empty, never as a shortfall', () => {
  /* The safe direction: a broken read must not scare a rider who owes nothing. */
  for (const bad of [null, undefined, 'nope', 42, [], { open_shortfall_paise: -5 }]) {
    assert.equal(parseCashPosition(bad).openShortfallPaise, 0, String(bad));
  }
  assert.equal(parseCashPosition(null), EMPTY_CASH_POSITION);
});

test('paise are integers and negatives collapse to zero', () => {
  const p = parseCashPosition({
    cash_in_hand_paise: 12.7,
    open_shortfall_paise: '-300',
    undeposited_orders: null,
    message: 9,
  });
  assert.equal(p.cashInHandPaise, 12);
  assert.equal(p.openShortfallPaise, 0);
  assert.equal(p.undepositedOrders, 0);
  assert.equal(p.message, '');
});

test('the shortfall line appears for one paisa and disappears for zero or unknown', () => {
  assert.deepEqual(shortfallNotice({ ...EMPTY_CASH_POSITION, openShortfallPaise: 1 }), {
    amountPaise: 1,
  });
  assert.equal(shortfallNotice({ ...EMPTY_CASH_POSITION, openShortfallPaise: 0 }), null);
  assert.equal(shortfallNotice(null), null);
  assert.equal(shortfallNotice(undefined), null);
  assert.equal(shortfallNotice(parseCashPosition('broken')), null);
});

/* ------------------------------------------------------------------ *
 * The wiring itself — the audit's tooling cannot see a client caller that
 * was never written, so these three assertions are the audit for this RPC.
 * ------------------------------------------------------------------ */

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, '..', '..', '..', p), 'utf8');
const code = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

test('the rider earnings hook reads my_cash_position without letting it break the screen', () => {
  const hook = code(read('apps/mobile/src/features/rider/hooks/useRiderEarnings.ts'));
  assert.match(hook, /supabase\.rpc\('my_cash_position'\)/);
  /* Non-fatal: a rejection is swallowed rather than thrown into the screen's error. */
  assert.match(hook, /\.catch\(\(\) => null\)/);
  assert.match(hook, /cashPosition:\s*cashResult === null \|\| cashResult\.error/);
});

test('the screen draws the shortfall only when there is one', () => {
  const screen = code(read('apps/mobile/src/screens/rider/RiderEarningsScreen.tsx'));
  assert.match(screen, /const shortfall = shortfallNotice\(cashPosition\)/);
  assert.match(screen, /\{shortfall !== null && \(/);
  /* The amount comes from the RPC, formatted — never recomputed from the order list. */
  assert.match(screen, /money\(shortfall\.amountPaise\)/);
  /* The unwired screen never passed it; the live one must. */
  assert.match(screen, /cashPosition=\{feed\.cashPosition\}/);
});

test('the shortfall copy exists in all four dictionaries', () => {
  for (const locale of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const d = read(`apps/mobile/src/i18n/locales/${locale}.ts`);
    assert.match(d, /reShortfallTitle:/, locale);
    assert.match(d, /reShortfallBody:/, locale);
    /* The amount is a placeholder the view fills; a literal number would be a lie. */
    assert.match(d, /reShortfallTitle: '[^']*\{amount\}/, locale);
  }
});
