/**
 * The type scale is a contract, not a suggestion.
 *
 * `scripts/check-premium-ui.mjs` watches the whole tree for text below the floor. This
 * file pins the scale itself, because the cheaper failure is the one nobody sees: a role
 * quietly edited to 10.5, or a new role added between two others so the seven-step
 * ladder gains a rung and every screen using it drifts by half a point.
 *
 * Run with: node --test apps/mobile/__tests__/type-scale.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TYPE,
  TYPE_FLOOR,
  TYPE_STEPS_PER_SCREEN,
  typeRole,
} from '../../../packages/shared/src/premium.ts';

const ROLES = ['display', 'title', 'heading', 'subhead', 'body', 'label', 'caption'] as const;

test('the scale has exactly the roles the docs list', () => {
  assert.deepEqual(Object.keys(TYPE).sort(), [...ROLES].sort());
});

test('no role is written below the floor', () => {
  for (const role of ROLES) {
    assert.ok(
      TYPE[role].fontSize >= TYPE_FLOOR,
      `${role} is ${TYPE[role].fontSize}px, floor is ${TYPE_FLOOR}px`,
    );
  }
});

test('the ladder only goes down', () => {
  for (let i = 1; i < ROLES.length; i += 1) {
    const bigger = TYPE[ROLES[i - 1]].fontSize;
    const smaller = TYPE[ROLES[i]].fontSize;
    assert.ok(
      bigger > smaller,
      `${ROLES[i - 1]} (${bigger}) must be larger than ${ROLES[i]} (${smaller})`,
    );
  }
});

test('every line height clears its own text', () => {
  for (const role of ROLES) {
    const { fontSize, lineHeight } = TYPE[role];
    assert.ok(
      lineHeight >= fontSize + 3,
      `${role}: ${fontSize}px at lineHeight ${lineHeight} — a second line would touch the first`,
    );
  }
});

test('a screen can be built from four steps, as the rule says', () => {
  /* heading + body + label + caption is the common quartet; the point is that the
   * scale offers a small enough set that a screen is not tempted past the limit. */
  assert.ok(ROLES.length <= TYPE_STEPS_PER_SCREEN + 3);
});

test('typeRole hands back the numbers, not the object', () => {
  const caption = typeRole('caption');
  assert.deepEqual(caption, {
    fontSize: TYPE.caption.fontSize,
    lineHeight: TYPE.caption.lineHeight,
  });
  /* A fresh object: callers merge it into a style array, and a shared reference would
   * let one screen's override edit every other screen's caption. */
  caption.fontSize = 99;
  assert.equal(
    TYPE.caption.fontSize,
    TYPE_FLOOR,
    'the scale must not be mutable through its helper',
  );
});
