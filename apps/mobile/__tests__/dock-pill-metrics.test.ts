/**
 * The pill dock's numbers live in two files, and that is one file too many.
 *
 * `CustomerDock` needs the bar's height to draw it and the disc's rise to place
 * the button; `useDockHeight` needs both to tell a screen how much padding its
 * last row is entitled to. They cannot import each other (one is a component,
 * one is a hook that screens import without pulling the dock in), so the numbers
 * are duplicated — and duplication is only safe if something fails when it
 * drifts.
 *
 * This test reads the dock's source and compares the literals. It is deliberately
 * a *source* check, not a render: what breaks here is a merge that moves the
 * height in one file and not the other, which no runtime assertion would catch
 * until a screen's button sat on top of its own content.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dockSource = readFileSync(
  join(here, '../src/core/navigation/docks/CustomerDock.tsx'),
  'utf8',
);
/*
 * The hook is read as source, not imported: it pulls
 * `react-native-safe-area-context`, and a metrics test has no business needing a
 * React runtime to compare two integers.
 */
const hookSource = readFileSync(join(here, '../src/core/navigation/useDockHeight.ts'), 'utf8');

/** `const NAME = 64;` → 64. Fails loudly if the declaration disappears. */
function literal(name: string, source = dockSource): number {
  const match = source.match(new RegExp(`const ${name} = (\\d+(?:\\.\\d+)?);`));
  assert.ok(match, `${name} is not declared in the dock source`);
  return Number(match[1]);
}

const PILL_HEIGHT = literal('PILL_HEIGHT');
const PILL_RADIUS = literal('PILL_RADIUS');
const PILL_GUTTER = literal('PILL_GUTTER');
const PILL_DISC_OVERLAP = literal('PILL_DISC_OVERLAP');
const PILL_DOCK_HEIGHT = literal('PILL_DOCK_HEIGHT', hookSource);
const PILL_DISC_RISE = literal('PILL_DISC_RISE', hookSource);
const DOCK_BAR_HEIGHT = literal('DOCK_BAR_HEIGHT', hookSource);
const DOCK_BOTTOM_GUTTER = literal('DOCK_BOTTOM_GUTTER', hookSource);
/*
 * The disc's diameter is read from `notchGeometry` rather than imported: the
 * repo's test runner is `node --test` on plain TS (no bundler), so a relative
 * import needs an explicit extension and would drag the module's RN
 * dependencies in. One integer is not worth that.
 */
const geometrySource = readFileSync(join(here, '../src/core/navigation/notchGeometry.ts'), 'utf8');
const DISC_SIZE = Number(
  geometrySource.match(/export const DISC_SIZE = (\d+);/)?.[1] ?? Number.NaN,
);
const discRise = DISC_SIZE - PILL_DISC_OVERLAP;

test('the pill is the spec capsule: 64dp tall, fully rounded, 16dp gutters', () => {
  assert.equal(PILL_HEIGHT, 64);
  assert.equal(PILL_RADIUS, 32, 'a capsule is half its height');
  assert.equal(PILL_GUTTER, 16);
  assert.equal(PILL_RADIUS * 2, PILL_HEIGHT, 'still a capsule');
});

test('the dock and the padding hook agree on the pill', () => {
  assert.equal(PILL_HEIGHT, PILL_DOCK_HEIGHT);
  // The disc's rise is derived from its own diameter inside the dock; the hook
  // stores the result. If someone changes the overlap (or DISC_SIZE moves), the
  // hook must be re-derived or it pads the wrong amount.
  assert.equal(discRise, PILL_DISC_RISE);
});

test('the button visibly rides above the bar instead of sitting inside it', () => {
  assert.ok(Number.isFinite(DISC_SIZE), 'DISC_SIZE must be readable from notchGeometry');
  assert.ok(
    PILL_DISC_RISE > PILL_DOCK_HEIGHT / 2,
    'the raised button is what makes this a pill dock and not a footer',
  );
  const overlap = DISC_SIZE - PILL_DISC_RISE;
  assert.ok(overlap > 0 && overlap < DISC_SIZE, 'the disc must straddle the top edge');
});

test('padding for the taller chrome keeps content clear of both silhouettes', () => {
  const gutter = DOCK_BOTTOM_GUTTER;
  const pillChrome = PILL_DISC_RISE + PILL_DOCK_HEIGHT + gutter + 16;
  // The saddle's rise is geometry, so this only asserts the pill side is at
  // least as tall as the bar it replaced — the hook takes the max of the two.
  assert.ok(pillChrome > DOCK_BAR_HEIGHT + gutter, 'the pill variant is the taller case');
  assert.ok(
    hookSource.includes('Math.max(saddle, pill)'),
    'the hook must take the maximum of the two chrome cases',
  );
});

test('the disc gutter carries stageHeight so the ZAFF disc anchors to the bar top, not row midpoint', () => {
  assert.match(
    dockSource,
    /width:\s*isPill \? DISC_SIZE - 6 : DISC_SIZE - 24,\s*height:\s*stageHeight/,
    'discSlot without height: stageHeight collapses to 0dp under alignItems: center and drops the ZAFF disc 34dp low',
  );
});
