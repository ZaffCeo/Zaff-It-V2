/**
 * Zaffy's "thinking" bubble: the wait is now visible, and this pins it.
 *
 * Before this the transcript simply froze for one to three seconds while a
 * model-backed answer was in flight — the only feedback was a spinner inside the
 * send button, which is not where the eye is. Customers tapped send again.
 *
 * The bubble is also the first place `zaff-indicator.json` is used: it shipped in
 * the repo unused while every waiting state in the app was a spinner or nothing.
 *
 * Run with: node --test apps/mobile/__tests__/zaffy-thinking-bubble.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { en } from '../src/i18n/locales/en.ts';
import { hi } from '../src/i18n/locales/hi.ts';
import { hiLatn } from '../src/i18n/locales/hi-Latn.ts';
import { mwr } from '../src/i18n/locales/mwr.ts';

const SRC = join(import.meta.dirname, '..', 'src');
const BUBBLE = readFileSync(join(SRC, 'components', 'ZaffyThinkingBubble.tsx'), 'utf8');
const CHAT = readFileSync(
  join(SRC, 'screens', 'customer', 'support', 'ZaffyChatScreen.tsx'),
  'utf8',
);

test('the chat screen shows the bubble exactly while a reply is in flight', () => {
  assert.match(
    CHAT,
    /ListFooterComponent=\{sending \? <ZaffyThinkingBubble \/> : undefined\}/,
    'the bubble must be driven by `sending` — a permanently visible one would lie',
  );
});

test('the bubble animates with the designed asset, not a spinner', () => {
  assert.match(BUBBLE, /<LocalLottie/, 'use the shared renderer so web and native behave the same');
  assert.match(
    BUBBLE,
    /zaff-indicator\.json/,
    'zaff-indicator.json is the 0.6s ring built for this',
  );
  assert.doesNotMatch(BUBBLE, /ActivityIndicator/, 'a spinner was the state this replaces');
});

test('reduce-motion freezes the loop instead of removing the bubble', () => {
  assert.match(BUBBLE, /autoPlay=\{!reduced\}/, 'the animation must stop when the OS asks it to');
  assert.match(BUBBLE, /loop=\{!reduced\}/, 'a frozen frame must not keep looping');
  assert.match(
    BUBBLE,
    /accessibilityLiveRegion="polite"/,
    'screen readers must hear the wait begin',
  );
});

test('the meaning does not depend on the animation arriving', () => {
  /*
   * `lottieAffordability` skips the web renderer on 2G/3G and on two-core
   * devices, where it renders a transparent placeholder. If the label were
   * decorative the bubble would be an empty box on exactly the phones this app
   * is built for, so the label is the primary signal and the ring is the garnish.
   */
  assert.match(
    BUBBLE,
    /<Text style=\{styles\.label\}>\{label\}<\/Text>/,
    'the label is not optional',
  );
  assert.match(BUBBLE, /accessibilityLabel=\{label\}/, 'the progressbar needs the same words');
});

test('every locale can say it', () => {
  const dictionaries = { en, hi, 'hi-Latn': hiLatn, mwr } as Record<
    string,
    { zaffyThinking: string }
  >;
  for (const [locale, dict] of Object.entries(dictionaries)) {
    assert.equal(typeof dict.zaffyThinking, 'string', `${locale} is missing zaffyThinking`);
    assert.ok(dict.zaffyThinking.trim().length > 0, `${locale} has an empty zaffyThinking`);
  }
  assert.notEqual(hi.zaffyThinking, en.zaffyThinking, 'a Hindi customer must not read English');
});
