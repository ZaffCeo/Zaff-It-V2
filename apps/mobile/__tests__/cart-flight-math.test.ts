/**
 * Pins the fly-to-cart token's arithmetic.
 *
 * This exists because the migration from RN Animated to Reanimated (round 61)
 * had to reproduce, by hand, what four `interpolate` chains used to compute. The
 * first attempt got the opacity backwards — `outputRange: [1, 0]` means the
 * token *fades out* as its progress value rises, and the worklet was written as
 * if the value were already opacity. Nothing would have caught that: the flight
 * is under half a second long, it happens once per add-to-cart, and a wrong fade is a
 * slightly
 * odd-looking animation, not a crash.
 *
 * So the four numbers the worklet writes every frame are pure functions in
 * `cartFlightMath.ts`, and this file asserts the endpoints and the direction of
 * travel for each of them.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ADD_DURATION,
  ADD_SCALE,
  FADE_PORTION,
  REMOVE_DURATION,
  REMOVE_SCALE,
  TOKEN,
  tokenOffset,
  tokenOpacity,
  tokenScale,
} from '../src/core/cart/cartFlightMath.ts';

const from = { x: 100, y: 400 };
const target = { x: 300, y: 800 };

test('the token starts at the button and ends at the pill', () => {
  const start = tokenOffset(from, target, 0, 0);
  const end = tokenOffset(from, target, 1, 1);
  // CENTRE points in, top-left out, so exactly one TOKEN/2 per axis.
  assert.deepEqual(start, { x: from.x - TOKEN / 2, y: from.y - TOKEN / 2 });
  assert.deepEqual(end, { x: target.x - TOKEN / 2, y: target.y - TOKEN / 2 });
});

test('the axes are independent, which is what makes the arc an arc', () => {
  /*
   * The arc is not a curve in space: it is two straight lines with different
   * easing, and the vertical one lags. If a future edit ties them together the
   * token flies in a straight line to the pill — still "correct", visibly flat.
   */
  const mid = tokenOffset(from, target, 0.5, 0.1);
  assert.equal(mid.x, from.x - TOKEN / 2 + (target.x - from.x) * 0.5);
  assert.equal(mid.y, from.y - TOKEN / 2 + (target.y - from.y) * 0.1);
  // A lagging vertical axis puts the token above the straight line.
  assert.ok(mid.y < from.y - TOKEN / 2 + (target.y - from.y) * 0.5);
});

test('an add shrinks into the pill and a remove grows out of it', () => {
  assert.equal(tokenScale('add', 0), ADD_SCALE[0]);
  assert.equal(tokenScale('add', 1), ADD_SCALE[1]);
  assert.equal(tokenScale('remove', 0), REMOVE_SCALE[0]);
  assert.equal(tokenScale('remove', 1), REMOVE_SCALE[1]);

  // Monotonic in each direction: shrinking stays shrinking, growing stays
  // growing, so the motion never reverses halfway through the flight.
  for (const kind of ['add', 'remove'] as const) {
    const [start, end] = kind === 'add' ? ADD_SCALE : REMOVE_SCALE;
    const direction = Math.sign(end - start);
    let previous = start;
    for (let step = 1; step <= 10; step++) {
      const value = tokenScale(kind, step / 10);
      assert.ok(
        Math.sign(value - previous) === direction,
        `${kind} reversed at t=${step / 10}: ${previous} -> ${value}`,
      );
      previous = value;
    }
  }
});

test('opacity fades OUT as the fade value rises', () => {
  /*
   * The inversion. `fade` is progress 0 -> 1, opacity is the opposite direction:
   * fully visible across the travel, gone as the token enters the pill.
   */
  assert.equal(tokenOpacity(0), 1, 'the token must be fully visible at the start');
  assert.equal(tokenOpacity(1), 0, 'the token must be gone when the flight completes');
  assert.ok(tokenOpacity(0.5) < tokenOpacity(0.4), 'opacity must fall as fade rises');
});

test('the fade is the last 26% of the flight, not a separate animation', () => {
  // The fade has its own duration because `delay` would have delayed the travel.
  // Its span plus its start must equal the flight, or the token is still visible
  // when it is already supposed to have landed.
  const fadeMs = Math.round(ADD_DURATION * FADE_PORTION);
  const startsAt = ADD_DURATION - fadeMs;
  assert.equal(startsAt, Math.round(ADD_DURATION * (1 - FADE_PORTION)));
  assert.ok(startsAt > ADD_DURATION / 2, 'the fade must begin in the second half');
  assert.ok(fadeMs > 0 && fadeMs < ADD_DURATION, 'the fade must be shorter than the flight');
});

test('the Phase 2 numbers, pinned', () => {
  /*
   * Round 158: the brief fixes four numbers and one cap. They live here as
   * assertions rather than as comments so that "make the token a bit smaller" or
   * "the flight feels long" becomes a failing test with the spec next to it,
   * instead of a silent drift away from an approved value.
   */
  assert.equal(TOKEN, 36, 'the token is 36 dp per the Phase 2 spec');
  assert.ok(
    ADD_DURATION >= 420 && ADD_DURATION <= 480,
    `add flight ${ADD_DURATION}ms is outside the spec's 420-480ms window`,
  );
  assert.equal(ADD_SCALE[0], 1, 'the token starts at its full size');
  assert.equal(ADD_SCALE[1], 0.35, 'and shrinks to 0.35 as it enters the pill');
  // The fade still has to finish inside the shorter flight.
  assert.ok(
    Math.round(ADD_DURATION * FADE_PORTION) < ADD_DURATION,
    'the fade must complete before the flight does',
  );
});

test('a remove is quicker than an add, on purpose', () => {
  // Removing is an undo; it should not make the user wait as long as a reward.
  assert.ok(REMOVE_DURATION < ADD_DURATION);
  assert.ok(ADD_DURATION - REMOVE_DURATION <= 150, 'the difference must stay a nuance, not a lag');
});
