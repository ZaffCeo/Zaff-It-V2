/**
 * Shop-by-category tile data — the invariants that a redesign can silently break.
 *
 * The tiles are data, so nothing in the type system stops a future edit from
 * adding a tile whose id collides, pointing it at art that was never copied into
 * the bundle, or mapping it to a catalogue category that does not exist. Each of
 * those mistakes ships as a blank card or a dead tap, which is exactly the class
 * of defect a screenshot review misses because the grid still "looks full".
 *
 * Pure data, no React — same shape as the other tests in this folder.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const SRC = join(ROOT, 'src', 'features', 'catalogue', 'categoryTiles.ts');

const source = (await import('node:fs')).readFileSync(SRC, 'utf8');

/* The data module imports react-native for ImageSourcePropType, so it cannot be
 * imported here. Parse the pieces that matter instead — same technique the
 * invoice and return-reason tests use for their source files. */
// ids/backdrops come from the pure meta (no require()), artwork from the join file.
const { ALL_CATEGORY_META } = await import('../src/features/catalogue/categoryMeta.ts');
const ids = ALL_CATEGORY_META.map((t) => t.id);
const images = [
  // WebP or PNG: the tile art was converted to WebP for the web bundle
  // (`scripts/optimize-images.mjs`), and the test should not care which.
  ...source.matchAll(
    /require\('\.\.\/\.\.\/\.\.\/assets\/categories\/([a-z0-9-]+\.(?:webp|png))'\)/g,
  ),
].map((m) => m[1]);
// The mapping lives in the pure meta module, not the artwork join file. Reading
// the join file here made this test pass vacuously: it found zero references and
// stayed green while tiles pointed at category names the database never had.
const metaSource = (await import('node:fs')).readFileSync(
  join(ROOT, 'src', 'features', 'catalogue', 'categoryMeta.ts'),
  'utf8',
);
const catalogueRefs = [
  ...metaSource.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/catalogueCategories: \[([^\]]*)\]/g),
].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));

/**
 * Every category name a tile may point at: the original seed shelves plus the
 * ones live in production `public.categories` on 2026-12-29 (drinks, chocolates,
 * poha-sooji, personal care, ReSha's own four seed categories). A new mapping
 * needs the category to exist in the database first, not just here.
 */
const SEEDED_CATEGORIES = [
  'Dairy & Breakfast',
  'Atta, Rice & Dal',
  'Edible Oils & Masala',
  'Snacks & Biscuits',
  'Household & Cleaning',
  'Fruits & Veggies',
  'Cold Drinks',
  'Cans & Energy',
  'Juices',
  'Packaged Water',
  'Tea & Coffee',
  'Chocolates',
  'Poha, Sooji & Rava',
  'Personal Care',
  'Skincare & Home',
  'Burqa',
  'Abayas',
  'Naqab',
  'Ethnic Wear',
];

test('tile catalogue mapping is actually read by this test', () => {
  assert.ok(catalogueRefs.length > 0, 'parsed no catalogueCategories — the regex lost the file');
});

test('every tile id is unique', () => {
  assert.equal(ids.length, 16, `expected 16 tiles, found ${ids.length}`);
  assert.equal(new Set(ids).size, ids.length, `duplicate tile id in ${ids.join(', ')}`);
});

test('every tile has artwork that exists in the bundle', () => {
  assert.equal(images.length, 16, `expected 16 require()s, found ${images.length}`);
  for (const name of images) {
    const p = join(ROOT, 'assets', 'categories', name);
    assert.ok(existsSync(p), `tile art missing from the bundle: assets/categories/${name}`);
  }
});

test('every catalogue category a tile points at exists in the seed', () => {
  for (const ref of catalogueRefs) {
    assert.ok(
      SEEDED_CATEGORIES.includes(ref),
      `tile maps to "${ref}", which no seeded catalogue category is named — the tap would open an empty grid`,
    );
  }
});

test('the two delivery tiers keep their product promises', async () => {
  // The pills are a promise to the customer, not decoration: 25-30 min vs max
  // 2 hr. If either string changes, someone must change this test on purpose.
  const { DELIVERY_TIER_META } = await import('../src/features/catalogue/categoryMeta.ts');
  assert.equal(DELIVERY_TIER_META.length, 2, 'a third tier appeared — give it a promise');
  assert.equal(DELIVERY_TIER_META[0].badge, '25-30 Min');
  assert.equal(DELIVERY_TIER_META[1].badge, 'Max 2 Hr');
});

test('no tile carries a hardcoded colour', () => {
  // The whole point of the data module: backdrops are moods ('sun'|'sky'|'blush')
  // that the screen maps to PASTEL. A hex here would be the second palette.
  //
  // Comments are stripped first: the file's header deliberately lists the design's
  // original hexes beside the tokens that replaced them, and that mapping is
  // documentation, not code.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
  const hexes = code.match(/#[0-9A-Fa-f]{6}/g) ?? [];
  /*
   * PASTEL itself, spelled out. These are the warm palette's three moods — the
   * cool sky and the two creams were replaced when the app moved to alabaster,
   * because a blue disc behind a product cutout was the only cold object on a
   * warm page.
   */
  const allowed = new Set(['#FBF1E0', '#F1ECE6', '#FAEDE8']);
  const unexpected = hexes.filter((h) => !allowed.has(h.toUpperCase()) && !allowed.has(h));
  assert.deepEqual(unexpected, [], `tile data carries non-pastel hexes: ${unexpected.join(', ')}`);
});

test('the two tiers are visibly distinct, not just labelled', async () => {
  /*
   * Kwick and Same Day must not look like the same service twice. The requirement
   * was explicit ("alag alag karo"), and the failure mode is silent: someone
   * later points both tiers at the brand gold, the panels still render, and the
   * customer reads a 2-hour tile as if it were a 25-minute one.
   */
  const { DELIVERY_TIER_META } = await import('../src/features/catalogue/categoryMeta.ts');

  assert.equal(DELIVERY_TIER_META.length, 2);
  for (const tier of DELIVERY_TIER_META) {
    // Every tier must explain itself in one line — a title alone is a heading.
    assert.ok(tier.blurb.length > 12, `${tier.id} needs a blurb, not just a name`);
  }
  assert.notEqual(
    DELIVERY_TIER_META[0].icon,
    DELIVERY_TIER_META[1].icon,
    'the two tiers share an icon, so the panel header cannot tell them apart',
  );
  assert.notEqual(
    DELIVERY_TIER_META[0].badge,
    DELIVERY_TIER_META[1].badge,
    'the two tiers promise the same delivery window',
  );
});

test('a tile with no stock yet is marked with a word, not dimmed to invisibility', async () => {
  /*
   * Ten of the sixteen tiles have no catalogue behind them — Zaff Pharmacy,
   * Beauty & Care, and the whole Same Day tier. The treatment used to be 50%
   * artwork opacity plus a 15pt grey disc holding an 8pt clock, which at 390dp
   * measured as a smudge: the founder read the tier as *hidden*, and a customer
   * reads a half-drawn card as a broken app rather than an upcoming shelf.
   *
   * The state is now a gold pill with a word in it (`shopSoonChip`), and the
   * artwork keeps full colour. This pins the parts a restyle could quietly undo —
   * there is no renderer in this test, so it checks the source it would undo.
   */
  const grid = (await import('node:fs')).readFileSync(
    join(ROOT, 'src/features/catalogue/components/CategoryGrid.tsx'),
    'utf8',
  );
  const styles = (await import('node:fs')).readFileSync(
    join(ROOT, 'src/features/catalogue/components/categoryGridStyles.ts'),
    'utf8',
  );

  assert.equal(
    /!live && \{ opacity/.test(grid),
    false,
    'a not-live tile must not be dimmed — that is what made the tier read as hidden',
  );
  assert.match(grid, /styles\.soonBadgeText/, 'the pill needs a word, not just a glyph');
  assert.match(grid, /soonLabel/, 'the word must come in as a prop so it can be translated');
  /*
   * The pill has to hold its word. It used to be a 16pt-tall box with 8pt text and
   * no minimum width, so on a four-across tile "Soon" was clipped on the right and
   * read as "Soom" in the founder's screenshot; 8pt also clipped the Devanagari
   * halant in जल्दी. It then sat at 9.5pt — below the app's 11pt floor, which round 132
   * made enforceable. The fix was to grow the box with the text, not to keep an
   * exception: 11pt type in a 22pt pill with a 52pt floor on its width.
   */
  assert.match(styles, /height:\s*22/, 'the pill must stay tall enough for Devanagari at 11pt');
  assert.match(styles, /fontSize:\s*11/, 'the pill text must stay at or above the 11pt floor');
  assert.match(
    styles,
    /minWidth:\s*52/,
    'without a minimum width the word is clipped to "Soom" on a narrow tile',
  );
});
