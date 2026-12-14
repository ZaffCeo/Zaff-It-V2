/**
 * The Figma export must be able to go stale, or it is worse than no export:
 * a designer working from an old token file ships the old brand.
 *
 * `docs/design/figma/zaff-design-tokens.json` is generated from the app's own
 * tokens (`scripts/export-design-tokens.mjs`). This test re-reads the file and
 * compares it with the live modules, so forgetting to re-export fails here
 * instead of showing up as a wrong colour in Figma.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  SURFACE_LIGHT,
} from '../../../packages/shared/src/tokens.ts';
import { DURATION } from '../../../packages/shared/src/motion.ts';
import { INK, RADIUS_ROLE, TYPE_FLOOR } from '../../../packages/shared/src/premium.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = join(HERE, '../../../docs/design/figma/zaff-design-tokens.json');
type Token = { $type: string; $value: string | number };
const doc = JSON.parse(readFileSync(FILE, 'utf8')) as {
  color: Record<string, Record<string, Token>>;
  spacing: Record<string, Token>;
  borderRadius: Record<string, Token>;
  fontSize: Record<string, Token>;
  duration: Record<string, Token>;
};

test('the exported palette matches the app', () => {
  assert.equal(doc.color.brand.base.$value, BRAND_COLORS.goldenYellow);
  assert.equal(doc.color.surface['cream-page'].$value, SURFACE_CREAM.background);
  assert.equal(doc.color.surface['cream-card'].$value, SURFACE_CREAM.surface1);
  assert.equal(doc.color.surface['light-page'].$value, SURFACE_LIGHT.background);
  assert.equal(doc.color.surface['dark-page'].$value, SURFACE_DARK.background);
  assert.equal(doc.color.ink.primary.$value, INK.primary);
  assert.equal(doc.color.ink.tertiary.$value, INK.tertiary);
});

test('the exported scales match the app', () => {
  for (const [name, value] of Object.entries(SPACING)) {
    assert.equal(doc.spacing[name].$value, `${value}px`, `spacing.${name} is stale`);
  }
  for (const [name, value] of Object.entries(RADII)) {
    assert.equal(doc.borderRadius[name].$value, `${value}px`, `radii.${name} is stale`);
  }
  for (const [role, value] of Object.entries(RADIUS_ROLE)) {
    assert.equal(doc.borderRadius[`role-${role}`].$value, `${value}px`, `role-${role} is stale`);
  }
});

test('the exported motion durations match the contract', () => {
  for (const [name, value] of Object.entries(DURATION)) {
    assert.equal(doc.duration[name].$value, `${value}ms`, `duration.${name} is stale`);
  }
});

test('no exported type size is under the floor', () => {
  for (const [name, token] of Object.entries(doc.fontSize)) {
    const px = Number.parseInt(String(token.$value), 10);
    assert.ok(Number.isFinite(px), `fontSize.${name} is not a pixel value`);
    assert.ok(px >= TYPE_FLOOR, `fontSize.${name} = ${px}px is below the ${TYPE_FLOOR}px floor`);
  }
});

test('dark chrome is charcoal, never pure black', () => {
  for (const [name, token] of Object.entries(doc.color.surface)) {
    assert.notEqual(String(token.$value).toUpperCase(), '#000000', `surface.${name} is pure black`);
  }
});
