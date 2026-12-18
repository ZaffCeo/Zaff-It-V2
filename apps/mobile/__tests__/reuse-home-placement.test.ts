/**
 * Where the ReUse block sits on the home screen.
 *
 * ## Why this is a test and not a comment
 *
 * The block was mounted, correct, and invisible: the artwork rendered fine, the rails
 * worked, and it all sat ~1,400 dp down the header — past the category grid, the offer
 * carousel, Buy Again, Zaff Fresh, stores nearby, Steal Deals, the promo carousel, the
 * reorder rail and the services strip. Every screenshot of the top of the screen was
 * accurate and every one of them was missing the banner. The founder reported it as
 * "banner dikhai nahi de raha", which was the truth.
 *
 * A component test cannot catch that class of bug either — a mounted banner renders.
 * Only the *order* in the header decides whether a customer ever sees it, so the order
 * is what this file asserts, straight from the source that renders it.
 *
 * The rules:
 *
 *  1. The ReUse block comes after the search bar and the category grid — it is a
 *     destination, not a replacement for the way into the catalogue.
 *  2. It comes before the first rail that is not the catalogue's own (welcome offers,
 *     morning essentials, buy again) — i.e. it is in the first screenful.
 *  3. The two rails sit immediately under the banner, used first and rentals second,
 *     with no other section between them.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const HEADER = readFileSync(
  join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'HomeHeader.tsx'),
  'utf8',
);

const at = (needle: string) => {
  const index = HEADER.indexOf(needle);
  assert.notEqual(index, -1, `HomeHeader no longer contains ${needle}`);
  return index;
};

const ENTRY = readFileSync(
  join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'ReuseEntry.tsx'),
  'utf8',
);

test('the home screen mounts the block once, and the block holds both pieces', () => {
  const mounts = HEADER.match(/<ReuseBlock\s*\/>/g) ?? [];
  assert.equal(mounts.length, 1, 'exactly one block, or the section renders twice');
  assert.ok(
    !/<ReuseBanner\s*\/>/.test(HEADER),
    'the banner is mounted by the block, not the screen',
  );
  assert.ok(!/<ReuseRail\s*\/>/.test(HEADER), 'the rails are mounted by the block, not the screen');

  /*
   * No frame (founder, round 127: "Reuse ko ek frame me dalne ke wajah se small ho gaya
   * hai, frame se nikalo"). The block is a sequence on the page: the artwork edge to
   * edge, the door, the rails. A box around it cost width on the one screen that needs
   * width most.
   */
  const block = ENTRY.slice(ENTRY.indexOf('export const ReuseBlock'));
  assert.match(block, /<ReuseBanner \/>/);
  assert.match(block, /<ReuseRail \/>/);
  assert.match(block, /styles\.block/);
  assert.ok(!/styles\.frame/.test(ENTRY), 'the frame is gone, not renamed');
});

test('the block sits above More services, where the sliding carousel was', () => {
  const block = at('<ReuseBlock');
  const more = at('{t.homeMoreServices}');
  assert.ok(block < more, 'ReUse is directly above the More services heading');
  /* The carousel it replaced is gone, and its 4.2 s interval with it. */
  assert.ok(!/<GradientBanner/.test(HEADER), 'the sliding promo banner is removed');
  assert.ok(!/PROMO_SLIDES/.test(HEADER), 'and its slide data is no longer imported');
  assert.ok(!/\bpromoIndex\b/.test(HEADER), 'nor its rotation state');
});

test('the block is after the catalogue rails, not above the category grid', () => {
  const block = at('<ReuseBlock');
  assert.ok(block > at('<ShopByCategorySection'), 'categories stay at the top of the screen');
  assert.ok(block > at('<ReorderRail'), 'the reorder rail comes first');
});

test('used and rented are two rails, in that order, under one small door', () => {
  const used = ENTRY.indexOf("filterListings(items, 'buy')");
  const rent = ENTRY.indexOf("filterListings(items, 'rent')");
  assert.ok(used > 0 && rent > 0, 'both rails are rendered');
  assert.ok(used < rent, 'used items first, rentals second — the founder asked for that order');

  assert.equal(
    (ENTRY.match(/reuseViewAll\}/g) ?? []).length,
    1,
    'exactly one View all line in the block',
  );
  assert.ok(!/reuseUsedTitle|reuseRentTitle/.test(ENTRY), 'per-rail headings are gone');

  const styles = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'reuseEntryStyles.ts'),
    'utf8',
  );
  /* Smaller door, tighter to the artwork. */
  const door = styles.slice(styles.indexOf('doorText:'), styles.indexOf('rail:'));
  assert.match(door, /labelMd/, 'the View all line is the small label size');
  assert.match(styles, /marginTop: 2,/);
  /* The sample's card anatomy: a colour spine, a chip, a price. */
  assert.match(styles, /spineSale: \{ backgroundColor: WARM\.leaf \}/);
  assert.match(styles, /spineRent: \{ backgroundColor: WARM\.cta \}/);
  assert.match(styles, /chipSale: \{ backgroundColor: SURFACE_CREAM\.greenChipBg \}/);
  assert.match(styles, /chipRent: \{ backgroundColor: SURFACE_CREAM\.amberChipBg \}/);
});

test('the banner renders the artwork, edge to edge, with nothing on top of it', () => {
  const styles = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'reuseEntryStyles.ts'),
    'utf8',
  );
  const banner = styles.slice(styles.indexOf('banner: {'), styles.indexOf('bannerPressed:'));
  /* Edge to edge on the page's own paper, not a white card inside a gutter. */
  assert.match(banner, /width: '100%'/);
  assert.match(banner, /aspectRatio: 1080 \/ 460/, 'the art owns the ratio');
  assert.ok(
    !/backgroundColor: WARM\.leaf/.test(banner),
    'a green fill made the wordmark fight its own background',
  );

  /*
   * The regression this pins: the picture used to be a `flex: 1` child with
   * `height: '100%'` inside a centred row, which is a zero-height box — the card stayed
   * white and the founder saw an empty banner. The image is absolutely filled now, so it
   * cannot collapse on either renderer.
   */
  assert.match(
    styles,
    /bannerArt: \{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 \}/,
    'the artwork is positioned, not flexed',
  );
  /*
   * The arrow disc is gone (round 128). There is no empty corner in the founder's art —
   * the wordmark owns the left, the mascot the right, the strapline the bottom — and the
   * disc sat on the cheetah's foot and clipped the last dot of "BUY · SELL · RENT". The
   * banner is a hero (tapping it is expected) and "View all" underneath is the door.
   */
  assert.ok(!/bannerGo/.test(styles), 'no floating disc on the artwork');
});
