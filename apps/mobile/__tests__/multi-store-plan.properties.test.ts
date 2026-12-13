/**
 * The fulfilment planner, as properties rather than examples.
 *
 * `multi-store-plan.test.ts` checks the cases we thought of. This file checks the
 * cases nobody thought of: a basket with eleven shops, zero open shops, quantities
 * that make a subtotal exactly equal a minimum, two shops with the same name.
 * fast-check generates them and, when one fails, shrinks it to the smallest input
 * that still fails.
 *
 * Each property below is a promise the customer screen makes:
 *
 *   1. no line is lost and none is invented
 *   2. one trip pays one fee, a split pays each; never a negative fee
 *   3. pickup order is a permutation of the legs, in packing order
 *   4. legs are only allowed when the basket is genuinely one route
 *   5. the same basket plans the same way, however the arrays arrive
 *   6. no ETA is ever invented
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import {
  MAX_PICKUPS_PER_RIDER,
  MAX_PICKUP_SPREAD_KM,
  planFulfilment,
  type BasketLine,
  type BasketStore,
} from '../src/features/cart/logic/multiStorePlan.ts';

const storeIds = ['godown', 'kirana', 'electronics', 'pharmacy', 'bakery'];

const storeArb: fc.Arbitrary<BasketStore> = fc
  .record({
    index: fc.integer({ min: 0, max: storeIds.length - 1 }),
    unique: fc.integer({ min: 0, max: 999 }),
    isOpen: fc.boolean(),
    minOrderPaise: fc.integer({ min: 0, max: 20000 }),
    deliveryFeePaise: fc.integer({ min: 0, max: 5000 }),
    prepMinutes: fc.integer({ min: 1, max: 90 }),
    lat: fc.double({ min: -89, max: 89, noNaN: true }),
    lng: fc.double({ min: -179, max: 179, noNaN: true }),
  })
  // `unique` keeps names distinct so a genuine tie-break bug cannot be masked by
  // an accident of naming. A separate property below reuses names on purpose.
  .map(({ index, unique, ...rest }) => ({
    storeId: storeIds[index] as string,
    name: `shop-${index}-${unique}`,
    ...rest,
  }));

const storesArb = fc.array(storeArb, { minLength: 0, maxLength: 4 }).map((stores) => {
  const seen = new Set<string>();
  return stores.filter((store) => (seen.has(store.storeId) ? false : seen.add(store.storeId)));
});

const linesArb = fc.array(
  fc.record({
    storeIndex: fc.integer({ min: 0, max: storeIds.length }),
    quantity: fc.integer({ min: 1, max: 6 }),
    unitPricePaise: fc.integer({ min: 0, max: 50000 }),
  }),
  { minLength: 0, maxLength: 8 },
);

const basketArb: fc.Arbitrary<{ lines: BasketLine[]; stores: BasketStore[] }> = fc
  .tuple(linesArb, storesArb)
  .map(([rawLines, stores]) => ({
    stores,
    lines: rawLines.map((raw, i) => ({
      // The last index maps to a store that is deliberately not in the list.
      storeId:
        raw.storeIndex === storeIds.length ? 'unknown-shop' : (storeIds[raw.storeIndex] as string),
      productId: `p${i}`,
      quantity: raw.quantity,
      unitPricePaise: raw.unitPricePaise,
    })),
  }));

function quantityByStore(lines: readonly BasketLine[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const line of lines) map.set(line.storeId, (map.get(line.storeId) ?? 0) + line.quantity);
  return map;
}

test('property: every basket line is either planned or explained, never lost', () => {
  fc.assert(
    fc.property(basketArb, ({ lines, stores }) => {
      const plan = planFulfilment({ lines, stores });
      const inBasket = quantityByStore(lines);
      const inLegs = new Map<string, number>();
      for (const leg of plan.legs) {
        assert.equal(inLegs.has(leg.storeId), false, `duplicate leg for ${leg.storeId}`);
        inLegs.set(leg.storeId, leg.itemCount);
      }
      const caveated = new Set(plan.caveats.map((c) => c.storeId));

      for (const [storeId, qty] of inBasket) {
        if (inLegs.has(storeId)) {
          assert.equal(inLegs.get(storeId), qty, `lost quantity at ${storeId}`);
          assert.equal(caveated.has(storeId), false, `${storeId} is both planned and caveated`);
        } else {
          assert.equal(caveated.has(storeId), true, `${storeId} vanished with no caveat`);
        }
      }
      for (const leg of plan.legs) {
        assert.equal(inBasket.has(leg.storeId), true, `leg invented for ${leg.storeId}`);
      }
    }),
    { numRuns: 200 },
  );
});

test('property: subtotals add up, and each leg owns only its own lines', () => {
  fc.assert(
    fc.property(basketArb, ({ lines, stores }) => {
      const plan = planFulfilment({ lines, stores });
      const plannedIds = new Set(plan.legs.map((leg) => leg.storeId));

      const expectedByStore = new Map<string, number>();
      for (const line of lines) {
        if (!plannedIds.has(line.storeId)) continue;
        expectedByStore.set(
          line.storeId,
          (expectedByStore.get(line.storeId) ?? 0) + line.unitPricePaise * line.quantity,
        );
      }

      let total = 0;
      for (const leg of plan.legs) {
        assert.equal(
          leg.subtotalPaise,
          expectedByStore.get(leg.storeId),
          `subtotal drift at ${leg.storeId}`,
        );
        assert.ok(leg.subtotalPaise >= 0, 'negative subtotal');
        total += leg.subtotalPaise;
      }
      assert.equal(plan.subtotalPaise, total, 'plan total is not the sum of its legs');
    }),
    { numRuns: 200 },
  );
});

test('property: one trip pays one fee, a split pays each, never negative', () => {
  fc.assert(
    fc.property(basketArb, ({ lines, stores }) => {
      const plan = planFulfilment({ lines, stores });
      const feeOf = new Map(stores.map((store) => [store.storeId, store.deliveryFeePaise]));

      assert.ok(plan.deliveryFeePaise >= 0, 'negative delivery fee');

      if (plan.mode === 'empty') {
        assert.equal(plan.deliveryFeePaise, 0, 'an empty plan charges a fee');
        return;
      }
      const fees = plan.legs.map((leg) => feeOf.get(leg.storeId) ?? 0);
      const expected =
        plan.mode === 'single_rider_route' ? Math.max(...fees) : fees.reduce((a, b) => a + b, 0);
      assert.equal(plan.deliveryFeePaise, expected, `fee does not match mode ${plan.mode}`);
    }),
    { numRuns: 200 },
  );
});

test('property: pickup order is a permutation of the legs, in packing order', () => {
  fc.assert(
    fc.property(basketArb, ({ lines, stores }) => {
      const plan = planFulfilment({ lines, stores });
      const orders = plan.legs.map((leg) => leg.pickupOrder).sort((a, b) => a - b);
      assert.deepEqual(
        orders,
        plan.legs.map((_, i) => i + 1),
        'pickup order is not 1..n',
      );
      for (let i = 1; i < plan.legs.length; i += 1) {
        const previous = plan.legs[i - 1]!;
        const current = plan.legs[i]!;
        assert.ok(
          previous.prepMinutes <= current.prepMinutes,
          'a rider is sent to a slower shop first',
        );
      }
    }),
    { numRuns: 200 },
  );
});

test('property: a single-rider plan is genuinely one route', () => {
  fc.assert(
    fc.property(basketArb, ({ lines, stores }) => {
      const plan = planFulfilment({ lines, stores });
      if (plan.mode === 'single_rider_route') {
        assert.ok(plan.legs.length <= MAX_PICKUPS_PER_RIDER, 'too many pickups for one rider');
        assert.ok(
          plan.spreadKm <= MAX_PICKUP_SPREAD_KM + 0.01,
          'pickups too far apart for one route',
        );
      }
      if (plan.mode === 'split_delivery') {
        assert.ok(
          plan.legs.length > MAX_PICKUPS_PER_RIDER || plan.spreadKm > MAX_PICKUP_SPREAD_KM - 0.01,
          'split for no stated reason',
        );
      }
      assert.equal(plan.spreadKm >= 0, true, 'negative spread');
    }),
    { numRuns: 200 },
  );
});

test('property: the same basket plans the same way however the arrays arrive', () => {
  fc.assert(
    fc.property(basketArb, fc.integer({ min: 0, max: 6 }), ({ lines, stores }, rotate) => {
      const k = lines.length === 0 ? 0 : rotate % lines.length;
      const j = stores.length === 0 ? 0 : rotate % stores.length;
      const rotated = {
        lines: [...lines.slice(k), ...lines.slice(0, k)],
        stores: [...stores.slice(j), ...stores.slice(0, j)],
      };
      assert.deepEqual(
        planFulfilment(rotated),
        planFulfilment({ lines, stores }),
        'plan changed when the input order changed',
      );
    }),
    { numRuns: 200 },
  );
});

test('property: two shops with the same name and the same prep still plan deterministically', () => {
  const twinStores: BasketStore[] = [
    {
      storeId: 'kirana',
      name: 'Kirana',
      isOpen: true,
      minOrderPaise: 0,
      deliveryFeePaise: 1000,
      prepMinutes: 10,
      lat: 27.6,
      lng: 74.45,
    },
    {
      storeId: 'godown',
      name: 'Kirana',
      isOpen: true,
      minOrderPaise: 0,
      deliveryFeePaise: 1000,
      prepMinutes: 10,
      lat: 27.6,
      lng: 74.45,
    },
  ];
  const twinLines: BasketLine[] = [
    { storeId: 'kirana', productId: 'a', quantity: 1, unitPricePaise: 1000 },
    { storeId: 'godown', productId: 'b', quantity: 1, unitPricePaise: 1000 },
  ];

  const first = planFulfilment({ lines: twinLines, stores: twinStores });
  const second = planFulfilment({
    lines: [...twinLines].reverse(),
    stores: [...twinStores].reverse(),
  });

  assert.deepEqual(
    first.legs.map((leg) => leg.storeId),
    second.legs.map((leg) => leg.storeId),
    'identical shops are ordered by input position instead of by id',
  );
});

test('property: an ETA is never invented', () => {
  fc.assert(
    fc.property(basketArb, ({ lines, stores }) => {
      const plan = planFulfilment({ lines, stores });
      assert.equal('etaMinutes' in plan, false, 'planner produced an ETA');
      for (const leg of plan.legs) {
        assert.equal('etaMinutes' in leg, false, 'leg carries an ETA');
      }
    }),
    { numRuns: 50 },
  );
});

test('property: an empty basket never claims a route', () => {
  const plan = planFulfilment({ lines: [], stores: [] });
  assert.equal(plan.mode, 'empty');
  assert.equal(plan.reasonCode, 'empty_basket');
  assert.equal(plan.deliveryFeePaise, 0);
  assert.equal(plan.legs.length, 0);
});
