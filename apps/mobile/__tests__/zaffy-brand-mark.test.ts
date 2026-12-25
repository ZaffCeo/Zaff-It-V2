/**
 * Zaffy's face is the founder's mark, on every surface where Zaffy appears.
 *
 * The assistant shipped for months with a 🤖 emoji as its avatar in the chat —
 * two of them: the bubble header and the empty state — while the search capsule,
 * the home banner and the prompt rail all drew the real mark. An emoji is a
 * placeholder that survives review because it looks intentional, and it renders
 * differently on every OS, which is the opposite of a brand.
 *
 * These assertions are on source, like the edge-function ones: a component test
 * would need a renderer, and the failure this prevents is "someone typed an
 * emoji again", which source can see.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const read = (...p: string[]): string => readFileSync(join(ROOT, ...p), 'utf8');

const CHAT = read('apps/mobile/src/screens/customer/support/ZaffyChatScreen.tsx');
const CHAT_STYLES = read('apps/mobile/src/screens/customer/support/zaffyChatStyles.ts');
const BUBBLE = read('apps/mobile/src/components/ZaffyThinkingBubble.tsx');
const MARK = read('apps/mobile/src/features/search/components/ZaffyMark.tsx');

test('the chat draws the mark, and no emoji stands in for it', () => {
  assert.match(CHAT, /<ZaffyMark\b/, 'the assistant avatar must be the brand mark');
  assert.doesNotMatch(CHAT, /🤖/, 'no emoji avatar: it renders differently on every OS');
  assert.doesNotMatch(CHAT, /emptyMascot|zaffyAvatarText/, 'the emoji styles are dead and must go');
});

test('the empty state and the thinking bubble both carry the mark', () => {
  /* One surface left behind is how the emoji survived the first time. */
  const markUsages = CHAT.match(/<ZaffyMark\b/g) ?? [];
  assert.ok(
    markUsages.length >= 2,
    `expected the bubble and the empty state, found ${markUsages.length}`,
  );
  assert.match(BUBBLE, /<ZaffyMark\b/, 'the waiting bubble must show who is thinking');
});

test('the mark is one tintable asset, not a per-surface copy', () => {
  /* A flat single-colour PNG with alpha is what lets one file serve a gold disc,
     a dark screen and a white sheet without a second asset. */
  assert.match(MARK, /tintColor=/, 'without tintColor each surface would need its own file');
  assert.ok(
    existsSync(join(ROOT, 'apps/mobile/assets/zaffy/zaffy-mark.webp')),
    'mark asset missing',
  );
  assert.ok(
    existsSync(join(ROOT, 'apps/mobile/assets/zaffy/zaffy-mark.png')),
    'mark source missing',
  );
});

test('the dead emoji styles are gone from the stylesheet', () => {
  assert.doesNotMatch(CHAT_STYLES, /emptyMascot|zaffyAvatarText/);
});
