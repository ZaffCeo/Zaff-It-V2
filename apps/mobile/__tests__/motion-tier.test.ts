/**
 * `motionTier` — the two rules that matter.
 *
 * 1. A customer's accessibility setting outranks every other input, including a QA
 *    override that says "full".
 * 2. A tier can only ever *lower* movement, never raise it. If a future refactor lets an
 *    override turn parallax back on over `prefers-reduced-motion`, this file fails.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowsAmbientMotion,
  getMotionTierOverride,
  resolveMotionTier,
  setMotionTierOverride,
} from '../src/features/home/motion/motionTier.ts';

test('a quiet default: no reduced-motion, no hint, no override is full motion', () => {
  assert.equal(resolveMotionTier({ reducedMotion: false }), 'full');
  assert.equal(allowsAmbientMotion('full'), true);
});

test('the OS setting wins over a full override', () => {
  assert.equal(
    resolveMotionTier({ reducedMotion: true, override: 'full' }),
    'reduced',
    'an override must never raise motion past prefers-reduced-motion',
  );
});

test('an override can lower the tier on its own', () => {
  assert.equal(resolveMotionTier({ reducedMotion: false, override: 'reduced' }), 'reduced');
});

test('a low-end hint lowers the tier without touching the OS setting', () => {
  assert.equal(resolveMotionTier({ reducedMotion: false, lowEndHint: true }), 'reduced');
  assert.equal(resolveMotionTier({ reducedMotion: true, lowEndHint: false }), 'reduced');
});

test('reduced mode keeps the information and drops the ambient motion', () => {
  assert.equal(allowsAmbientMotion('reduced'), false);
});

test('the QA override is module state, and it clears', () => {
  assert.equal(getMotionTierOverride(), null);
  setMotionTierOverride('reduced');
  assert.equal(getMotionTierOverride(), 'reduced');
  setMotionTierOverride(null);
  assert.equal(getMotionTierOverride(), null);
});
