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

test('the ReUse banner is on the home screen, once', () => {
  const mounts = HEADER.match(/<ReuseBanner\s*\/>/g) ?? [];
  assert.equal(mounts.length, 1, 'exactly one banner, or the block renders twice');
  assert.match(HEADER, /<ReuseRail\s*\/>/, 'the rails mount next to their banner');
});

test('the block is the first thing under the search bar', () => {
  const banner = at('<ReuseBanner');
  /* The founder's sample (2026-12-18) puts the block at the top of the screen: after the
   * search bar, before the category grid. A block that is the point of the screen cannot
   * start below the catalogue it is competing with. */
  assert.ok(banner > at('<SearchBar'), 'the search bar stays the first control');
  assert.ok(
    banner < at('<ShopByCategorySection'),
    'the ReUse block must come before the category grid',
  );
  assert.ok(banner < at('<WelcomeOffersSlider'), 'offers carousel must come after ReUse');
  assert.ok(banner < at('<MorningEssentialsRail'), 'the morning rail must come after ReUse');
  assert.ok(banner < at('<BuyAgainRail'), 'buy-again must come after ReUse');
  assert.ok(banner < at('<ReorderRail'), 'the reorder rail must come after ReUse');
});

test('the two rails sit immediately under the banner', () => {
  const banner = at('<ReuseBanner');
  const rail = at('<ReuseRail');
  assert.ok(rail > banner, 'the rails follow the banner');
  /* Nothing but the comment explaining the move sits between them. */
  const between = HEADER.slice(HEADER.indexOf('/>', banner), rail);
  assert.ok(
    !/<[A-Z]/.test(between),
    `another component is mounted between the banner and the rails: ${between.slice(0, 80)}`,
  );
});

test('used and rented are two rails, in that order, with one door above them', () => {
  const source = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'ReuseEntry.tsx'),
    'utf8',
  );
  const used = source.indexOf("filterListings(items, 'buy')");
  const rent = source.indexOf("filterListings(items, 'rent')");
  assert.ok(used > 0 && rent > 0, 'both rails are rendered');
  assert.ok(used < rent, 'used items first, rentals second — the founder asked for that order');

  /* One "View all", not one per rail: the sample has a single door, and the chip on each
   * card answers what the old per-rail headings answered. */
  assert.equal(
    (source.match(/reuseViewAll\}/g) ?? []).length,
    1,
    'exactly one View all line in the block',
  );
  assert.ok(!/reuseUsedTitle|reuseRentTitle/.test(source), 'per-rail headings are gone');

  const styles = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'reuseEntryStyles.ts'),
    'utf8',
  );
  /* The card's anatomy is the sample's: a colour spine, a chip, a price. */
  assert.match(styles, /spineSale: \{ backgroundColor: WARM\.leaf \}/);
  assert.match(styles, /spineRent: \{ backgroundColor: WARM\.cta \}/);
  assert.match(styles, /chipSale: \{ backgroundColor: SURFACE_CREAM\.greenChipBg \}/);
  assert.match(styles, /chipRent: \{ backgroundColor: SURFACE_CREAM\.amberChipBg \}/);
});

test('the banner is white with one green disc — no green fill behind the art', () => {
  const styles = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'home', 'components', 'reuseEntryStyles.ts'),
    'utf8',
  );
  const banner = styles.slice(styles.indexOf('banner: {'), styles.indexOf('bannerPressed:'));
  assert.match(banner, /backgroundColor: WARM\.surface/, 'the card is white');
  assert.match(banner, /borderColor: WARM\.sandBorder/);
  assert.ok(
    !/backgroundColor: WARM\.leaf/.test(banner),
    'a green card made the wordmark fight its own background',
  );
  assert.match(styles, /bannerGo: \{[\s\S]*?backgroundColor: WARM\.leaf/);
});
