/**
 * One section head, enforced.
 *
 * Home had four of them — `FeedStyleSlots` at 16/800, the rails at 17/800,
 * `homeStyles` at 18/700, `ReuseEntry` with its own — so nine headings on one screen
 * came in three sizes and the page had no hierarchy: nothing looked like the start of
 * a section. `SectionHead` is now the only component that draws one.
 *
 * The rule, the number and the enforcement, per AGENTS.md §6:
 *
 *   Rule:    a home section heading is drawn by `SectionHead`, nowhere else
 *   Number:  one title size (17/800), one disc (28 dp), one gap (24 above / 12 below)
 *   Why:     three sizes for one role is why the founder could not say what was
 *            wrong with the screen, only that it felt "unfinished"
 *   Where:   this file, on every push
 *
 * Run with: node --test apps/mobile/__tests__/section-head.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const HOME = join(import.meta.dirname, '..', 'src', 'features', 'home');
const HEAD = readFileSync(join(HOME, 'components', 'SectionHead.tsx'), 'utf8');
const STYLES = readFileSync(join(HOME, 'homeStyles.ts'), 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}

const sources = walk(HOME).map((path) => ({
  path: path.slice(HOME.length + 1),
  text: readFileSync(path, 'utf8'),
}));

test('the section head is one size, and it is the rung on the ladder', () => {
  /*
   * 17/800 -> `TYPOGRAPHY.headlineMd` (20/26, display, 700).
   *
   * The old rung was right for a label row and wrong for a page: at 17/800 the six
   * section heads on Home sat at the same weight and near the same size as the
   * product names under them, so the feed had a header and then thirty cards with
   * nothing between. The head is now the page's second level, and it reads the
   * size from the type scale rather than typing a number — the ratchet's point is
   * that there is *one* rung, and a token cannot drift by a point.
   */
  assert.match(HEAD, /\.\.\.TYPOGRAPHY\.headlineMd/, 'title comes from the type scale');
  assert.match(
    HEAD,
    /title: \{\s*\n\s*\.\.\.TYPOGRAPHY\.headlineMd,\s*\n\s*letterSpacing: -0\.2,/,
    'one title rung, and the tracking belongs to the rung',
  );
  assert.match(HEAD, /const DISC_SIZE = 24;/, 'one disc size');
  assert.match(
    HEAD,
    /topGap = RHYTHM\.sectionGap/,
    'sections are 24 apart by default, and the number comes from RHYTHM',
  );
  assert.match(HEAD, /marginBottom: RHYTHM\.insideSection/, 'and 12 from their own content');
});

test('homeStyles keeps no second heading size', () => {
  assert.doesNotMatch(
    STYLES,
    /sectionTitle:/,
    'a shared `sectionTitle` is how 18/700 came back last time — the head owns the size',
  );
  assert.doesNotMatch(
    STYLES,
    /sectionHeaderRow:/,
    'a shared header row is a second head by another name',
  );
});

test('only SectionHead marks a heading in the home feature', () => {
  const offenders = sources
    .filter((file) => file.path !== join('components', 'SectionHead.tsx'))
    .filter((file) => /accessibilityRole="header"/.test(file.text))
    /*
     * The three allowed headings, each for a stated reason rather than by pattern:
     *
     *  - `FeedStyleSlots` names the editorial collection card from inside the card.
     *  - `ShopByCategorySection` draws the tier headings (Zaff Kwick, Same Day), which
     *    are level 2: 15/700, one rung under this head, because they belong to the
     *    "Shop By Category" section instead of competing with it.
     *  - `HomeHeaderTop` marks the page itself (the brand), which is a level above
     *    every section and must not look like one.
     */
    .filter((file) => file.path !== join('components', 'FeedStyleSlots.tsx'))
    .filter((file) => file.path !== join('components', 'ShopByCategorySection.tsx'))
    .filter((file) => file.path !== join('components', 'header', 'HomeHeaderTop.tsx'))
    .map((file) => file.path);

  assert.deepEqual(
    offenders,
    [],
    'these files draw a section heading without SectionHead — delete the local head',
  );
});

test('every block that starts a section goes through the head', () => {
  const expected = [
    'components/FeedStyleSlots.tsx',
    'components/FeedSlots.tsx',
    'components/HomeHeader.tsx',
    'components/HomeRows.tsx',
    'components/MorningEssentialsRail.tsx',
    'components/BuyAgainRail.tsx',
    'components/StoresNearbySection.tsx',
    'components/ShopByCategorySection.tsx',
    'components/FoodEntry.tsx',
  ];

  /* ReUse is deliberately absent: round 129 removed its heading, because the band above
   * the rails names the block and is its own door. A section with no head cannot be in
   * this list, and a future round that adds one back has to add it here. */
  const missing = expected.filter((path) => {
    const file = sources.find((candidate) => candidate.path === path);
    return (
      file === undefined ||
      !/from '\.\/SectionHead'|from '\.\.\/home\/components\/SectionHead'/.test(file.text)
    );
  });

  assert.deepEqual(missing, [], 'these sections stopped using the shared head');
});
