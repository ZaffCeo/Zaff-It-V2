/**
 * The motion contract, enforced.
 *
 * Two halves, same as the design-scale ratchet:
 *   1. the token table must be internally coherent (a ladder, not a pile);
 *   2. the code must not quietly leave the UI thread. Every RN animation in
 *      `apps/mobile/src` already runs with `useNativeDriver: true` — that is
 *      worth a test, because the moment one `false` slips in the app drops
 *      frames on the cheap Android that most of our customers actually hold.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DURATION,
  EASING,
  FRAME,
  MOTION_RULES,
  PRESS,
  RECIPES,
  SPRING,
} from '../../../packages/shared/src/motion.ts';
import { SKELETON } from '../../../packages/shared/src/premium.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');

/**
 * Files allowed to exceed the 400ms ceiling: celebrations and loading loops.
 * Both are the two cases where a longer animation is the point, and both are
 * skippable or self-terminating.
 */
/*
 * `Slider` joins the list for one honest reason: the chevrons on the slide-to-pay
 * control pulse forever by design — it is a loop, which is exactly what this exception
 * is for. It is not a long transition pretending to be one.
 */
const LOOP_OR_CELEBRATION = /celebration|splash|onboard|shimmer|Slider|Splash|Onboarding|Celebration/i;
const LONG_DURATION_BASELINE = 9;

function source(): { file: string; src: string }[] {
  const out = execSync(
    `cd "${REPO}" && git ls-files 'apps/mobile/src/**/*.ts' 'apps/mobile/src/**/*.tsx'`,
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  return out
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((file) => ({ file, src: readFileSync(join(REPO, file), 'utf8') }));
}

test('the frame budget only allows properties that skip layout', () => {
  assert.deepEqual([...FRAME.safeProperties], ['opacity', 'transform']);
  assert.ok(FRAME.budgetMs > 16 && FRAME.budgetMs < 17);
  assert.ok(FRAME.budget120HzMs < FRAME.budgetMs / 2 + 0.1);
  assert.ok(FRAME.maxAnimatingLayers >= 8 && FRAME.maxAnimatingLayers <= 20);
});

test('the duration ladder is a ladder', () => {
  const order = [DURATION.tap, DURATION.micro, DURATION.base, DURATION.sheet, DURATION.page];
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(order[i] > order[i - 1], `duration ${order[i]} is not above ${order[i - 1]}`);
  }
  assert.ok(DURATION.page <= DURATION.ceiling, 'a screen transition may not exceed the ceiling');
  assert.ok(
    DURATION.celebrate > DURATION.ceiling,
    'celebrations are the documented exception above the ceiling',
  );
});

test('every easing curve is a real cubic-bezier', () => {
  for (const [name, curve] of Object.entries(EASING)) {
    assert.equal(curve.length, 4, `${name} is not a cubic-bezier`);
    for (const value of curve) {
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `${name} has ${value}`);
    }
  }
});

test('every spring can be interrupted without exploding', () => {
  for (const [name, spring] of Object.entries(SPRING)) {
    assert.ok(spring.damping > 0, `${name} has no damping`);
    assert.ok(spring.stiffness > 0, `${name} has no stiffness`);
    assert.ok(spring.mass > 0, `${name} has no mass`);
  }
});

test('all fourteen interactions have a recipe, a reason and a fallback', () => {
  const patterns = Object.keys(RECIPES);
  assert.equal(patterns.length, 14);
  for (const [name, recipe] of Object.entries(RECIPES)) {
    assert.equal(recipe.driver, 'native', `${name} leaves the UI thread`);
    assert.ok(recipe.spring === null || recipe.spring in SPRING, `${name} names a missing spring`);
    assert.ok(
      recipe.easing === null || recipe.easing in EASING,
      `${name} names a missing easing`,
    );
    assert.ok(
      recipe.durationMs <= DURATION.ceiling ||
        ['success', 'reward', 'loading'].includes(name),
      `${name} runs ${recipe.durationMs}ms — past the ceiling without being a celebration`,
    );
    assert.ok(['fade', 'none', 'instant'].includes(recipe.reducedMotion), `${name} fallback`);
    assert.ok(
      recipe.because.length >= 60,
      `${name} has no reason a reviewer could disagree with`,
    );
  }
});

test('the skeleton loop and the loading recipe agree', () => {
  assert.equal(RECIPES.loading.durationMs, SKELETON.durationMs);
});

test('press feedback is a spring, not a scale over time', () => {
  assert.equal(PRESS.scale, 0.97);
  assert.ok(PRESS.durationMs <= DURATION.micro);
  assert.ok(MOTION_RULES.length >= 6);
});

test('nothing in the app animates on the JS thread', () => {
  const offenders: string[] = [];
  for (const { file, src } of source()) {
    if (src.includes('useNativeDriver: false')) offenders.push(`${file}: useNativeDriver false`);
    for (const match of src.matchAll(/Animated\.timing\(/g)) {
      const window = src.slice(match.index, match.index + 500);
      if (!window.includes('useNativeDriver')) offenders.push(`${file}: timing without a driver`);
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('long animations stay where they belong', () => {
  let long = 0;
  const files: string[] = [];
  for (const { file, src } of source()) {
    for (const match of src.matchAll(/duration:\s*(\d+)/g)) {
      if (Number(match[1]) > DURATION.ceiling && !LOOP_OR_CELEBRATION.test(file)) {
        long += 1;
        files.push(`${file}: ${match[1]}ms`);
      }
    }
  }
  assert.ok(
    long <= LONG_DURATION_BASELINE,
    `${long} animations are longer than ${DURATION.ceiling}ms outside a celebration/loop:\n${files.join('\n')}`,
  );
});
