/**
 * One delivery rule, three implementations — this test keeps them honest.
 *
 * The app renders `DELIVERY_RULE` (₹30 / ₹15 / free at ₹299). Migration 124's
 * `delivery_fee_for_cart()` implements the same ladder in SQL, and its header says
 * the two must change together. The legacy charging path
 * (`create_checkout_order`, migrations 025/044/045, reached from the app through
 * the `checkout-create-order` edge function) still prices by **distance**:
 *
 *     0–3 km ₹25 · 3–6 km ₹30 · 6–10 km ₹50, free at the zone threshold (₹199)
 *     and free in the launch month
 *
 * That is a different rule, and it is the one that actually charges today,
 * because 124 is not applied in production. The consequence is on the screen:
 * a ₹250 cart 2 km away shows "₹15" on the meter and "₹25" in the bill beneath it.
 *
 * The server side of this is a migration and a production apply, not a client
 * edit — so this test pins what IS in the repo (the 124 ladder must match
 * `DELIVERY_RULE`) and records the legacy slabs so the drift cannot be forgotten
 * or silently "fixed" by editing one number.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  DELIVERY_RULE,
  deliveryFeePaise,
  orderTotal,
} from '../../../packages/shared/src/pricing/deliveryFee.ts';

const read = (path: string): string =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const PLACE_ORDER = read('infrastructure/database/124_place_order.sql');
const LEGACY = read('infrastructure/database/045_wave_a_followup.sql');

test('the ladder is the founder rule, with both boundaries pinned', () => {
  assert.deepEqual(
    DELIVERY_RULE.map((r) => [r.minCartPaise, r.feePaise]),
    [
      [0, 3_000],
      [19_900, 1_500],
      [29_900, 0],
    ],
  );
  assert.equal(deliveryFeePaise(19_899), 3_000);
  assert.equal(deliveryFeePaise(19_900), 1_500);
  assert.equal(deliveryFeePaise(29_898), 1_500);
  assert.equal(deliveryFeePaise(29_900), 0);
  assert.equal(orderTotal(0).totalPaise, 0, 'an empty cart is not billed');
});

test('migration 124 charges the same ladder the app renders', () => {
  const branch = PLACE_ORDER.match(
    /CREATE OR REPLACE FUNCTION public\.delivery_fee_for_cart[\s\S]*?\$\$;/,
  );
  assert.ok(branch, 'delivery_fee_for_cart() is missing from 124');
  const sql = branch[0];
  const at299 = sql.match(/>= 29900 THEN (\d+)/);
  const at199 = sql.match(/>= 19900 THEN (\d+)/);
  const below = sql.match(/ELSE (\d+)/);
  assert.ok(at299 && at199 && below, 'the CASE branches changed shape — update this test');
  assert.deepEqual(
    [Number(below[1]), Number(at199[1]), Number(at299[1])],
    DELIVERY_RULE.map((r) => r.feePaise),
  );
});

test('the legacy distance slabs are still what charges, and are recorded here', () => {
  /* If this ever stops matching, the live charging path changed and the doc plus
   * this test must change with it — silently dropping the check would hide a fee
   * change from the only place that knows the app's promise. */
  assert.match(LEGACY, /v_distance_m <= 3000 THEN\s*\n\s*v_delivery_fee_paise := 2500;/);
  assert.match(LEGACY, /v_distance_m <= 6000 THEN\s*\n\s*v_delivery_fee_paise := 3000;/);
  assert.match(LEGACY, /v_delivery_fee_paise := 5000;/);
  assert.match(LEGACY, /v_payable_products >= v_zone\.free_delivery_threshold_paise/);
});

test('the divergence is real, not theoretical', () => {
  /* Legacy branch, restated here so the difference is arithmetic rather than an
   * opinion. Free at the zone threshold (₹199 payable), else by distance. */
  const legacyFee = (cartPaise: number, distanceM: number): number => {
    if (cartPaise >= 19_900) return 0;
    if (distanceM <= 3_000) return 2_500;
    if (distanceM <= 6_000) return 3_000;
    return 5_000;
  };

  /* A ₹250 cart 2 km away: the meter promises ₹15, the till charges nothing. */
  assert.equal(deliveryFeePaise(25_000), 1_500);
  assert.equal(legacyFee(25_000, 2_000), 0);

  /* A ₹150 cart 2 km away: the meter promises ₹30, the till charges ₹25. */
  assert.equal(deliveryFeePaise(15_000), 3_000);
  assert.equal(legacyFee(15_000, 2_000), 2_500);

  /* Same cart, 8 km: ₹50. One cart, three answers on one screen. */
  assert.equal(legacyFee(15_000, 8_000), 5_000);
});

test('the offline bill uses the same ladder as the meter', () => {
  /* `computeLocalCartTotalsPaise` used the zone base fee with its own threshold,
   * so before the preview loaded the bill said ₹20 and free at ₹199 while the
   * meter above it said ₹30 and free at ₹299. One screen, two stories. */
  const src = readFileSync(new URL('../src/store/useAppStore.ts', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export function computeLocalCartTotalsPaise'));
  /* Comments in the function explain the old rule and name it; only code counts. */
  const fn = body
    .slice(0, body.indexOf('\n}\n'))
    .split('\n')
    .filter((line) => !/^\s*(\/\*|\*|\/\/)/.test(line))
    .join('\n');
  assert.match(
    fn,
    /deliveryFeePaise(For)?\(/,
    'computeLocalCartTotalsPaise must price delivery from the shared rule',
  );
  assert.doesNotMatch(
    fn,
    /baseDeliveryFeePaise|freeDeliveryThresholdPaise/,
    'the offline bill was pricing off the zone while the meter priced off the ladder',
  );
});
