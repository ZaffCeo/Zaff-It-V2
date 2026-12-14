/**
 * The meter's arithmetic, at every boundary that costs the customer money.
 *
 * ₹199 and ₹299 are not round numbers in a spec — they are the two places a
 * cart either pays ₹15 or pays nothing. An off-by-one here is a doorstep
 * argument, so each boundary is tested from both sides.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deliveryGoal } from '../../../packages/shared/src/pricing/deliveryGoal.ts';
import { deliveryFeePaise } from '../../../packages/shared/src/pricing/deliveryFee.ts';

test('the meter never disagrees with the fee table', () => {
  for (let cart = 500; cart <= 40_000; cart += 500) {
    const goal = deliveryGoal(cart);
    assert.equal(goal.feePaise, deliveryFeePaise(cart), `fee mismatch at ${cart}`);
  }
  // ₹0 is the documented exception: no items, nothing to collect.
  assert.equal(deliveryGoal(0).feePaise, 0);
});

test('the ₹199 boundary, from both sides', () => {
  const below = deliveryGoal(19_899);
  assert.equal(below.feePaise, 3_000);
  assert.equal(below.remainingPaise, 1);
  assert.equal(below.nextFeePaise, 1_500);
  assert.equal(below.savesPaise, 1_500);
  assert.equal(below.tier, 'two-steps-away');

  const at = deliveryGoal(19_900);
  assert.equal(at.feePaise, 1_500);
  assert.equal(at.remainingPaise, 10_000);
  assert.equal(at.nextFeePaise, 0);
  assert.equal(at.tier, 'one-step-away');
  assert.ok(at.progress > 0 && at.progress < 1);
});

test('the ₹299 boundary, from both sides', () => {
  const below = deliveryGoal(29_899);
  assert.equal(below.feePaise, 1_500);
  assert.equal(below.remainingPaise, 1);
  assert.equal(below.unlocked, false);

  const at = deliveryGoal(29_900);
  assert.equal(at.feePaise, 0);
  assert.equal(at.unlocked, true);
  assert.equal(at.remainingPaise, 0);
  assert.equal(at.tier, 'free');
  assert.equal(at.nextThresholdPaise, null);
});

test('an empty cart is not a free delivery, and never says "add ₹0"', () => {
  const empty = deliveryGoal(0);
  assert.equal(empty.tier, 'empty');
  assert.equal(empty.unlocked, false);
  assert.equal(empty.feePaise, 0, 'an empty cart is not billed delivery');
  assert.ok(empty.remainingPaise > 0, 'an empty cart must still have a goal');
  assert.equal(empty.progress, 0);
});

test('progress only moves forward as the cart grows', () => {
  let last = -1;
  for (let cart = 0; cart <= 32_000; cart += 100) {
    const { progress } = deliveryGoal(cart);
    assert.ok(progress >= 0 && progress <= 1, `progress out of range at ${cart}`);
    assert.ok(
      progress >= last - 1e-9,
      `progress went backwards at ₹${cart / 100} (${last.toFixed(3)} -> ${progress.toFixed(3)})`,
    );
    last = progress;
  }
  assert.equal(deliveryGoal(29_900).progress, 1);
});

test('nonsense input cannot produce a negative remaining amount', () => {
  for (const value of [Number.NaN, -1, -999_999, Number.POSITIVE_INFINITY]) {
    const goal = deliveryGoal(value);
    assert.ok(Number.isFinite(goal.cartPaise) && goal.cartPaise >= 0, `bad cart for ${value}`);
    assert.ok(goal.remainingPaise >= 0, `negative remaining for ${value}`);
    assert.ok(goal.progress >= 0 && goal.progress <= 1, `bad progress for ${value}`);
  }
});

/**
 * A source ratchet, because the bug this replaces was not arithmetic — it was
 * duplication. The home sheet used `zone.freeDeliveryThresholdPaise - subtotal`
 * while the bill used `DELIVERY_RULE`, so the promise and the charge could
 * disagree. Two numbers that must agree should have one expression.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

test('no screen invents its own free-delivery shortfall', () => {
  const offenders = sourceFiles(SRC).filter((file) =>
    /freeDeliveryThresholdPaise\s*-/.test(readFileSync(file, 'utf8')),
  );
  assert.deepEqual(
    offenders.map((f) => f.slice(SRC.length + 1)),
    [],
    'a screen is subtracting a zone threshold to promise free delivery; use deliveryGoal()',
  );
});

test('both places that nag about free delivery read the same value object', () => {
  const home = readFileSync(join(SRC, 'screens/customer/home/CustomerHomeScreen.tsx'), 'utf8');
  const cart = readFileSync(join(SRC, 'screens/customer/cart/CartCheckoutScreen.tsx'), 'utf8');
  assert.ok(home.includes('deliveryGoal('), 'home shortfall must come from deliveryGoal');
  assert.ok(cart.includes('FreeDeliveryMeter'), 'cart bill must render the shared meter');
});
