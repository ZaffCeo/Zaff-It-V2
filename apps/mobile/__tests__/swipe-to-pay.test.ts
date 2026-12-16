/**
 * Swipe to pay, tested as rules.
 *
 * The gesture itself is not testable without a device, and testing a renderer
 * would only prove that *a* thumb moved. What actually decides whether money
 * moves is arithmetic over a drag distance, so that is what is asserted here:
 * where the threshold sits, that a release is required, and that a paid or
 * blocked basket can never be swiped again.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const SRC = join(import.meta.dirname, '..', 'src');

async function loadModule(relativePath: string, name: string): Promise<Record<string, never>> {
  const tmp = mkdtempSync(join(tmpdir(), `swipe-${name}-`));
  const outfile = join(tmp, `${name}.mjs`);
  await build({
    entryPoints: [join(SRC, relativePath)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  return (await import(outfile)) as Record<string, never>;
}

const rules = await loadModule('features/checkout/swipeToPay/swipeToPayRules.ts', 'rules');

const call = <T>(fn: (...args: unknown[]) => T, ...args: unknown[]): T =>
  fn(...args) as unknown as T;

const phase = (overrides: Record<string, unknown>) =>
  call(rules.resolveSwipePhase as never, {
    progress: 0,
    submitting: false,
    paid: false,
    blocked: false,
    ...overrides,
  });

test('the travel leaves room for the thumb and its inset', () => {
  // A thumb that travels the full width hangs over the track's rounded end.
  const travel = call(rules.travelDistance as never, { trackWidth: 320, thumbSize: 48, inset: 4 });
  assert.equal(travel, 320 - 48 - 8);
  assert.equal(call(rules.travelDistance as never, { trackWidth: 40, thumbSize: 48 }), 0);
});

test('progress is clamped, so a drag past the end is still the end', () => {
  assert.equal(call(rules.progressFromDx as never, -50, 200), 0);
  assert.equal(call(rules.progressFromDx as never, 100, 200), 0.5);
  assert.equal(call(rules.progressFromDx as never, 500, 200), 1);
  // A zero-width track must not divide by zero on the first frame.
  assert.equal(call(rules.progressFromDx as never, 10, 0), 0);
});

test('a short drag is not a decision', () => {
  assert.equal(call(rules.shouldCommit as never, 0.4), false);
  assert.equal(call(rules.shouldCommit as never, 0.81), false);
  assert.equal(call(rules.shouldCommit as never, rules.SWIPE_COMMIT_AT), true);
  assert.equal(call(rules.shouldCommit as never, 1), true);
});

test('the threshold sits high enough that a scroll cannot pay', () => {
  // The control is 320dp wide with a 48dp thumb: 82 % of the 264dp travel is
  // 216dp, far more than a thumb slips while scrolling a list.
  assert.ok(rules.SWIPE_COMMIT_AT >= 0.8, 'a lower threshold starts paying on scroll');
  assert.ok(rules.SWIPE_COMMIT_AT < 1, 'the thumb must not have to touch the wall');
});

test('phases follow the payment, and a finished one outranks everything', () => {
  assert.equal(phase({}), 'idle');
  assert.equal(phase({ progress: 0.3 }), 'dragging');
  assert.equal(phase({ progress: 0.82 }), 'armed');
  assert.equal(phase({ progress: 1, submitting: true }), 'paying');
  assert.equal(phase({ progress: 1, submitting: true, paid: true }), 'paid');
  // A blocked basket cannot look armed, whatever the thumb did.
  assert.equal(phase({ progress: 0.9, blocked: true }), 'blocked');
  // Paid beats blocked: the order landed, the control must not still refuse.
  assert.equal(phase({ paid: true, blocked: true }), 'paid');
});

test('a paid control can never invite a second payment', () => {
  // `paid` is checked before `progress`, so a thumb parked at the end after a
  // successful order still reads "paid" rather than "armed".
  assert.equal(phase({ progress: 1, paid: true }), 'paid');
  assert.notEqual(phase({ progress: 1, paid: true }), 'armed');
});

test('the screen reader gets a position it can announce', () => {
  const half = call(rules.swipeA11yValue as never, 0.5);
  assert.deepEqual(half, { min: 0, max: 100, now: 50, text: '50%' });
  assert.equal(call(rules.swipeA11yValue as never, 4).now, 100);
  assert.equal(call(rules.swipeA11yValue as never, -2).now, 0);
});

test('each phase names a copy key, so no component invents English', () => {
  assert.equal(call(rules.swipeCopyKey as never, 'idle'), 'swipe');
  assert.equal(call(rules.swipeCopyKey as never, 'dragging'), 'swipe');
  assert.equal(call(rules.swipeCopyKey as never, 'armed'), 'release');
  assert.equal(call(rules.swipeCopyKey as never, 'paying'), 'paying');
  assert.equal(call(rules.swipeCopyKey as never, 'paid'), 'paid');
  assert.equal(call(rules.swipeCopyKey as never, 'blocked'), 'blocked');
});

test('the thumb sits where the progress says', () => {
  assert.equal(call(rules.thumbTranslate as never, 0.5, 200), 100);
  assert.equal(call(rules.thumbTranslate as never, 3, 200), 200);
  assert.equal(call(rules.thumbTranslate as never, -1, 200), 0);
});
