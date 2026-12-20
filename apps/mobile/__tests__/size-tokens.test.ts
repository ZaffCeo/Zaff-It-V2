/**
 * The structural sizes, held still — and the one piece of arithmetic everybody
 * gets wrong in their head.
 *
 * A design spec arrived with "small icons (16, 20, 24dp) must have hitSlop 12 to
 * reach 48×48". Three icons, one number, and it is only right for the largest of
 * them: 16 + 24 = 40, 20 + 24 = 44, 24 + 24 = 48. The 16dp one ends up four
 * short and nobody notices, because a missing four dp does not look like a bug —
 * it feels like "this app sometimes does not register my tap".
 *
 * So `hitSlopFor(size)` exists, and these tests state what it must do: reach the
 * floor for every icon on the ladder, never go below 4, and never disagree with
 * `SIZE` or `TOUCH_TARGETS`.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { GRID, SIZE, hitSlopFor, reachesTouchFloor } from '../../../packages/shared/src/premium.ts';
import { TOUCH_TARGETS } from '../../../packages/shared/src/tokens.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');

/** Every dp number in SIZE, flattened, so one test can check the whole block. */
function dpValues(): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const [key, value] of Object.entries(SIZE)) {
    if (typeof value === 'number') {
      out.push([key, value]);
      continue;
    }
    for (const [inner, innerValue] of Object.entries(value as Record<string, unknown>)) {
      if (typeof innerValue === 'number') out.push([`${key}.${inner}`, innerValue]);
    }
  }
  return out;
}

test('every structural size is on the 4dp grid', () => {
  for (const [name, value] of dpValues()) {
    // The grabber's radius is a pill sentinel, not a measurement.
    if (name === 'grabber.radius') continue;
    assert.equal(value % GRID, 0, `SIZE.${name} = ${value} is off the ${GRID}dp grid`);
  }
});

test('SIZE and TOUCH_TARGETS cannot drift apart', () => {
  assert.equal(SIZE.tabBar, TOUCH_TARGETS.tabBarHeight, 'the dock has two heights');
  assert.equal(SIZE.chipMinHeight, TOUCH_TARGETS.chipMinHeight, 'chips have two floors');
  assert.ok(
    SIZE.touchFloor >= TOUCH_TARGETS.minSize,
    `touchFloor ${SIZE.touchFloor} is below the ${TOUCH_TARGETS.minSize}dp platform minimum`,
  );
  assert.ok(SIZE.icon.tab <= SIZE.touchFloor, 'the tab icon is larger than its own target');
  assert.ok(SIZE.cartBar >= SIZE.touchFloor, 'the cart bar is shorter than a touch target');
});

test('hitSlopFor takes every icon on the ladder to the touch floor', () => {
  for (const size of Object.values(SIZE.icon)) {
    const slop = hitSlopFor(size);
    // A real icon is square: one number has to work in both axes.
    assert.equal(slop.top, slop.left, `hitSlopFor(${size}) is not symmetric`);
    assert.equal(slop.top, slop.bottom);
    assert.equal(slop.left, slop.right);
    assert.ok(
      reachesTouchFloor(size, slop.top),
      `a ${size}dp icon with ${slop.top}dp of slop is ${size + 2 * slop.top}dp, short of ${SIZE.touchFloor}`,
    );
  }
});

test('hitSlopFor answers the case the hand-written spec got wrong', () => {
  /* The spec's own numbers: blanket 12. Only the 24dp icon survives it. */
  assert.equal(reachesTouchFloor(16, 12), false, '16 + 2×12 = 40, and the spec called it 48');
  assert.equal(reachesTouchFloor(20, 12), false, '20 + 2×12 = 44, one short of the floor');
  assert.equal(reachesTouchFloor(24, 12), true, '24 + 2×12 = 48');

  /* The helper's answers, which all clear it. */
  assert.equal(16 + 2 * hitSlopFor(16).top, 48);
  assert.equal(20 + 2 * hitSlopFor(20).top, 48);
  assert.equal(24 + 2 * hitSlopFor(24).top, 48);
  /* A row's own height, not an icon: the same question, the same answer. */
  assert.equal(18 + 2 * hitSlopFor(18).top, 48);
});

test('hitSlopFor never returns zero, and never shrinks a large control', () => {
  assert.equal(
    hitSlopFor(SIZE.touchFloor).top,
    4,
    'an already-large control still gets breathing room',
  );
  assert.equal(hitSlopFor(120).top, 4, 'slop must not go negative on a big illustration');
  for (const size of [0, 4, 6, 8, 12, 16, 20, 24, 32, 44, 48]) {
    const slop = hitSlopFor(size).top;
    assert.ok(slop >= 4, `hitSlopFor(${size}) returned ${slop}`);
    assert.ok(Number.isInteger(slop), `hitSlopFor(${size}) returned a fractional dp`);
    assert.ok(reachesTouchFloor(size, slop), `${size}dp + ${slop}dp of slop misses the floor`);
  }
});

test('the two targets that were under the floor now ask the helper', () => {
  /*
   * Both were measured, not guessed: the carousel dots' pressable is a 22dp box
   * (6dp dot + 8dp of padding either side) and the rail's "See all" is a ~18dp text
   * row. With the literals they carried — 8 and 10 — they came to 38dp, which is
   * the tap that sometimes does not register.
   *
   * A file check, because these two are the only controls whose size an automated
   * reader can resolve with confidence; the rest of the sweep needs a device, and
   * pretending a regex measured 481 unresolved style arrays would be worse than
   * leaving them for the next pass.
   */
  for (const file of [
    'apps/mobile/src/components/WelcomeOffersSlider.tsx',
    'apps/mobile/src/features/home/components/FeedSlots.tsx',
  ]) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.ok(source.includes('hitSlopFor('), `${file} went back to a hand-guessed hitSlop`);
  }

  /* The old literals must not come back in those two files. */
  const dotsSource = readFileSync(
    join(ROOT, 'apps/mobile/src/components/WelcomeOffersSlider.tsx'),
    'utf8',
  );
  assert.ok(!/hitSlop=\{10\}/.test(dotsSource), 'the dots went back to hitSlop 10 (38dp)');
});
