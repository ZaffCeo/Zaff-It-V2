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

const styles_file = () =>
  readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'reuseEntryStyles.ts'),
    'utf8',
  );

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

test('used and rented are two rails, in that order, with no second door above them', () => {
  const used = ENTRY.indexOf("filterListings(visibleItems, 'buy')");
  const rent = ENTRY.indexOf("filterListings(visibleItems, 'rent')");
  assert.ok(used > 0 && rent > 0, 'both rails are rendered');
  assert.ok(used < rent, 'used items first, rentals second — the founder asked for that order');

  /*
   * Round 129: the band ends in a labelled Explore button, so the right-aligned "View all ›"
   * line that used to sit between the artwork and the rails is gone. Two labels for one tap
   * is the clutter every round since 125 has been cutting.
   */
  assert.equal(
    (ENTRY.match(/reuseViewAll\}/g) ?? []).length,
    0,
    "the door is the band's button now, not a line under it",
  );
  assert.ok(!/doorRow|styles\.doorText/.test(ENTRY), 'the View all line is removed, not renamed');
  assert.ok(!/doorText|doorRow|door:/.test(styles_file()), 'and its styles went with it');
  assert.ok(!/reuseUsedTitle|reuseRentTitle/.test(ENTRY), 'per-rail headings are gone');

  /* The sample's card anatomy: a colour spine, a chip, a price. */
  const styles = styles_file();
  assert.match(styles, /spineSale: \{ backgroundColor: WARM\.leaf \}/);
  assert.match(styles, /spineRent: \{ backgroundColor: WARM\.cta \}/);
  assert.match(styles, /chipSale: \{ backgroundColor: SURFACE_CREAM\.greenChipBg \}/);
  assert.match(styles, /chipRent: \{ backgroundColor: SURFACE_CREAM\.amberChipBg \}/);
});

test('the band is thinner, keeps the art whole, and carries an Explore door beside it', () => {
  const styles = styles_file();
  const band = styles.slice(styles.indexOf('band: {'), styles.indexOf('bandArt:'));
  const art = styles.slice(styles.indexOf('bandArt: {'), styles.indexOf('explore: {'));

  /*
   * Round 129, requirement one and two: the full-width hero (152 dp at 1080 × 460) became
   * a thin row — 116 dp — so a door could stand *beside* the artwork instead of on it.
   */
  assert.match(band, /height: REUSE_BAND_HEIGHT/, 'the band takes its height from the theme');
  assert.match(band, /flexDirection: 'row'/, 'art and door share one row');
  assert.match(band, /marginHorizontal: SPACING\.sm/, 'it sits inside the page gutter');
  assert.match(
    band,
    /borderWidth: StyleSheet\.hairlineWidth/,
    'a thin hairline separates the banner from the page',
  );
  assert.match(band, /borderColor: WARM\.sandBorder/);

  /* The art keeps its own ratio and is never cropped: `contain`, not `cover`. */
  assert.match(art, /height: REUSE_ART_HEIGHT/);
  assert.ok(!/aspectRatio/.test(art), 'no hard-coded hero ratio: the box owns the height');
  assert.match(styles, /bandArtImage: \{ width: '100%', height: '100%' \}/);
  assert.match(ENTRY, /contentFit="contain"/, 'the wordmark and the cheetah are never cut');
  assert.match(ENTRY, /contentPosition="left center"/, 'slack goes to the door, not the gutter');
  assert.match(ENTRY, /transition=\{null\}/, 'no fade-in when the feed recycles the band');

  const theme = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'reuseBandTheme.ts'),
    'utf8',
  );
  /* Thinner than the hero it replaces: 116 / 96, not 152. */
  assert.match(theme, /REUSE_BAND_HEIGHT = 116/);
  assert.match(theme, /REUSE_ART_HEIGHT = 96/);
  assert.match(theme, /REUSE_ART_RATIO = 3072 \/ 1257/, "the trimmed crop's own ratio");

  /*
   * Requirement three: the door is premium and belongs to the art — the wordmark's green
   * gradient, the art's own gold as a hairline ring and an arrow, white AA label.
   */
  const door = styles.slice(styles.indexOf('explore: {'), styles.indexOf('exploreFill:'));
  assert.match(door, /backgroundColor: REUSE_GREEN_TOP/);
  assert.match(door, /borderColor: REUSE_GOLD_RING/, 'the gold ring is the premium tell');
  assert.match(door, /borderRadius: RADII\.full/, 'a pill, at the brand pill radius');
  assert.match(door, /elevation: 4/, 'and it floats on Android too, not just iOS');
  assert.match(
    styles,
    /explorePressed: \{\s*transform: \[\{ scale: 0\.96 \}\]/,
    'press is transform-only',
  );
  assert.match(ENTRY, /colors=\{\[REUSE_GREEN_TOP, REUSE_GREEN_BOTTOM\]\}/, 'lit top edge');
  assert.match(ENTRY, /name="arrow-forward"/);
  assert.match(ENTRY, /\{t\.reuseExplore\}/, "labelled in the customer's language");
  assert.match(ENTRY, /\{t\.reuseViewAllLabel\}/, 'and announced as the hub door');

  /*
   * Still nothing on top of the artwork (round 128): no arrow disc, no badge, no overlay.
   * Every corner of the sheet is already used by the wordmark, the mascot or the strapline.
   */
  assert.ok(!/bannerGo/.test(styles), 'no floating disc on the artwork');
  assert.ok(!/position: 'absolute', top: 0, right: 0, bottom: 0, left: 0/.test(styles));
});
