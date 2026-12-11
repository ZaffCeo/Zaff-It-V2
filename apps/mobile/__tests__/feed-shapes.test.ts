/**
 * The *shapes* of the home feed, pinned.
 *
 * `feed-plan.test.ts` covers the schedule (where adverts go, never adjacent,
 * capped density). This file covers the other half of the merchandising: which
 * product block is a 2-up grid, which is an offer block, which is a one-line
 * restock list, which is a collection card and which is a single featured pick.
 *
 * Three of those rules are the kind that ship silently:
 *
 *   - **A deals block over full-price stock.** Nothing throws; the heading just
 *     lies. So the plan refuses to place the block unless at least
 *     `DEALS_MIN_DISCOUNTED` products really have an MRP above their price.
 *   - **A duplicate product in two shapes.** A deal tile that repeats the banana
 *     the grid showed two rows up is the fastest way to make a merchandised feed
 *     look broken — the customer sees the same item at two prices.
 *   - **A collection that invents a theme.** "Breakfast" over atta, surf and a
 *     birthday candle is worse than no heading at all, so the shared category is
 *     only claimed when every tile genuinely shares it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFeedPlan,
  DEALS_MIN_DISCOUNTED,
  DEALS_SIZE,
  STYLE_RHYTHM,
  type FeedSlot,
  type ProductStyle,
} from '../src/features/home/feedPlan.ts';

/**
 * A catalogue row with the only fields the plan reads: identity, price and
 * category. `discounted` marks the rows a real shop would put on offer.
 */
const catalogue = (
  n: number,
  {
    discountedEvery = 0,
    category = 'Kirana',
  }: { discountedEvery?: number; category?: string } = {},
) =>
  Array.from({ length: n }, (_, i) => ({
    product_id: `p${i}`,
    name: `Product ${i}`,
    category_name: category,
    mrp_paise: discountedEvery > 0 && i % discountedEvery === 0 ? 5_000 : 4_000,
    selling_price_paise: 4_000,
  })) as never[];

const inventory = (over: Record<string, unknown> = {}) => ({
  banners: 0,
  sponsored: 0,
  editorial: 0,
  includeAskZaffy: false,
  ...over,
});

const sections = (plan: readonly FeedSlot[]) =>
  plan.filter((slot): slot is Extract<FeedSlot, { kind: 'products' }> => slot.kind === 'products');

const styles = (plan: readonly FeedSlot[]): ProductStyle[] => sections(plan).map((s) => s.style);

test('a catalogue with real cuts gets the full rhythm of shapes', () => {
  const plan = buildFeedPlan(catalogue(40, { discountedEvery: 2 }), inventory());
  const sequence = styles(plan);
  /*
   * The rhythm is a calendar, not a shuffle: two grid rows to browse, the offers,
   * a grid row, the restock list, a collection, a featured pick. Pinned as a
   * prefix so a change to the rhythm has to be a decision, not a side effect.
   */
  assert.deepEqual(sequence.slice(0, STYLE_RHYTHM.length), [...STYLE_RHYTHM]);
  assert.ok(sequence.includes('deals'), 'a discounted catalogue must get an offers block');
  assert.ok(sequence.includes('compact'));
  assert.ok(sequence.includes('collection'));
  assert.ok(sequence.includes('featured'));
});

test('a deals block only ever contains genuinely discounted products', () => {
  const plan = buildFeedPlan(catalogue(40, { discountedEvery: 3 }), inventory());
  const deals = sections(plan).filter((s) => s.style === 'deals');
  assert.ok(deals.length > 0, 'expected at least one deals block');
  for (const block of deals) {
    assert.ok(
      block.items.length >= DEALS_MIN_DISCOUNTED && block.items.length <= DEALS_SIZE,
      `a deals block carried ${block.items.length} tiles`,
    );
    for (const item of block.items) {
      const row = item as unknown as { mrp_paise: number; selling_price_paise: number };
      assert.ok(
        row.mrp_paise > row.selling_price_paise,
        `${row.mrp_paise} > ${row.selling_price_paise} expected: full-price stock in a deals block`,
      );
    }
  }
});

test('a catalogue with no offers gets no deals block — it falls back to a grid', () => {
  /*
   * The honesty rule. An empty "Today's deals" heading, or one over stock that is
   * not on offer, is a claim the shelf cannot back up. The section is simply a
   * grid row instead, and the rhythm continues around it.
   */
  const plan = buildFeedPlan(catalogue(40), inventory());
  assert.equal(
    styles(plan).filter((style) => style === 'deals').length,
    0,
    'a full-price catalogue produced a deals block',
  );
  assert.ok(styles(plan).includes('compact'), 'the rest of the rhythm still runs');
});

test('a small shelf stays a plain grid — shapes wait until there is stock for them', () => {
  /*
   * A deals block needs four products, a collection four, a restock list three.
   * On a three-item shop every one of them would be short or empty, which is how
   * a feed ends up with a card whose heading has nothing under it.
   */
  for (const n of [1, 2, 3]) {
    const plan = buildFeedPlan(catalogue(n, { discountedEvery: 1 }), inventory());
    for (const style of styles(plan)) {
      assert.equal(style, 'grid', `n=${n} produced a ${style} block`);
    }
  }
});

test('no product is ever shown in two shapes', () => {
  /*
   * The single cursor is the whole guarantee, and this is where a regression
   * would be visible to the customer: the same item at two prices in one scroll.
   */
  for (const n of [7, 20, 40, 120]) {
    const plan = buildFeedPlan(
      catalogue(n, { discountedEvery: 2, category: 'Dairy' }),
      inventory(),
    );
    const ids = plan
      .flatMap((slot) => (slot.kind === 'products' ? slot.items : []))
      .map((item) => (item as unknown as { product_id: string }).product_id);
    assert.equal(ids.length, n, `n=${n}: ${ids.length} cards for ${n} products`);
    assert.equal(new Set(ids).size, n, `n=${n}: a product was shown twice`);
  }
});

test('a collection only claims a shared category when every tile shares one', () => {
  const shared = buildFeedPlan(
    catalogue(40, { discountedEvery: 2, category: 'Dairy & Breakfast' }),
    inventory(),
  );
  const collection = sections(shared).find((s) => s.style === 'collection');
  assert.ok(collection, 'expected a collection block');
  assert.equal(collection.sharedCategory, 'Dairy & Breakfast');

  /* Mixed categories → no claim, and the block titles itself neutrally. */
  const mixed = Array.from({ length: 40 }, (_, i) => ({
    product_id: `m${i}`,
    name: `Mixed ${i}`,
    category_name: i % 2 === 0 ? 'Kirana' : 'Snacks',
    mrp_paise: i % 2 === 0 ? 5_000 : 4_000,
    selling_price_paise: 4_000,
  })) as never[];
  const mixedCollection = sections(buildFeedPlan(mixed, inventory())).find(
    (s) => s.style === 'collection',
  );
  assert.ok(mixedCollection);
  assert.equal(mixedCollection.sharedCategory, undefined);
});

test('adjacent sections never share a non-grid style', () => {
  /*
   * Two restock lists in a row read as one list with a heading in the middle;
   * two collection cards read as a category page that lost its furniture. The
   * rhythm already separates them, and this keeps it that way if anyone edits it.
   */
  const plan = buildFeedPlan(catalogue(200, { discountedEvery: 2 }), inventory());
  const sequence = styles(plan).filter((style) => style !== 'grid');
  for (let i = 1; i < sequence.length; i += 1) {
    assert.notEqual(sequence[i], sequence[i - 1], `two ${sequence[i]} blocks in a row`);
  }
});

test('the rhythm keeps running on a long feed instead of stopping after the first loop', () => {
  /*
   * The bug this pins: a rhythm that runs once and then falls back to plain grid
   * forever. The customer's fourth screenful would look like the shop gave up on
   * merchandising exactly where it has the most stock to sell.
   */
  const plan = buildFeedPlan(catalogue(160, { discountedEvery: 2 }), inventory());
  const sequence = styles(plan);
  const featured = sequence.filter((style) => style === 'featured').length;
  assert.ok(featured >= 3, `only ${featured} featured picks in 160 products`);
});
