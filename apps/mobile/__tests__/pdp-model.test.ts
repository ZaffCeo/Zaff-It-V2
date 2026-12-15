import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LOW_STOCK_AT,
  buildPackOptions,
  discountPercent,
  packRoot,
  stockState,
  unitMagnitude,
  type PackOption,
} from '../src/features/catalog/pdp/pdpModel.ts';
import {
  RESTOCK_ALERT_MAX,
  RESTOCK_ALERT_TTL_MS,
  clearAlert,
  hasAlert,
  pruneAlerts,
  setAlert,
  type RestockAlert,
} from '../src/features/catalog/pdp/restockAlert.ts';

const pack = (over: Partial<PackOption> = {}): PackOption => ({
  productId: 'p-500',
  unitLabel: '500 g',
  sellingPricePaise: 3900,
  mrpPaise: 5000,
  availableToSell: 4,
  ...over,
});

test('a pack size is stripped, so one fruit in two sizes is one item', () => {
  assert.equal(packRoot('Zaff Fresh Guava (Amrud)', '500 g'), 'zaff fresh guava amrud');
  assert.equal(packRoot('Zaff Fresh Guava 1 kg', '1 kg'), 'zaff fresh guava');
  // …and two different fruits never collapse into one.
  assert.notEqual(
    packRoot('Amul Gold Full Cream Milk', '500 ml'),
    packRoot('Amul Taaza Toned Milk', '500 ml'),
  );
});

test('discount is 0 rather than negative or NaN when there is none', () => {
  assert.equal(discountPercent(5000, 3900), 22);
  assert.equal(discountPercent(3900, 3900), 0);
  assert.equal(discountPercent(3000, 3900), 0);
  assert.equal(discountPercent(0, 0), 0);
  assert.equal(discountPercent(Number.NaN, 100), 0);
});

test('stock state has one boundary and it is the low-stock courtesy', () => {
  assert.equal(stockState(0), 'out');
  assert.equal(stockState(-3), 'out');
  assert.equal(stockState(1), 'low');
  assert.equal(stockState(LOW_STOCK_AT), 'low');
  assert.equal(stockState(LOW_STOCK_AT + 1), 'in');
});

test('pack options keep the current pack, drop duplicates and sort by size', () => {
  const options = buildPackOptions(pack({ unitLabel: '500 g' }), [
    pack({ productId: 'p-1kg', unitLabel: '1 kg', sellingPricePaise: 7200 }),
    pack({ productId: 'p-250g', unitLabel: '250 g', sellingPricePaise: 2200 }),
    pack({ productId: 'p-dup', unitLabel: '500 G' }),
  ]);
  assert.deepEqual(
    options.map((o) => o.unitLabel),
    ['250 g', '500 g', '1 kg'],
  );
});

test('a product with no siblings still offers its own pack', () => {
  const options = buildPackOptions(pack(), []);
  assert.equal(options.length, 1);
  assert.equal(options[0].productId, 'p-500');
});

test('unit magnitude orders grams and kilograms on one scale', () => {
  assert.equal(unitMagnitude('250 g'), 250);
  assert.equal(unitMagnitude('1 kg'), 1000);
  assert.equal(unitMagnitude('500 ml'), 500);
  assert.equal(unitMagnitude('1 unit'), null);
});

const NOW = 1_760_000_000_000;
const alert = (productId: string, at = NOW): RestockAlert => ({ productId, at, qtyThen: 0 });

test('an alert is remembered once per product, newest first', () => {
  let alerts: RestockAlert[] = [];
  alerts = setAlert(alerts, alert('a'), NOW);
  alerts = setAlert(alerts, alert('b', NOW + 10), NOW + 10);
  alerts = setAlert(alerts, alert('a', NOW + 20), NOW + 20);
  assert.deepEqual(
    alerts.map((a) => a.productId),
    ['a', 'b'],
  );
  assert.ok(hasAlert(alerts, 'a', NOW + 30));
  assert.ok(!hasAlert(alerts, 'c', NOW + 30));
});

test('an alert older than the TTL is not an alert', () => {
  const old = [alert('a', NOW - RESTOCK_ALERT_TTL_MS - 1)];
  assert.deepEqual(pruneAlerts(old, NOW), []);
  assert.ok(!hasAlert(old, 'a', NOW));
});

test('an alert from the future is dropped, not treated as fresh', () => {
  assert.deepEqual(pruneAlerts([alert('a', NOW + 60_000)], NOW), []);
});

test('clearing removes one product and nothing else', () => {
  const alerts = [alert('a'), alert('b')];
  assert.deepEqual(
    clearAlert(alerts, 'a', NOW).map((a) => a.productId),
    ['b'],
  );
});

test('the list is capped so a device cannot collect alerts forever', () => {
  let alerts: RestockAlert[] = [];
  for (let i = 0; i < RESTOCK_ALERT_MAX + 25; i += 1) {
    alerts = setAlert(alerts, alert(`p-${i}`, NOW + i), NOW + i);
  }
  assert.equal(alerts.length, RESTOCK_ALERT_MAX);
});
