/**
 * The wishlist rules and the ReUse dock — what the founder asked for, asserted.
 *
 * Two different questions, one file because they are one feature:
 *
 *  1. **The wishlist** ("Saved means Wishlist — jo item heart karega wo user ke wishlist
 *     me rahega") is set arithmetic, so it is tested as arithmetic: toggling twice is
 *     identity, the input set is never mutated, and the list keeps the order the customer
 *     hearted things in.
 *  2. **The dock** ("neeche Zaff-It jaisa Navbar, beech me round shape Sell") is layout,
 *     and layout cannot be mounted in a node test. So the source is read the way the
 *     other source-truth tests in this repo are: four tab slots, one Sell disc, and the
 *     disc is a *button*, not a tab it can never be selected as.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  EMPTY_SAVED,
  heartLabel,
  isSaved,
  savedCount,
  toggleSaved,
  wishlistOf,
} from '../src/core/reuse/wishlist.ts';

const SRC = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

test('a heart toggles on, then off, and never mutates the set it was given', () => {
  const empty = EMPTY_SAVED;
  const one = toggleSaved(empty, 'listing-a');

  assert.equal(isSaved(one, 'listing-a'), true);
  assert.equal(isSaved(empty, 'listing-a'), false, 'the old set must not change');
  assert.notEqual(one, empty, 'a new set, so React sees a real change');

  const back = toggleSaved(one, 'listing-a');
  assert.equal(isSaved(back, 'listing-a'), false);
  assert.equal(isSaved(one, 'listing-a'), true, 'still not mutated on the way back');
  assert.equal(savedCount(back), 0);
});

test('the count is the number of hearts, and saving twice is one entry', () => {
  let saved = toggleSaved(EMPTY_SAVED, 'a');
  saved = toggleSaved(saved, 'b');
  saved = toggleSaved(saved, 'c');
  assert.equal(savedCount(saved), 3);
  /* Remove-and-re-add is not a duplicate. */
  saved = toggleSaved(toggleSaved(saved, 'b'), 'b');
  assert.equal(savedCount(saved), 3);
});

test('the wishlist keeps the order the customer saved in, and drops what it cannot show', () => {
  const rows = [
    { id: 'a', title: 'Cycle' },
    { id: 'b', title: 'Mixer' },
    { id: 'c', title: 'Sofa' },
  ];
  /* Newest-first, as the table returns it: c was hearted last, so it is first. */
  const list = wishlistOf(rows, ['c', 'a', 'gone']);
  assert.deepEqual(
    list.map((r) => r.id),
    ['c', 'a'],
  );
  assert.equal(list[1].title, 'Cycle');
});

test('the heart says which state it is in, because the label is the state', () => {
  const labels = { save: 'Save', saved: 'Saved' };
  assert.equal(heartLabel(false, labels), 'Save');
  assert.equal(heartLabel(true, labels), 'Saved');
});

/* ── the dock ─────────────────────────────────────────────────────────────── */

const DOCK = read('features/reuse/components/ReuseDock.tsx');

test('the dock has four tab slots around a centre Sell disc', () => {
  for (const slot of ["'buy'", "'rent'", "'wishlist'", "'chats'"]) {
    assert.ok(DOCK.includes(`slot: ${slot}`), `missing dock slot ${slot}`);
  }
  /* Two on the left of the disc, two on the right — the app's own 2 + disc + 2 shape. */
  const left = DOCK.slice(DOCK.indexOf('const left:'), DOCK.indexOf('const right:'));
  const right = DOCK.slice(DOCK.indexOf('const right:'), DOCK.indexOf('const tab = '));
  assert.equal((left.match(/slot: '/g) ?? []).length, 2, 'two slots left of the disc');
  assert.equal((right.match(/slot: '/g) ?? []).length, 2, 'two slots right of the disc');
});

test('Sell is a button and the rest are tabs', () => {
  assert.match(DOCK, /accessibilityRole="tab"/);
  assert.match(DOCK, /accessibilityRole="button"\n\s+accessibilityLabel=\{labels\.sellLabel\}/);
  /* A disc that reports `selected` would be a tab in a screen reader's mind. */
  const disc = DOCK.slice(DOCK.indexOf('accessibilityLabel={labels.sellLabel}'));
  assert.ok(
    !disc.slice(0, 400).includes('accessibilityState'),
    'the Sell disc must not claim a selected state',
  );
});

test('the hub renders the dock, not the old segmented pill', () => {
  const screen = read('screens/customer/reuse/ReUseScreen.tsx');
  assert.match(screen, /<ReuseDock\b/);
  assert.ok(!/hubStyles\.segment(Sell|Active|Text)?\b/.test(screen), 'old segments are gone');
  assert.ok(!/bottomBar/.test(screen), 'the old bottom bar is gone');

  const styles = read('screens/customer/reuse/reuseStyles.ts');
  assert.ok(!/segmentSell/.test(styles), 'dead segment styles should not linger');
});

test('the heart is on the card and in the item sheet', () => {
  const card = read('screens/customer/reuse/ReuseGridCard.tsx');
  assert.match(card, /name=\{saved \? 'heart' : 'heart-outline'\}/);
  assert.match(card, /accessibilityLabel=\{saved \? saveLabels\.saved : saveLabels\.save\}/);
  /* 32dp disc + 8dp hitSlop on each side = 48dp of touch, past the 44dp floor. */
  assert.match(card, /hitSlop=\{8\}/);

  const sheet = read('screens/customer/reuse/ReuseItemSheet.tsx');
  assert.match(sheet, /onToggleSave/);
  assert.match(sheet, /name=\{saved \? 'heart' : 'heart-outline'\}/);
});
