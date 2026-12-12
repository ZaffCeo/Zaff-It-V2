/**
 * The fulfilment planner: one basket, several shops, and the decision the
 * customer never has to make.
 *
 * What is asserted here is not "the maths works" but the promises the screen
 * makes:
 *
 *   - nothing is dropped without a sentence explaining it;
 *   - a closed shop does not block the shops that are open;
 *   - two near shops become one trip, two far shops become two deliveries;
 *   - one trip pays one fee, a split pays each;
 *   - the plan is stable, and it never invents an ETA.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_PICKUP_SPREAD_KM,
  basketIsAccountedFor,
  distanceKm,
  planFulfilment,
  plannedStoreIds,
  type BasketLine,
  type BasketStore,
} from '../src/features/cart/logic/multiStorePlan.ts';

const store = (over: Partial<BasketStore> & { storeId: string }): BasketStore => ({
  name: `Store ${over.storeId}`,
  isOpen: true,
  minOrderPaise: 0,
  deliveryFeePaise: 2000,
  prepMinutes: 10,
  lat: 27.4,
  lng: 74.7,
  ...over,
});

const line = (storeId: string, unitPricePaise = 5000, quantity = 1): BasketLine => ({
  storeId,
  productId: `p-${storeId}`,
  quantity,
  unitPricePaise,
});

test('one shop is one trip, one fee', () => {
  const plan = planFulfilment({
    lines: [line('a'), line('a', 2000, 2)],
    stores: [store({ storeId: 'a', deliveryFeePaise: 2500 })],
  });
  assert.equal(plan.mode, 'single_rider_route');
  assert.equal(plan.legs.length, 1);
  assert.equal(plan.deliveryFeePaise, 2500);
  assert.equal(plan.subtotalPaise, 5000 + 4000);
});

test('two near shops become one rider route, charged one fee', () => {
  const plan = planFulfilment({
    lines: [line('a'), line('b')],
    stores: [
      store({ storeId: 'a', deliveryFeePaise: 2500, lat: 27.4, lng: 74.7 }),
      store({ storeId: 'b', deliveryFeePaise: 1900, lat: 27.405, lng: 74.705 }),
    ],
  });
  assert.equal(plan.mode, 'single_rider_route');
  assert.deepEqual(
    plan.legs.map((leg) => leg.storeId),
    ['a', 'b'],
  );
  assert.equal(plan.deliveryFeePaise, 2500, 'one trip charges the larger fee, not both');
});

test('two shops far apart split into deliveries, each with its own fee', () => {
  /* ~6 km apart: outside the single-trip spread. */
  const plan = planFulfilment({
    lines: [line('a'), line('b')],
    stores: [
      store({ storeId: 'a', lat: 27.4, lng: 74.7, deliveryFeePaise: 2000 }),
      store({ storeId: 'b', lat: 27.455, lng: 74.7, deliveryFeePaise: 3000 }),
    ],
  });
  assert.equal(plan.mode, 'split_delivery');
  assert.equal(plan.deliveryFeePaise, 5000);
  assert.equal(plan.reasonCode, 'split_by_distance');
});

test('four shops are never one trip, however close', () => {
  const plan = planFulfilment({
    lines: [line('a'), line('b'), line('c'), line('d')],
    stores: ['a', 'b', 'c', 'd'].map((storeId) => store({ storeId, lat: 27.4, lng: 74.7 })),
  });
  assert.equal(plan.mode, 'split_delivery');
});

test('a closed shop does not block the open ones — it gets a sentence', () => {
  const plan = planFulfilment({
    lines: [line('open'), line('shut')],
    stores: [
      store({ storeId: 'open', name: 'Zaff Fresh godown' }),
      store({ storeId: 'shut', name: 'Makrana Super Kirana', isOpen: false }),
    ],
  });
  assert.equal(plan.mode, 'single_rider_route');
  assert.deepEqual(plannedStoreIds(plan), ['open']);
  const caveat = plan.caveats.find((entry) => entry.storeId === 'shut');
  assert.ok(caveat);
  assert.equal(caveat.kind, 'closed');
  assert.equal(plan.deliveryFeePaise, 2000, 'the closed shop is not charged');
});

test('a shop below its minimum is explained, not silently removed', () => {
  const plan = planFulfilment({
    lines: [line('a', 1000)],
    stores: [store({ storeId: 'a', name: 'Kirana', minOrderPaise: 4900 })],
  });
  assert.equal(plan.mode, 'empty');
  assert.equal(plan.caveats[0]?.kind, 'below_minimum');
});

test('an empty basket is empty, not an error', () => {
  const plan = planFulfilment({ lines: [], stores: [store({ storeId: 'a' })] });
  assert.equal(plan.mode, 'empty');
  assert.equal(plan.reasonCode, 'empty_basket');
});

test('every line is either planned or explained', () => {
  const lines = [line('a'), line('b'), line('c')];
  const plan = planFulfilment({
    lines,
    stores: [
      store({ storeId: 'a' }),
      store({ storeId: 'b', isOpen: false }),
      /* 'c' is unknown on purpose. */
    ],
  });
  assert.equal(basketIsAccountedFor(lines, plan), true);
});

test('the plan is deterministic and carries no ETA', () => {
  const input = {
    lines: [line('a'), line('b')],
    stores: [store({ storeId: 'a', prepMinutes: 12 }), store({ storeId: 'b', prepMinutes: 8 })],
  };
  assert.deepEqual(planFulfilment(input), planFulfilment(input));
  assert.equal('etaMinutes' in planFulfilment(input), false);
});

test('the shop that packs first is collected first, however close the other is', () => {
  const plan = planFulfilment({
    lines: [line('slow'), line('quick')],
    stores: [
      store({ storeId: 'slow', name: 'Slow', prepMinutes: 25, lat: 27.4, lng: 74.7 }),
      store({ storeId: 'quick', name: 'Quick', prepMinutes: 5, lat: 27.401, lng: 74.7 }),
    ],
  });
  assert.equal(
    plan.legs[0]?.storeId,
    'quick',
    'a rider must not wait at the slow shop while the quick one is already bagged',
  );
  assert.ok(plan.legs.every((leg) => leg.pickupOrder >= 1));
});

test('distance is haversine and symmetric', () => {
  const a = { lat: 27.4, lng: 74.7 };
  const b = { lat: 27.455, lng: 74.7 };
  const d = distanceKm(a, b);
  assert.ok(d > 6 && d < 6.2, `expected ~6.1 km, got ${d}`);
  assert.ok(Math.abs(d - distanceKm(b, a)) < 1e-9);
  assert.ok(MAX_PICKUP_SPREAD_KM < 6);
});
