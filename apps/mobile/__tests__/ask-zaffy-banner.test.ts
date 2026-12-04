/**
 * Pins the Ask Zaffy banner: copy, placement, assets, motion contract.
 *
 * Three classes of bug this file exists to catch, all of which are invisible in
 * a screenshot:
 *
 *  1. **Copy drift.** The headline and description are the founder's, word for
 *     word, in Hinglish. A well-meaning "improvement" to English, or a typo fix
 *     that changes a word, is a product decision — not a refactor.
 *  2. **Wrong depth.** The banner's entire premise is that it arrives *after*
 *     the user has already looked at products. Moving it into the list header
 *     (above the fold) or the footer would silently defeat the design, and the
 *     code would still compile.
 *  3. **Motion bloat.** The 60fps contract is "transform and opacity only, on
 *     the native driver, with a reduce-motion resting frame". Animating height,
 *     colour or shadow drops frames on a 60Hz phone; `useNativeDriver: false`
 *     moves the whole loop onto the JS thread.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ASK_ZAFFY_AFTER_ROWS,
  ASK_ZAFFY_ROW_KEY,
  GRID_COLUMNS,
  buildHomeRows,
  filterCatalogue,
  type HomeRow,
} from '../src/screens/customer/home/homeRows.ts';
import type { CatalogueProduct } from '../../../packages/shared/src/types.ts';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const BANNER = read('components/AskZaffyBanner.tsx');
const HOME = read('screens/customer/CustomerHomeScreen.tsx');

/**
 * A catalogue of `n` distinct products.
 *
 * Production's primary store serves six, which is the size that exposed the
 * original bug, so the boundary cases below are 0/1/2/5/6/7/8/9.
 */
function catalogue(n: number): CatalogueProduct[] {
  return Array.from({ length: n }, (_, i) => ({
    product_id: `p${i + 1}`,
    store_id: 's1',
    store_name: 'Makrana Super Kirana',
    name: `Product ${i + 1}`,
    category_name: 'Zaff Mart',
    mrp_paise: 10_000,
    selling_price_paise: 9_000,
    available_to_sell: 5,
    unit_label: '1 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  }));
}

const bannerRows = (rows: HomeRow[]) => rows.filter((r) => r.kind === 'banner');
const pairRows = (rows: HomeRow[]) => rows.filter((r) => r.kind === 'pair');
/** How many concrete products sit above the CTA. */
function productsAboveBanner(rows: HomeRow[]): number {
  let count = 0;
  for (const row of rows) {
    if (row.kind === 'banner') return count;
    count += row.items.length;
  }
  return -1; // no banner
}

/** Strips comments so documentation about a rule cannot satisfy it. */
function code(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

test('banner copy is the founder\'s, word for word', () => {
  const banner = code(BANNER);
  assert.match(banner, /ASK_ZAFFY_HEADLINE = 'Dhoondhna chhodo\. Zaffy se poochho!'/);
  assert.match(
    banner,
    /ASK_ZAFFY_DESCRIPTION =\s*\n?\s*'Jo chahiye, Jab chahiye — products, best prices aur nearby shops\. Sab ek hi jagah\.'/,
  );
  assert.match(banner, /ASK_ZAFFY_CTA = 'Ask Zaffy →'/);
});

test('all three founder assets are wired in', () => {
  const banner = code(BANNER);
  for (const asset of ['zaffy-listening.png', 'ask-zaffy-mark.png', 'ask-zaffy-button.png']) {
    assert.ok(banner.includes(asset), `${asset} is not required by the banner`);
  }
  // The mascot is drawn through Animated.Image so it can be moved on the UI thread.
  assert.match(banner, /<Animated\.Image[\s\S]{0,200}source=\{MASCOT\}/);
});

test('the grid keeps two columns and every row pairs products', () => {
  // numColumns={2} would squeeze a full-width row into half a column, which is
  // why the chunking is done here and a lone last card gets a spacer.
  assert.equal(GRID_COLUMNS, 2);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 30]) {
    const rows = pairRows(buildHomeRows(catalogue(n)));
    for (const row of rows) {
      assert.ok(row.items.length >= 1 && row.items.length <= 2, `row of ${row.items.length} at n=${n}`);
    }
    assert.equal(rows.flatMap((r) => r.items).length, n, `products lost at n=${n}`);
  }
});

test('the banner arrives after the products, exactly once, at the designed depth', () => {
  for (const n of [1, 2, 5, 6, 7, 8, 9, 12, 30]) {
    const rows = buildHomeRows(catalogue(n));
    const banners = bannerRows(rows);
    assert.equal(banners.length, 1, `expected exactly one banner at n=${n}`);
    assert.equal(banners[0].key, ASK_ZAFFY_ROW_KEY);

    // Never above the fold: the card's whole premise is that the user has
    // already looked at products.
    const above = productsAboveBanner(rows);
    assert.ok(above >= 1, `banner before any product at n=${n}`);
    assert.ok(above <= ASK_ZAFFY_AFTER_ROWS * 2, `banner too deep at n=${n}`);

    // It is not in the header or the footer: the last row is products, not CTA.
    assert.equal(rows[rows.length - 1].kind, n > ASK_ZAFFY_AFTER_ROWS * 2 ? 'pair' : 'banner');
  }
});

test('a short catalogue still gets the banner (the production regression)', () => {
  /*
   * The first version required more than `ASK_ZAFFY_AFTER_ROWS * 2` products,
   * so a 6-item catalogue — exactly what production serves, because the home
   * screen loads a single store — rendered no banner at all. The CTA was
   * invisible where it mattered.
   */
  const six = buildHomeRows(catalogue(6));
  assert.equal(bannerRows(six).length, 1, 'a six-item catalogue lost the banner again');
  assert.equal(productsAboveBanner(six), 6, 'every product should be above the CTA');
  // 6 products -> 3 rows, so the card is the last row: "at the end, not absent".
  assert.equal(six[six.length - 1].kind, 'banner');

  // An empty catalogue is the only case that skips it — nothing to have missed.
  assert.deepEqual(buildHomeRows([]), []);
});

test('category and search filtering is loose in both directions', () => {
  const items = catalogue(3);
  const [a, b, c] = items;
  a.category_name = 'Zaff Mart';
  b.category_name = 'Kirana & Atta';
  c.category_name = 'Snacks & Cold';

  assert.equal(filterCatalogue(items, 'All', '').length, 3);
  assert.equal(filterCatalogue(items, '', '').length, 3, 'empty category means all');

  assert.equal(filterCatalogue(items, 'zaff mart', '').length, 1);
  assert.equal(filterCatalogue(items, 'kirana', '').length, 1);

  /*
   * The looseness that must survive: a chip label is not a row label. The chip
   * says "Zaff Mart", the row says "Kirana & Atta" — matching runs in both
   * directions so the shorter string wins either way round. Tightening this to
   * equality silently empties category browsing.
   */
  const broad = [...catalogue(1), { ...catalogue(1)[0], product_id: 'x', category_name: 'Zaff Mart & Kirana' }];
  assert.equal(filterCatalogue(broad, 'zaff mart', '').length, 2,
    'a parent category chip must still match a longer row label');

  assert.equal(filterCatalogue(items, 'All', 'product 2').length, 1);
  assert.equal(filterCatalogue(items, 'All', 'makrana super').length, 3, 'store name is searchable');
  assert.equal(filterCatalogue(items, 'All', 'snacks').length, 1, 'category name is searchable');
  assert.equal(filterCatalogue(items, 'All', 'nothing-matches').length, 0);
});

test('motion stays on the native driver and animates only transform/opacity', () => {
  const banner = code(BANNER);
  // Every timing/spring call site in the file, split on the call keyword.
  const calls = banner.split(/Animated\.(?:timing|spring)\(/).slice(1);
  assert.ok(calls.length >= 8, `expected the banner's motion to stay put (found ${calls.length})`);
  for (const call of calls) {
    assert.match(call, /useNativeDriver: true/, `a motion left the native driver:\n${call.slice(0, 120)}`);
  }
  // Loops are what make it alive; a banner with no loop is a still image.
  assert.ok((banner.match(/Animated\.loop\(/g) ?? []).length >= 3, 'expected the banner loops');
  // Nothing that costs a layout pass may be interpolated.
  const animatedStyleBlocks = banner.match(/(cardIn|orbA|orbB|sheenStyle|haloStyle|mascotStyle|waveStyle)\s*=\s*\{[\s\S]*?\n {2}\};/g) ?? [];
  assert.ok(animatedStyleBlocks.length >= 6, 'animated style blocks moved — update this test');
  for (const block of animatedStyleBlocks) {
    assert.equal(/(height|width|marginTop|paddingTop|backgroundColor)\s*:/.test(block), false,
      `a layout/colour property is being animated:\n${block.slice(0, 160)}`);
  }
});

test('reduce-motion renders a complete, static card', () => {
  const banner = code(BANNER);
  const reduceBlock = banner.slice(banner.indexOf('if (reduced) {'), banner.indexOf('if (reduced) {') + 700);
  // Every animated value is parked at its resting frame…
  for (const v of ['enter', 'drift', 'sheen', 'breath', 'lean']) {
    assert.match(reduceBlock, new RegExp(`${v}\\.setValue\\(`), `${v} has no resting value`);
  }
  // …and no loop is started on that path.
  assert.equal(/\.start\(\)/.test(reduceBlock.split('return undefined')[0]), false);
});

test('the mascot asset is a transparent cut-out, not a photo with a backdrop', () => {
  // The pose arrived as a PNG with an alpha channel; the banner composites it
  // over a dark gradient, so a baked-in background would show as a pale box.
  const asset = readFileSync(join(ROOT, '..', 'assets', 'ask-zaffy', 'zaffy-listening.png'));
  assert.equal(asset.slice(1, 4).toString('ascii'), 'PNG', 'mascot must stay a PNG');
  // Colour type 6 / 4 (RGBA / grey+alpha) or a palette with tRNS: all carry alpha.
  const ihdr = asset.slice(8, 33);
  const colourType = ihdr[9 + 8];
  assert.ok([0, 4, 6].includes(colourType) || colourType === 3,
    `unexpected PNG colour type ${colourType}`);
  // Type 3 (palette) carries alpha only via a tRNS chunk — require it.
  if (colourType === 3) {
    assert.ok(asset.includes(Buffer.from('tRNS', 'ascii')), 'palette PNG has no transparency chunk');
  }
  assert.notEqual(colourType, 2, 'truecolour without alpha means the backdrop was baked in');
});

test('the screen renders the chunker output rather than re-implementing it', () => {
  const home = code(HOME);
  // The rule lives in homeRows.ts now; the screen may only consume it. If a
  // future edit re-inlines the chunking, the behavioural tests above go blind.
  assert.match(home, /buildHomeRows\(filteredProducts\)/);
  assert.match(home, /renderItem=\{renderHomeRow\}/);
  assert.match(home, /item\.kind === 'banner'/);
  assert.equal(/ListFooterComponent[^\n]{0,200}AskZaffyBanner/.test(home), false,
    'no ListFooterComponent carrying the banner');
});
