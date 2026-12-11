/**
 * The sign-in screen must survive the keyboard.
 *
 * The bug: the hero, the phone field, the OTP boxes and the verify button all fit
 * because the illustration shrinks on a short screen — but "short" was measured
 * with the window height, which does not change when a keyboard opens on Android
 * or iOS. With ~40% of the glass taken by a keypad the hero kept its size and the
 * OTP row went underneath it.
 *
 * These are the decisions the screen makes, written as a function so they can be
 * checked without a renderer. The screen must compute them the same way — the
 * source guard at the bottom asserts that it does.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const screen = readFileSync(
  join(here, '..', 'src', 'screens', 'customer', 'auth', 'LoginOtpScreen.tsx'),
  'utf8',
);
const hook = readFileSync(
  join(here, '..', 'src', 'core', 'platform', 'useKeyboardHeight.ts'),
  'utf8',
);
const heroSource = readFileSync(
  join(here, '..', 'src', 'screens', 'customer', 'auth', 'LoginHero.tsx'),
  'utf8',
);
/**
 * The bugs these tests guard against are all described in the file's own
 * comments ("the computed height was `windowHeight - 24`…"), so asserting
 * against the raw source is assertion against prose: delete both landscape
 * anchors while the comment survives and the test still passes. Strip comments
 * first — comments may explain the old bug, code may not repeat it.
 */
const heroCode = heroSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The same thresholds the screen uses. */
const layout = (windowHeight: number, keyboardHeight: number) => {
  const visibleHeight = Math.max(0, windowHeight - keyboardHeight);
  const keyboardOpen = keyboardHeight > 0;
  return {
    visibleHeight,
    keyboardOpen,
    isShort: visibleHeight < 700 || keyboardOpen,
    isVeryShort: visibleHeight < 560 || (keyboardOpen && visibleHeight < 640),
  };
};

test('a tall phone with no keyboard keeps the full hero', () => {
  const l = layout(900, 0);
  assert.equal(l.isShort, false, '900dp has room for the illustration');
  assert.equal(l.isVeryShort, false);
});

test('a keyboard on a tappable phone always switches to the compact hero', () => {
  // A 900dp phone with a 380dp keypad has 520dp of glass left. Before the fix
  // this still reported isShort=false, because 900 is not < 700.
  const l = layout(900, 380);
  assert.equal(l.keyboardOpen, true);
  assert.equal(l.visibleHeight, 520);
  assert.equal(l.isShort, true, 'the keypad must force the compact layout');
});

test('a short landscape window with a keyboard is treated as very short', () => {
  // Landscape keyboard takes most of the screen: 400 - 260 = 140dp.
  const l = layout(400, 260);
  assert.equal(l.visibleHeight, 140);
  assert.equal(l.isVeryShort, true);
});

test('a keyboard taller than the window cannot produce a negative height', () => {
  const l = layout(300, 360);
  assert.equal(l.visibleHeight, 0, 'clamped — a negative height breaks flex maths');
  assert.equal(l.isVeryShort, true);
});

test('the screen measures against the visible height, not the window', () => {
  assert.match(screen, /useKeyboardHeight\(\)/, 'the screen must subscribe to the keyboard');
  assert.match(
    screen,
    /const isShort = visibleHeight < 700 \|\| keyboardOpen;/,
    'isShort must consider the keyboard, not only the window height',
  );
  assert.doesNotMatch(
    screen,
    /const isShort = height < 700/,
    'the window height is the bug — measuring it is what let the OTP row scroll away',
  );
});

/**
 * The rail bug had two halves and the first fix only landed one of them.
 * `top: 0; bottom: 0` is inert while the base style still sets an explicit
 * `height` — an explicit height wins over `bottom`, so the rail kept the
 * pre-keyboard height and overflowed the shrunk parent. Both halves are
 * asserted here so neither can be dropped again.
 */
test('the landscape rail stretches to its parent instead of a computed height', () => {
  assert.match(heroCode, /\btop: 0\b/, 'the rail must anchor to the parent top');
  assert.match(heroCode, /\bbottom: 0\b/, 'the rail must anchor to the parent bottom');
  assert.match(
    heroCode,
    /height: 'auto'/,
    'the base style sets an explicit height, and an explicit height overrides `bottom`',
  );
  assert.doesNotMatch(heroCode, /windowHeight/, 'a pre-keyboard window height is exactly the bug');
});

test('the hero never swallows touches meant for the form', () => {
  assert.match(
    heroCode,
    /pointerEvents="none"[\s\S]*style=/,
    'pointerEvents is a prop, not a style',
  );
  assert.doesNotMatch(
    heroCode,
    /pointerEvents:\s*'none'/,
    'in a style object it is silently ignored',
  );
});

test('the keyboard hook listens to both platforms and cleans up', () => {
  assert.match(hook, /keyboardWillShow|keyboardDidShow/, 'show must be observed');
  assert.match(hook, /keyboardWillHide|keyboardDidHide/, 'hide must be observed');
  assert.match(hook, /\.remove\(\)/, 'listeners must be removed on unmount');
  assert.match(hook, /Math\.max\(0, height - keyboardHeight\)/, 'available height must clamp at 0');
});
