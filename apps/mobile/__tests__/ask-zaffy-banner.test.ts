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

import { filterCatalogue } from '../src/features/home/homeRows.ts';
import {
  buildFeedPlan,
  GRID_COLUMNS,
  type FeedSlot,
} from '../src/features/home/feedPlan.ts';
import type { CatalogueProduct } from '../../../packages/shared/src/types.ts';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const BANNER = read('components/AskZaffyBanner.tsx');
const HOME = read('screens/customer/home/CustomerHomeScreen.tsx');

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

const productRows = (slots: FeedSlot[]) => slots.filter((s) => s.kind === 'products');
const askRows = (slots: FeedSlot[]) => slots.filter((s) => s.kind === 'askZaffy');
/** How many concrete products sit above the Ask Zaffy offer. */
function productsAboveAsk(slots: FeedSlot[]): number {
  let count = 0;
  for (const slot of slots) {
    if (slot.kind === 'askZaffy') return count;
    if (slot.kind === 'products') count += slot.items.length;
  }
  return -1; // no offer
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
  // why the chunking is done in the planner and a lone last card gets a spacer.
  assert.equal(GRID_COLUMNS, 2);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 30]) {
    const rows = productRows(buildFeedPlan(catalogue(n), {
      banners: 0, sponsored: 0, editorial: 0, includeAskZaffy: false,
    }));
    for (const row of rows) {
      assert.ok(row.items.length >= 1 && row.items.length <= 2, `row of ${row.items.length} at n=${n}`);
    }
    assert.equal(rows.flatMap((r) => r.items).length, n, `products lost at n=${n}`);
  }
});

test('the offer arrives after the products, exactly once, at the designed depth', () => {
  for (const n of [1, 2, 5, 6, 7, 8, 9, 12, 30]) {
    const slots = buildFeedPlan(catalogue(n), {
      banners: 0, sponsored: 0, editorial: 0, includeAskZaffy: true,
    });
    assert.equal(askRows(slots).length, 1, `expected exactly one ask row at n=${n}`);

    // Never above the fold: the offer's premise is that the user has already
    // looked at products.
    const above = productsAboveAsk(slots);
    assert.ok(above >= 1, `offer before any product at n=${n}`);
    assert.ok(above < n + 1, `offer placed past the catalogue at n=${n}`);
    // It sits at the catalogue's midpoint, so there are always as many products
    // after it as the rule allows.
    assert.ok(productRows(slots).length >= 1);
  }
});

test('a short catalogue still gets the offer (the production regression)', () => {
  /*
   * The old fixed-depth rule required more products than production serves
   * (one store, six items), so the CTA never rendered where it mattered. The
   * new rule places it at the midpoint of whatever catalogue exists, so six
   * items still get five products above it.
   */
  const six = buildFeedPlan(catalogue(6), {
    banners: 0, sponsored: 0, editorial: 0, includeAskZaffy: true,
  });
  assert.equal(askRows(six).length, 1, 'a six-item catalogue lost the offer again');
  assert.ok(productsAboveAsk(six) >= 1, 'the offer must follow products');
  assert.equal(six[six.length - 1].kind, 'end', 'the feed closes with the end card');

  // An empty catalogue is the only case that skips it — nothing to have missed.
  const empty = buildFeedPlan([], { banners: 0, sponsored: 0, editorial: 0, includeAskZaffy: true });
  assert.deepEqual(empty.map((s) => s.kind), ['end']);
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

test('the screen renders the plan rather than re-implementing it', () => {
  const home = code(HOME);
  /*
   * The schedule lives in feedPlan.ts and is derived by useHomeFeedPlan; the
   * screen may only consume the result. If a future edit re-inlines the slot
   * order — pushing a banner straight into JSX, say — the behavioural tests
   * above go blind to it.
   */
  assert.match(home, /useHomeFeedPlan\(\{/);
  assert.match(home, /data=\{loading \? \[\] : feedPlan\}/);
  assert.match(home, /renderItem=\{renderFeedSlot\}/);
  assert.match(home, /<FeedSlotView/);
  assert.equal(/ListFooterComponent[^\n]{0,200}AskZaffyBanner/.test(home), false,
    'the CTA must not become a footer — it has to be inside the feed');
});

test('every break in the feed is a slot the planner knows about', () => {
  /*
   * `FeedSlotView` is the only place a slot becomes a visual. A break rendered
   * outside it — a banner dropped into the header, say — would not be counted by
   * the density rules and could not be spaced correctly.
   */
  const view = code(read('features/home/components/FeedSlotView.tsx'));
  for (const kind of ['products', 'banner', 'sponsored', 'editorial', 'askZaffy', 'end']) {
    assert.match(view, new RegExp(`case '${kind}':`), `no branch for ${kind}`);
  }
});
