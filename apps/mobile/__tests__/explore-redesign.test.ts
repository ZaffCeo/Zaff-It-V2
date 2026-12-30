import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const {
  buildExploreErrands,
  buildExploreShareMessage,
  buildExploreVerticals,
  exploreLenses,
  filterExploreErrands,
  filterExploreVerticals,
  resolveTownPulse,
} = await import('../src/features/explore/exploreDiscovery.ts');

const { en } = await import('../src/i18n/locales/en.ts');
const { hi } = await import('../src/i18n/locales/hi.ts');
const { hiLatn } = await import('../src/i18n/locales/hi-Latn.ts');
const { mwr } = await import('../src/i18n/locales/mwr.ts');

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const NAV_TYPES = readFileSync(join(root, 'apps/mobile/src/navigation/types.ts'), 'utf8');
const EXPLORE_SCREEN = readFileSync(
  join(root, 'apps/mobile/src/screens/customer/explore/ExploreScreen.tsx'),
  'utf8',
);

const BANNED_COMPETITORS = /\b(blinkit|zepto|swiggy|zomato|amazon|flipkart|razorpay)\b/i;

test('Explore v3 covers all 8 customer town verticals and routes exist in navigation types', () => {
  const verticals = buildExploreVerticals(en, 5);
  assert.equal(verticals.length, 8);

  for (const card of verticals) {
    assert.ok(
      new RegExp(`\\b${card.route}:`).test(NAV_TYPES),
      `Explore vertical route "${card.route}" missing from CustomerStackParamList`,
    );
    assert.ok(card.title.trim().length > 0);
    assert.ok(card.subtitle.trim().length > 0);
    assert.ok(card.badgeText.trim().length > 0);
  }
});

test('lens tabs and search queries filter verticals and errands accurately', () => {
  const verticals = buildExploreVerticals(en, 4);
  const foodCare = filterExploreVerticals(verticals, 'food_care', '');
  assert.deepEqual(
    foodCare.map((c) => c.id),
    ['food', 'meds'],
  );

  const laundrySearch = filterExploreVerticals(verticals, 'all', 'press');
  assert.deepEqual(
    laundrySearch.map((c) => c.id),
    ['laundry'],
  );

  const errands = buildExploreErrands(en);
  assert.equal(errands.length, 5);
  assert.deepEqual(
    filterExploreErrands(errands, 'xerox').map((e) => e.id),
    ['print'],
  );
});

test('IST town pulse resolves honest dayparts and never fabricates social proof', () => {
  const morning = resolveTownPulse(8, 3, 2, en);
  const midday = resolveTownPulse(14, 3, 2, en);
  const evening = resolveTownPulse(19, 3, 2, en);
  const night = resolveTownPulse(23, 3, 2, en);

  assert.equal(morning.window, 'morning');
  assert.equal(midday.window, 'midday');
  assert.equal(evening.window, 'evening');
  assert.equal(night.window, 'night');
  assert.equal(morning.openCount, 5);
  assert.doesNotMatch(EXPLORE_SCREEN, /\b(1,200\+|4\.9\s*★|karigar abhi available)\b/i);
});

test('viral invite share copy formats INR cleanly across all 4 locales with zero competitor mentions', () => {
  for (const dict of [en, hi, hiLatn, mwr]) {
    assert.equal(exploreLenses(dict).length, 5);
    const msg = buildExploreShareMessage(dict, 'MKRN99');
    assert.match(msg, /MKRN99/);
    assert.match(msg, /₹50/);
    assert.doesNotMatch(msg, BANNED_COMPETITORS);
    assert.doesNotMatch(msg, /✨/);
  }
});
