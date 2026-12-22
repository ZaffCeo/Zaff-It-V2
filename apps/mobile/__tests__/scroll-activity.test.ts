/**
 * Pins the two decisions the home feed makes about its own scroll.
 *
 * Both are the kind of thing a screenshot cannot show: a button that blinks at the
 * threshold, a carousel that keeps advancing while the user is flinging past it, or
 * a carousel that stays frozen after the finger lifts. Each is a wrong boolean for a
 * few hundred milliseconds, which is exactly what a pure reducer with a test is for.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  HIDE_BELOW_RATIO,
  IDLE_ACTIVITY,
  RAIL_CALM_MS,
  RAIL_VELOCITY,
  SHOW_AFTER_MIN,
  reduceScroll,
  releaseRail,
  showAfterOffset,
} from '../src/core/motion/scrollActivity.ts';

const VIEWPORT = 850;
const THRESHOLD = showAfterOffset(VIEWPORT);

const sample = (y: number, vy = 0, t = 0) => ({ y, vy, t });

test('the button waits until the feed is a screen deep', () => {
  assert.equal(THRESHOLD, 935); // 850 * 1.1, above the 520 floor
  assert.equal(reduceScroll(IDLE_ACTIVITY, sample(900), VIEWPORT).visible, false);
  assert.equal(reduceScroll(IDLE_ACTIVITY, sample(940), VIEWPORT).visible, true);
});

test('a short viewport still gets a floor, not a hair-trigger', () => {
  // 320dp of viewport would put the threshold at 352 without the floor.
  assert.equal(showAfterOffset(320), SHOW_AFTER_MIN);
  assert.equal(reduceScroll(IDLE_ACTIVITY, sample(500), 320).visible, false);
  assert.equal(reduceScroll(IDLE_ACTIVITY, sample(540), 320).visible, true);
});

test('arriving and leaving use different thresholds, so it cannot blink', () => {
  const shown = reduceScroll(IDLE_ACTIVITY, sample(THRESHOLD + 1), VIEWPORT);
  assert.equal(shown.visible, true);

  // Just under the show threshold: still visible, because it has not fallen under
  // the hide ratio yet.
  const inside = reduceScroll(shown, sample(THRESHOLD - 10), VIEWPORT);
  assert.equal(inside.visible, true);

  const gone = reduceScroll(inside, sample(Math.floor(THRESHOLD * HIDE_BELOW_RATIO) - 1), VIEWPORT);
  assert.equal(gone.visible, false);
  assert.ok(HIDE_BELOW_RATIO < 1);
});

test('a fling holds the carousel, a slow drag does not', () => {
  const slow = reduceScroll(IDLE_ACTIVITY, sample(200, RAIL_VELOCITY / 2, 1_000), VIEWPORT);
  assert.equal(slow.railHeld, false);

  const fling = reduceScroll(slow, sample(400, RAIL_VELOCITY, 1_000), VIEWPORT);
  assert.equal(fling.railHeld, true);
  // Direction does not matter: a fling back up is still a fling.
  const upward = reduceScroll(IDLE_ACTIVITY, sample(100, -3, 1_000), VIEWPORT);
  assert.equal(upward.railHeld, true);
});

test('the carousel is held for the calm window, then released by the clock', () => {
  const fling = reduceScroll(IDLE_ACTIVITY, sample(400, 2.5, 1_000), VIEWPORT);
  assert.equal(fling.railHeld, true);
  assert.equal(fling.lastFastAt, 1_000);

  // A quiet sample inside the window keeps it held (the finger is still moving).
  const quiet = reduceScroll(fling, sample(410, 0, 1_000 + RAIL_CALM_MS - 1), VIEWPORT);
  assert.equal(quiet.railHeld, true);

  // …and the timer releases it once the window has passed with no more flinging.
  assert.equal(releaseRail(fling, 1_000 + RAIL_CALM_MS - 1).railHeld, true);
  assert.equal(releaseRail(fling, 1_000 + RAIL_CALM_MS).railHeld, false);
});

test('releaseRail is a no-op when nothing is held', () => {
  assert.equal(releaseRail(IDLE_ACTIVITY, 10_000), IDLE_ACTIVITY);
});

test('a sample that changes nothing returns the same object', () => {
  // This is the reference check the hook publishes behind: no change, no render.
  const first = reduceScroll(IDLE_ACTIVITY, sample(100, 0, 1_000), VIEWPORT);
  const second = reduceScroll(first, sample(100, 0, 1_016), VIEWPORT);
  assert.equal(second, first);
});

test('a negative offset (rubber-band overscroll) is clamped, not trusted', () => {
  const pulled = reduceScroll(IDLE_ACTIVITY, sample(-80, -1.4, 1_000), VIEWPORT);
  assert.equal(pulled.y, 0);
  // The pull is still a fling, so the carousel holds while the user drags down.
  assert.equal(pulled.railHeld, true);
  assert.equal(pulled.visible, false);
});
