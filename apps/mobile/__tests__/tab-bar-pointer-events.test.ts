/**
 * Pins the dock's `pointerEvents` values.
 *
 * This test exists because the bar was "fixed" twice and broken once by a
 * confident-sounding diagnosis, and the mechanism is genuinely counter-intuitive
 * once you look at the compiled CSS instead of the spec prose.
 *
 * What react-native-web actually does with `box-none`
 * (`StyleSheet/compiler`):
 *
 *     finalValue = 'none!important';                  // the element itself
 *     rules.push(selector + '>* ' + { pointerEvents: 'auto' });  // direct children
 *
 * So `box-none` is not "disable everything below me". It disables the element and
 * then *re-enables its direct children*. That second clause is what makes the tab
 * slots pressable: the row is disabled, the slots inside it are enabled.
 *
 * The trap: reading the rendered DOM shows `pointer-events: none` on the row and
 * it looks like the cause of dead tabs. It is the opposite — it is the mechanism
 * that lets taps through the row's transparent area while still reaching each
 * slot. Removing it from the wrap, the stage, the row or the disc anchor silently
 * makes every tab in the dock unpressable, with no console error, and the tab
 * strip still *looks* completely normal. That was observed on a real build.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'src');
const BAR = readFileSync(join(ROOT, 'core', 'navigation', 'docks', 'CustomerDock.tsx'), 'utf8');

test('the dock keeps box-none on every layer that wraps the tab slots', () => {
  /*
   * Five layers each have to keep `box-none`:
   *   wrap       — floats over the screens; must not eat taps in its padding
   *   stage      — the bar's height box, mostly transparent above the silhouette
   *   row        — the flex row of slots; the children clause enables the slots
   *   discSlot   — the disc's own row slot; the disc now renders INSIDE it
   *                (row 46 gutter anchor), and `none` here would kill the
   *                disc's touches on native, so it is box-none and passes
   *                hits to its subtree only
   *   discAnchor — same deal for the raised centre disc
   *
   * Counted rather than regex-matched per layer: the JSX is long and a pattern
   * that spans hundreds of lines is brittle. The invariant that matters is that
   * all five survive; if someone deletes one, the count drops.
   */
  const boxNone = BAR.match(/pointerEvents="box-none"/g) ?? [];
  assert.equal(
    boxNone.length,
    5,
    `CustomerDock must keep 5 pointerEvents="box-none" layers (wrap, stage, row, ` +
      `discSlot, discAnchor) — found ${boxNone.length}. On web box-none is what ` +
      `re-enables the child slots; deleting one makes the whole dock untappable. ` +
      `See the header of this test before "fixing" it.`,
  );

  // The layers that must specifically still carry it.
  assert.ok(
    BAR.split('\n').some((line) => line === '        pointerEvents="box-none"'),
    'the wrap lost box-none',
  );
  assert.match(BAR, /styles\.row\} pointerEvents="box-none"/, 'the row lost box-none');
});

test('the tab slot keeps its press handler wired', () => {
  /*
   * `pointerEvents="none"` on the slot's *decorative* children (capsule, dot) is
   * correct and required — they must not intercept the hit. What must never
   * disappear is the handler on the Pressable itself.
   */
  const slot = readFileSync(
    join(ROOT, 'core', 'navigation', 'components', 'TabBarItem.tsx'),
    'utf8',
  );
  assert.match(slot, /onPress=\{handlePress\}/, 'the slot must wire onPress to its handler');
  assert.match(slot, /accessibilityRole="tab"/, 'the slot must stay a tab for a11y');
});
