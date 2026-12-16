/**
 * The Infinity-Z payment slider's rules, tested as rules.
 *
 * The slider is the last thing between a customer and a charged order, so its two
 * decisions — *how far may the thumb go* and *is this drag far enough to pay* —
 * are asserted here rather than only eyeballed in the simulator. A component test
 * can prove the capsule renders; it cannot cheaply prove that a 0.87 drag does not
 * charge and a 0.88 drag does, on a track whose width the device chose.
 *
 * The module under test is deliberately free of React and of every native import:
 * geometry in, numbers out. Run with:
 *
 *   node --test apps/mobile/__tests__/*.test.ts
 *
 * ── WHAT IS PINNED, AND WHY EACH ONE WOULD BITE ────────────────────────────
 *
 *   travel     — `track − thumb − 2·padding`. If it drifts by one dp the thumb can
 *                overshoot the capsule's rounded end and the "locked" emblem lands
 *                off-centre; if it forgets the padding the thumb starts inset and
 *                finishes flush.
 *   progress   — clamped to [0,1] at both ends. A negative translation (a drag to
 *                the left, or a platform that reports the gesture's start offset)
 *                must not read as a backwards payment, and `NaN` must not read as
 *                complete.
 *   threshold  — the design's 88 %, inclusive at the boundary. The whole control
 *                is one comparison; off-by-one here is either "cannot pay" or
 *                "pays too early", and both are silent.
 *   metrics    — 62 / 50 / 6, the design's numbers, so a stylesheet refactor that
 *                quietly rounds the capsule cannot pass unnoticed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const SRC = join(import.meta.dirname, '..', 'src');
const SLIDER =
  'features/checkout/components/InfinitySplitLoopSlider/InfinitySplitLoopSlider.constants.ts';

type SliderModule = {
  SLIDER_CONSTANTS: {
    TRACK_HEIGHT: number;
    THUMB_SIZE: number;
    PADDING: number;
    SNAP_THRESHOLD: number;
  };
  sliderTravel: (trackWidth: number) => number;
  sliderProgress: (translationX: number, trackWidth: number) => number;
  isSnapComplete: (progress: number) => boolean;
};

/** Bundle the module so the test can import plain TypeScript (no bundler in CI). */
async function loadSlider(): Promise<SliderModule> {
  const tmp = mkdtempSync(join(tmpdir(), 'slider-'));
  const outfile = join(tmp, 'slider.mjs');
  await build({
    entryPoints: [join(SRC, SLIDER)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  return (await import(outfile)) as SliderModule;
}

const slider = await loadSlider();
const { TRACK_HEIGHT, THUMB_SIZE, PADDING, SNAP_THRESHOLD } = slider.SLIDER_CONSTANTS;

/* A phone-ish track: 393 dp screen less 2×20 dp page gutter. */
const TRACK = 353;
const TRAVEL = slider.sliderTravel(TRACK);

/* ─────────────────────────── the design's numbers ─────────────────────────── */

test('the capsule keeps the design’s metrics', () => {
  assert.equal(TRACK_HEIGHT, 62);
  assert.equal(THUMB_SIZE, 50);
  assert.equal(PADDING, 6);
  assert.equal(SNAP_THRESHOLD, 0.88);
});

test('the thumb is inset by the padding at both ends, so it never clips the capsule', () => {
  // 6 dp of padding on each side, and the capsule's radius clears a 50 dp thumb.
  assert.ok(PADDING > 0);
  assert.ok(THUMB_SIZE < TRACK_HEIGHT, 'the thumb must fit inside the track with room to breathe');
  assert.equal(TRAVEL, TRACK - THUMB_SIZE - PADDING * 2);
});

/* ─────────────────────────── travel ─────────────────────────── */

test('travel is the track less the thumb and its two insets', () => {
  assert.equal(TRAVEL, 353 - 50 - 12);
});

test('a track too narrow to hold the thumb has no travel rather than negative travel', () => {
  assert.equal(slider.sliderTravel(50 + 12), 0);
  assert.equal(slider.sliderTravel(40), 0);
  assert.equal(slider.sliderTravel(0), 0);
});

/* ─────────────────────────── progress ─────────────────────────── */

test('progress runs 0 → 1 across the travel', () => {
  assert.equal(slider.sliderProgress(0, TRACK), 0);
  assert.equal(slider.sliderProgress(TRAVEL / 2, TRACK), 0.5);
  assert.equal(slider.sliderProgress(TRAVEL, TRACK), 1);
});

test('a drag past the end still reads as exactly 1, and a drag backwards as 0', () => {
  assert.equal(slider.sliderProgress(TRAVEL * 4, TRACK), 1);
  assert.equal(slider.sliderProgress(-40, TRACK), 0);
  assert.equal(slider.sliderProgress(-0.0001, TRACK), 0);
});

test('a track with no travel reports 0 rather than dividing by zero', () => {
  assert.equal(slider.sliderProgress(30, 62), 0);
  assert.equal(slider.sliderProgress(0, 0), 0);
});

/* ─────────────────────────── the snap ─────────────────────────── */

test('the snap is 88 % of the travel, inclusive', () => {
  const boundary = TRAVEL * 0.88;
  assert.equal(slider.isSnapComplete(0.88), true, 'the boundary itself must pay');
  assert.equal(slider.isSnapComplete(0.875), false);
  assert.equal(slider.isSnapComplete(0.87), false);
  assert.equal(slider.isSnapComplete(1), true);
  assert.equal(slider.isSnapComplete(0), false);
  /*
   * The same two points expressed as a gesture, which is what the worklet sees.
   *
   * In dp, not in fractions: `0.88 × travel` is not a pixel, and the ratio that
   * comes back from a real drag is a division of two floats, so the boundary is
   * the first whole dp that reaches it. No epsilon is added on purpose — a
   * ten-thousandth of the travel is a third of a dp, well under the gesture's own
   * resolution, and the thumb snaps to the end anyway once it has paid.
   */
  const reaching = Math.ceil(boundary);
  assert.ok(reaching <= TRAVEL);
  assert.equal(slider.isSnapComplete(slider.sliderProgress(reaching, TRACK)), true);
  assert.equal(slider.isSnapComplete(slider.sliderProgress(reaching - 1, TRACK)), false);
});

test('a short nudge never pays, however wide the phone', () => {
  for (const track of [280, 320, 353, 420, 500]) {
    assert.equal(slider.isSnapComplete(slider.sliderProgress(40, track)), false, `track ${track}`);
  }
});

test('a nonsense progress reading is never a payment', () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(slider.isSnapComplete(bad), false, String(bad));
  }
  // Infinity is "far enough" numerically; it must not be, because it is not a drag.
  assert.equal(slider.isSnapComplete(Number.POSITIVE_INFINITY), false);
});

test('the mid-swipe state and the locked state are the only two the trail has to draw', () => {
  // Below the snap the thumb returns; at or above it the halves meet. There is no
  // third outcome, so nothing between 0 and 1 can leave the control ambiguous.
  const states = [0, 0.25, 0.55, 0.87, 0.88, 1].map((p) => slider.isSnapComplete(p));
  assert.deepEqual(states, [false, false, false, false, true, true]);
});
