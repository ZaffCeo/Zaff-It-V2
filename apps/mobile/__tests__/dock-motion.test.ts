/**
 * The dock's motion, pinned.
 *
 * The bar's geometry already has tests (`nav-saddle-geometry`, `dock-pill-metrics`);
 * its *feel* had none, so three separate regressions went unnoticed:
 *
 *   1. The active capsule cross-faded in place, so switching tabs looked like two
 *      unrelated pills blinking rather than one selection moving along the row.
 *   2. Press feedback was a 0.96 ramp over 120ms — under the thumb it registered
 *      as "nothing happened", which is why tabs got double-tapped.
 *   3. The selection dot reserved 10dp at the bottom of every item, pushing the
 *      whole block up 5dp. The active capsule then sat 4dp from the bar's top
 *      edge while the inactive glyphs had air above them.
 *
 * These are source assertions, not renders: the repo's runner is `node --test` on
 * plain TS with no React runtime, and what breaks here is a number or an easing
 * being quietly changed, which a snapshot would only report as "different".
 *
 * Run with: node --test apps/mobile/__tests__/dock-motion.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const NAV = join(import.meta.dirname, '..', 'src', 'core', 'navigation');
const ITEM = readFileSync(join(NAV, 'components', 'TabBarItem.tsx'), 'utf8');
const DOCK = readFileSync(join(NAV, 'docks', 'CustomerDock.tsx'), 'utf8');

test('the capsule enters from the side the selection came from', () => {
  assert.match(ITEM, /translateX: slide/, 'the capsule must move, not only fade');
  assert.match(
    ITEM,
    /slide\.setValue\(Math\.sign\(index - previous\) \* 10\)/,
    'the entrance offset is the direction the selection travelled, 10dp',
  );
  assert.match(
    DOCK,
    /focusedIndex=\{state\.index\}/,
    'the dock is the only place that knows the focused slot, so it passes it down',
  );
});

test('arriving is a spring, leaving is a short fade', () => {
  /*
   * `Animated.spring` on the way in is the "the pill lands" cue; a timing curve
   * on the way out keeps a disappearing object from overshooting.
   */
  const activeBlock = ITEM.slice(
    ITEM.indexOf('const active = useAnimatedValue'),
    ITEM.indexOf('/* Badge: pop'),
  );
  assert.match(activeBlock, /Animated\.spring\(active/, 'the active state must land on a spring');
  assert.match(activeBlock, /Animated\.timing\(active/, 'the outgoing state must fade, not spring');
  assert.match(activeBlock, /MOTION\.fast/, 'the fade is the `fast` rung, not a typed duration');
});

test('press feedback is deep enough to feel', () => {
  assert.match(ITEM, /toValue: 0\.94/, '0.96 was imperceptible under a thumb');
  assert.match(ITEM, /Animated\.spring\(press/, 'press-in must spring, not ramp');
});

test('reduce-motion still snaps, on every animated value', () => {
  const snaps = ITEM.match(/if \(reduceMotion\)/g) ?? [];
  assert.ok(
    snaps.length >= 3,
    `expected a reduce-motion branch per animated value, found ${snaps.length}`,
  );
  assert.match(
    ITEM,
    /active\.setValue\(focused \? 1 : 0\)/,
    'the capsule must snap when motion is off',
  );
});

test('the selection dot costs no vertical budget', () => {
  const start = ITEM.indexOf('dotSlot: {');
  const end = ITEM.indexOf('},', start);
  const dot = ITEM.slice(start, end);
  assert.match(
    dot,
    /position: 'absolute'/,
    'in flow, the dot pushed the capsule into the bar’s top edge',
  );
  assert.doesNotMatch(dot, /height: \d+/, 'an absolute dot does not need a reserved height');
});

test('the dock glyph is large enough to read at arm’s length', () => {
  assert.match(
    ITEM,
    /const iconSize = compact \? 20 : 22;/,
    'the row was 20dp; the reference docks sit at 22',
  );
  assert.match(
    ITEM,
    /const labelSize = compact \? 10 : 11;/,
    'the label stays at the 11pt type floor — it cannot grow with the icon',
  );
});

test('the dock surface is a gradient, not a flat white slab', async () => {
  const THEME = readFileSync(join(NAV, 'docks', 'dockTheme.ts'), 'utf8');
  const { WARM } = await import('../../../packages/shared/src/warm.ts');
  const resolveStop = (name: string) => {
    const lit = THEME.match(new RegExp(`export const ${name} = '(#[0-9A-Fa-f]{6})';`))?.[1];
    if (lit) return lit.toUpperCase();
    const tok = THEME.match(new RegExp(`export const ${name} = WARM\\.([a-zA-Z0-9_]+);`))?.[1];
    return tok ? String((WARM as Record<string, unknown>)[tok] ?? '').toUpperCase() : undefined;
  };
  const top = resolveStop('PEARL_TOP');
  const bottom = resolveStop('PEARL_BOTTOM');
  assert.ok(top && bottom, 'both pearl stops must be declared');
  assert.notEqual(
    top,
    bottom,
    'two identical stops make the gradient a no-op — that was the flat slab',
  );
});
