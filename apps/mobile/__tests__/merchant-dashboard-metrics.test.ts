/**
 * Shop Today metrics — row 36 regression (docs/BUG_SCAN_2026-12-22.md).
 *
 * Three defects: (1) the status buckets had no 'placed', so every brand-new
 * order fell into the final else and was counted as DISPATCHED; (2) store
 * discovery scanned the first 20 active stores, so an owner whose shop
 * ranked past 20 saw an empty dashboard; (3) the day started at 05:30 IST
 * instead of midnight. (1) is pinned against the pure builder here; (2) and
 * (3) are query-shape properties of the hook, asserted at the source the way
 * the neighbouring suites do.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildMetrics,
  type DayOrderRow,
  type StoreRow,
} from '../src/features/merchant/merchantDashboardMetrics.ts';

const here = dirname(fileURLToPath(import.meta.url));

const store: StoreRow = {
  id: 'store-1',
  name: 'Kirana One',
  address_line1: 'Station Road',
  is_open: true,
  city: 'Makrana',
};

function order(status: string): DayOrderRow {
  return {
    status,
    payment_method: 'upi',
    total_paise: 10_000,
    placed_at: new Date().toISOString(),
  };
}

test('row 36: a brand-new (placed) order counts as pending, never dispatched', () => {
  const m = buildMetrics(store, {}, [order('placed')], '');
  assert.equal(m.pendingOrdersCount, 1);
  assert.equal(m.dispatchedOrdersCount, 0);
});

test('row 36: each kitchen status lands in its own bucket', () => {
  const m = buildMetrics(
    store,
    {},
    [
      order('payment_pending'),
      order('accepted'),
      order('preparing'),
      order('ready_for_pickup'),
      order('out_for_delivery'),
      order('delivered'),
      order('cancelled'),
    ],
    '',
  );
  assert.equal(m.pendingOrdersCount, 1);
  assert.equal(m.packingOrdersCount, 2);
  assert.equal(m.dispatchedOrdersCount, 2);
  assert.equal(m.deliveredOrdersCount, 1);
});

test('row 36: an unknown future status awaits attention, never "dispatched"', () => {
  const m = buildMetrics(store, {}, [order('some_future_status')], '');
  assert.equal(m.pendingOrdersCount, 1);
  assert.equal(m.dispatchedOrdersCount, 0);
});

test('row 36: store discovery is owner-scoped, not a first-20 active scan', () => {
  const hook = readFileSync(
    join(here, '../src/features/merchant/hooks/useMerchantDashboard.ts'),
    'utf8',
  );
  assert.match(hook, /\.in\('merchant_id', merchantIds\)/);
  assert.doesNotMatch(hook, /\.eq\('is_active', true\)/);
  assert.doesNotMatch(hook, /\.limit\(20\)/);
});

test('row 36: the dashboard day is the IST calendar day', () => {
  const hook = readFileSync(
    join(here, '../src/features/merchant/hooks/useMerchantDashboard.ts'),
    'utf8',
  );
  assert.match(hook, /istStartOfDayIso\(\)/);
});
