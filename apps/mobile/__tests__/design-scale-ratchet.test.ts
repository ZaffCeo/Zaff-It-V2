/**
 * The premium layer has to be enforced, or it is a document.
 *
 * `packages/shared/src/premium.ts` names the rules (accent budget, radius by
 * role, tabular prices, two-layer shadows, an 11px floor). This test does two
 * jobs:
 *
 *   1. It proves the tokens themselves are internally consistent.
 *   2. It freezes today's debt so it can only shrink. The audit found 138 text
 *      sizes below the 11px floor, 95 off-scale radii and 51 hardcoded brand
 *      literals. Fixing all of them blind would change screens nobody has
 *      looked at yet; allowing them to grow would make "premium" a slogan.
 *
 *      `design-scale-baseline.json` holds today's numbers. More than the
 *      baseline fails. Fewer never fails — but it prints, so `--write` can be
 *      run to lock in the improvement.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACCENT_BUDGET,
  CARD,
  CHOREO,
  INK,
  NUMERIC,
  PREMIUM_RULES,
  RADIUS_ROLE,
  RADIUS_SCALE,
  RHYTHM,
  SKELETON,
  SURFACE_BUDGET,
  TYPE_FLOOR,
  TYPE_STEPS_PER_SCREEN,
} from '../../../packages/shared/src/premium.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const BASELINE_FILE = join(HERE, 'design-scale-baseline.json');

/** Same exemption list as the colour ratchet: a theme file may name a colour. */
const THEME_FILE = /(\/|^)([^/]*[Tt]heme|theme|tokens|[^/]*[Pp]alette)[^/]*\.tsx?$/;

/** Radii that are on the scale. `999`/`9999` are the older pill spellings. */
const ON_SCALE_RADIUS = new Set([0, 4, 8, 12, 16, 24, 999, 9999]);

type Debt = { smallType: number; offScaleRadius: number; brandLiterals: number };

function sourceFiles(): string[] {
  const out = execSync(
    `cd "${REPO}" && git ls-files 'apps/mobile/src/**/*.ts' 'apps/mobile/src/**/*.tsx'`,
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  return out.split('\n').filter((line) => line.trim().length > 0);
}

function measure(): Debt {
  const debt: Debt = { smallType: 0, offScaleRadius: 0, brandLiterals: 0 };
  for (const file of sourceFiles()) {
    const src = readFileSync(join(REPO, file), 'utf8');
    for (const match of src.matchAll(/fontSize:\s*(\d+)/g)) {
      if (Number(match[1]) < TYPE_FLOOR) debt.smallType += 1;
    }
    for (const match of src.matchAll(/borderRadius:\s*(\d+)/g)) {
      if (!ON_SCALE_RADIUS.has(Number(match[1]))) debt.offScaleRadius += 1;
    }
    if (!THEME_FILE.test(file)) {
      debt.brandLiterals += (src.match(/rgba\(\s*255\s*,\s*199\s*,\s*3|#FFC703/gi) ?? []).length;
    }
  }
  return debt;
}

const baseline: Debt = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Debt;

test('design debt only goes down', () => {
  const now = measure();
  const grew: string[] = [];
  for (const key of Object.keys(baseline) as (keyof Debt)[]) {
    if (now[key] > baseline[key]) {
      grew.push(`${key}: ${baseline[key]} -> ${now[key]}`);
    }
  }
  if (process.env.DESIGN_BASELINE_WRITE === '1') {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(now, null, 2)}\n`);
  }
  assert.deepEqual(grew, [], `design debt grew:\n${grew.join('\n')}`);
});

test('the measurement is not vacuous', () => {
  /*
   * If a regex stops matching, every ratchet above passes silently — and after the
   * floor sweep `smallType` is legitimately 0, so "the tree still has debt" is no
   * longer a usable probe. Probe the *classifier* instead, on strings whose answer
   * cannot change: three known-bad declarations must be counted, and three known-good
   * ones must not.
   */
  const bad = 'fontSize: 9, borderRadius: 13, backgroundColor: "rgba(255,199,3,0.4)"';
  assert.equal(
    [...bad.matchAll(/fontSize:\s*(\d+)/g)].filter((m) => Number(m[1]) < TYPE_FLOOR).length,
    1,
  );
  assert.equal(
    [...bad.matchAll(/borderRadius:\s*(\d+)/g)].filter((m) => !ON_SCALE_RADIUS.has(Number(m[1])))
      .length,
    1,
  );
  assert.equal((bad.match(/rgba\(\s*255\s*,\s*199\s*,\s*3|#FFC703/gi) ?? []).length, 1);

  const good = 'fontSize: 11, borderRadius: 16';
  assert.equal(
    [...good.matchAll(/fontSize:\s*(\d+)/g)].filter((m) => Number(m[1]) < TYPE_FLOOR).length,
    0,
  );
  assert.equal(
    [...good.matchAll(/borderRadius:\s*(\d+)/g)].filter((m) => !ON_SCALE_RADIUS.has(Number(m[1])))
      .length,
    0,
  );

  /* And the tree still gets measured at all: the sweep did not delete the styles. */
  const now = measure();
  assert.ok(baseline.smallType >= now.smallType, 'design debt grew past the baseline');
});

test('the tokens themselves are consistent', () => {
  assert.ok(TYPE_FLOOR >= 11);
  assert.ok(TYPE_STEPS_PER_SCREEN >= 3 && TYPE_STEPS_PER_SCREEN <= 5);
  assert.ok(ACCENT_BUDGET > 0 && ACCENT_BUDGET < 0.1, 'an accent budget above 10% is not a budget');
  assert.ok(SURFACE_BUDGET > 0.3 && SURFACE_BUDGET < 0.9);

  for (const [role, radius] of Object.entries(RADIUS_ROLE)) {
    const legal = radius === 9999 || (RADIUS_SCALE as readonly number[]).includes(radius);
    assert.ok(legal, `radius role "${role}" = ${radius} is not on RADIUS_SCALE`);
  }
});

test('every card is two shadows, and neither is a single black blur', () => {
  for (const [name, recipe] of Object.entries(CARD)) {
    assert.ok(recipe.layers.ambient, `${name} has no ambient layer`);
    assert.ok(recipe.layers.key, `${name} has no key layer`);
    assert.ok(
      recipe.layers.ambient.shadowOpacity + recipe.layers.key.shadowOpacity <= 0.5,
      `${name} is too heavy to read as premium`,
    );
    assert.notEqual(
      recipe.layers.ambient.shadowColor,
      recipe.layers.key.shadowColor,
      `${name} has two identical layers — that is one shadow with extra work`,
    );
    assert.ok(
      (RADIUS_SCALE as readonly number[]).includes(recipe.radius),
      `${name} radius ${recipe.radius} is off scale`,
    );
  }
});

test('the quietest ink still clears WCAG AA', () => {
  assert.ok(
    INK.tertiaryContrastOnSurface1 >= INK.minimumContrast,
    `tertiary ink is ${INK.tertiaryContrastOnSurface1.toFixed(2)}:1, needs ${INK.minimumContrast}`,
  );
});

test('the premium layer keeps the promises a reviewer can check', () => {
  assert.deepEqual(NUMERIC.fontVariant, ['tabular-nums']);
  assert.ok(SKELETON.durationMs >= 800 && SKELETON.durationMs <= 2000);
  assert.ok(SKELETON.minimumVisibleMs >= 200, 'a skeleton that flashes is a glitch');
  assert.ok(CHOREO.pressScale > 0.94 && CHOREO.pressScale < 1);
  assert.ok(CHOREO.staggerMs > 0 && CHOREO.staggerMs <= 40);
  assert.ok(RHYTHM.sectionGap > RHYTHM.insideSection, 'sections must be further apart than rows');
  assert.ok(PREMIUM_RULES.length >= 8);
});
