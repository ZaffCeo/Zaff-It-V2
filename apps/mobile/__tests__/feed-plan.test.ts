/**
 * The home feed's rhythm.
 *
 * ## Why the schedule gets a test file of its own
 *
 * The interleaving rules are the whole design: products first, adverts spread
 * evenly, never two of a kind adjacent, commercial density capped. In JSX those
 * rules are invisible — you see one `.map()` and have to reason about indices to
 * know whether the ninth scroll is an ad or a product.
 *
 * Worse, the two failure modes are *invisible in a screenshot*:
 *
 *   - front-loading (all adverts at the top) looks fine on the first screen and
 *     is the reason nobody sees the bottom of the feed;
 *   - reshuffling on re-render looks like a glitch to the customer and like
 *     nothing at all in a code review.
 *
 * Both are cheap to assert and expensive to notice. So the planner is a pure
 * module and this file is the spec.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFeedPlan,
  commercialSlotCount,
  GRID_COLUMNS,
  FIRST_BREAK_AFTER_ROWS,
  COMMERCIAL_EVERY,
} from '../src/features/home/feedPlan.ts';

const products = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }) as never);

const inventory = (over: Partial<Parameters<typeof buildFeedPlan>[1]> = {}) => ({
  banners: 3,
  sponsored: 2,
  editorial: 2,
  includeAskZaffy: true,
  ...over,
});

test('the feed never opens with an advert', () => {
  /*
   * Position 0 must be products for every catalogue size. A customer who opens
   * the app wants goods; leading with a billboard is the single most common
   * mistake in an ad-supported feed and it costs the first impression.
   */
  for (const n of [1, 2, 6, 20, 60, 200]) {
    const plan = buildFeedPlan(products(n), inventory());
    assert.equal(plan[0].kind, 'products', `n=${n} opened with ${plan[0].kind}`);
  }
});

test('no advert appears before the first-break depth', () => {
  const plan = buildFeedPlan(products(60), inventory());
  const firstCommercial = plan.findIndex((s) => s.kind === 'banner' || s.kind === 'sponsored');
  const productRowsBefore = plan
    .slice(0, firstCommercial)
    .filter((s) => s.kind === 'products').length;
  assert.ok(
    productRowsBefore >= FIRST_BREAK_AFTER_ROWS,
    `first commercial slot landed after only ${productRowsBefore} product rows`,
  );
});

test('two non-product slots are never adjacent', () => {
  /*
   * This is what makes a feed feel sparse rather than sold. Editorial (category
   * tiles, brand story) counts too — three consecutive non-product blocks read
   * as "the shop has nothing to sell me".
   */
  for (const n of [6, 20, 60, 200]) {
    const plan = buildFeedPlan(products(n), inventory({ banners: 6, sponsored: 5, editorial: 5 }));
    for (let i = 1; i < plan.length; i++) {
      const a = plan[i - 1].kind;
      const b = plan[i].kind;
      // `end` is a closer, not a break: a banner followed by the end card is
      // the feed finishing, not two adverts stacked.
      const commercial = (k: string) => k !== 'products' && k !== 'end';
      const bothNonProduct = commercial(a) && commercial(b);
      assert.ok(!bothNonProduct, `n=${n}: ${a} immediately followed by ${b} at index ${i}`);
    }
  }
});

test('commercial density stays under the cap', () => {
  /*
   * The anti-Blinkit rule. With a full inventory of 10 commercials and 200
   * products, the feed must still spend most of its length on products. If this
   * number ever climbs, the home screen has quietly become an ad unit.
   */
  const n = 200;
  const plan = buildFeedPlan(products(n), inventory({ banners: 6, sponsored: 5, editorial: 5 }));
  const sections = plan.filter((s) => s.kind === 'products').length;
  const commercial = commercialSlotCount(plan);

  /* Every product still has to appear, however many shapes the sections take. */
  const shown = plan.flatMap((s) => (s.kind === 'products' ? s.items : [])).length;
  assert.equal(shown, n, `the feed showed ${shown} of ${n} products`);
  assert.ok(
    commercial / sections <= 1 / COMMERCIAL_EVERY + 0.01,
    `${commercial} commercial slots across ${sections} product sections exceeds 1 per ${COMMERCIAL_EVERY}`,
  );
});

test('the plan is deterministic — the feed does not reshuffle on re-render', () => {
  /*
   * A sponsored card that appears, disappears and reappears while the customer
   * scrolls reads as a bug and destroys trust in the list. Same input → same
   * output, always.
   */
  const a = buildFeedPlan(products(40), inventory());
  const b = buildFeedPlan(products(40), inventory());
  assert.deepEqual(
    a.map((s) => s.key),
    b.map((s) => s.key),
  );
});

test('every slot has a unique key', () => {
  const plan = buildFeedPlan(products(80), inventory({ banners: 8, sponsored: 6, editorial: 6 }));
  const keys = plan.map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length, `duplicate keys: ${keys.join(', ')}`);
});

test('Ask Zaffy appears exactly once, around the middle of the catalogue', () => {
  /*
   * The old rule placed it after 4 rows, which on a 6-item store means "after
   * the entire catalogue" — the CTA was invisible in the only environment that
   * matters. Halfway is the moment the customer has scrolled a while and found
   * nothing, which is the only moment an offer of help makes sense.
   */
  const plan = buildFeedPlan(products(20), inventory());
  const asks = plan.filter((s) => s.kind === 'askZaffy');
  assert.equal(asks.length, 1, `expected exactly one Ask Zaffy slot, found ${asks.length}`);

  const askIndex = plan.findIndex((s) => s.kind === 'askZaffy');
  const productRowsBefore = plan.slice(0, askIndex).filter((s) => s.kind === 'products').length;
  const totalRows = Math.ceil(20 / GRID_COLUMNS);
  assert.ok(
    productRowsBefore >= Math.floor(totalRows / 2) - 1 && productRowsBefore <= totalRows,
    `Ask Zaffy sat after ${productRowsBefore} of ${totalRows} product rows`,
  );
});

test('the feed ends with an honest end card, not a spinner', () => {
  for (const n of [1, 6, 60]) {
    const plan = buildFeedPlan(products(n), inventory());
    assert.equal(plan[plan.length - 1].kind, 'end', `n=${n} did not end with an end card`);
  }
});

test('an empty catalogue produces only the end card', () => {
  /*
   * No products means no offer of help and no banner: there is nothing the
   * customer failed to find, and the screen has its own empty state above.
   */
  const plan = buildFeedPlan([], inventory());
  assert.equal(plan.length, 1);
  assert.equal(plan[0].kind, 'end');
});

test('surplus inventory is dropped rather than dumped at the end', () => {
  /*
   * An ad server that asks for 40 placements on a 6-item catalogue must not get
   * them. The honest outcome is that the feed earned its two. Force-fitting the
   * leftovers would be the front-loading bug in reverse: a stack of banners
   * below the last product, which nobody scrolls to.
   */
  const plan = buildFeedPlan(products(6), inventory({ banners: 40, sponsored: 30, editorial: 20 }));
  const commercial = commercialSlotCount(plan);
  assert.ok(commercial < 10, `absorbed ${commercial} commercial slots into a 3-row feed`);
  // and the last thing is still the end card, not a leftover banner
  assert.equal(plan[plan.length - 1].kind, 'end');
});

test('every product appears exactly once', () => {
  /*
   * The single cursor is the guarantee: grid rows, deal tiles, restock rows, the
   * collection card and the featured pick all splice from the same queue, so a
   * tile cannot repeat a card the grid already showed. On a merchandised feed
   * that duplicate is the fastest way to look broken — the customer sees the same
   * banana at two prices and stops trusting both.
   *
   * Order is *near*-preserved on purpose: a deals block may pull a discounted
   * item from a few rows ahead, which is how a real shop merchandises. What must
   * never happen is a product appearing twice or vanishing.
   */
  for (const n of [1, 2, 3, 7, 20, 37, 120]) {
    const plan = buildFeedPlan(products(n), inventory());
    const seen = plan
      .flatMap((s) => (s.kind === 'products' ? s.items : []))
      .map((p) => p.id as string);
    assert.equal(seen.length, n, `n=${n}: ${seen.length} products shown`);
    assert.equal(new Set(seen).size, n, `n=${n}: a product appeared twice`);
  }
});

test('an unfinished feed does not claim to have ended', () => {
  /*
   * The end card is a promise: "that is everything in your area". While the
   * backend still has another page, rendering it would be that promise broken
   * by the next scroll. The plan therefore leaves the last slot as products and
   * the screen shows its progress footer instead.
   */
  const more = buildFeedPlan(products(12), {
    banners: 1,
    sponsored: 0,
    editorial: 0,
    includeAskZaffy: true,
    hasMore: true,
  });
  assert.equal(more.at(-1)?.kind, 'products', 'an endless feed must not end');
  assert.equal(
    more.some((s) => s.kind === 'end'),
    false,
  );

  const last = buildFeedPlan(products(12), {
    banners: 1,
    sponsored: 0,
    editorial: 0,
    includeAskZaffy: true,
    hasMore: false,
  });
  assert.equal(last.at(-1)?.kind, 'end', 'the final page closes the feed');
});

test('a paid placement outranks our own editorial slot for the same break', () => {
  /*
   * The regression this pins. Editorial used to rank above sponsored on taste:
   * a customer would rather see categories than an advert. Wrong as scheduling —
   * on a store whose feed only has room for one break, editorial took it and the
   * sponsored slot a merchant had already paid for never ran. Silent, and
   * invisible in a screenshot: every individual slot rendered correctly.
   *
   * The rule is ownership. Banner and sponsored are money already taken;
   * editorial is ours, so editorial yields. Asserted head-to-head — no banner and
   * no Ask Zaffy in the inventory — so the only thing deciding the first break is
   * the rank between these two, and nothing else can make the test pass.
   */
  for (const n of [8, 12, 20]) {
    const plan = buildFeedPlan(
      products(n),
      inventory({ banners: 0, sponsored: 1, editorial: 1, includeAskZaffy: false }),
    );
    const kinds = plan.map((s) => s.kind);
    const sponsoredAt = kinds.indexOf('sponsored');
    assert.ok(sponsoredAt >= 0, `paid slot dropped at n=${n}: ${kinds.join(',')}`);
    const editorialAt = kinds.indexOf('editorial');
    assert.ok(
      editorialAt === -1 || sponsoredAt < editorialAt,
      `editorial took the earlier break at n=${n}: ${kinds.join(',')}`,
    );
  }
});

test('a feed too short for a second break stops rather than stuffing one in', () => {
  /*
   * Three product *rows* hold one break, and a row is now two products (the
   * two-up grid since round 127). Anything beyond that is dropped, not squeezed
   * in — the density cap outranks the merchant's remaining inventory. A checkout
   * that cannot be reached without passing three adverts is the Blinkit failure
   * mode this whole feature exists to avoid.
   */
  const nine = buildFeedPlan(products(9), inventory({ banners: 1, sponsored: 1, editorial: 0 }));
  assert.equal(commercialSlotCount(nine), 1, nine.map((s) => s.kind).join(','));

  /*
   * And the consequence, asserted rather than left implicit: at two per row, a
   * six-product feed is three rows deep — exactly one break's worth, and not two.
   * Before the grid went two-up this same feed was two rows and got no advert at
   * all; wider tiles mean fewer rows, so one break now fits where none did. What
   * has *not* changed is the cap: a short feed never gets a second one.
   */
  const six = buildFeedPlan(products(6), inventory({ banners: 1, sponsored: 1, editorial: 0 }));
  assert.equal(commercialSlotCount(six), 1, six.map((s) => s.kind).join(','));

  /* Four products is two rows: still below the break's depth, still no advert. */
  const four = buildFeedPlan(products(4), inventory({ banners: 1, sponsored: 1, editorial: 0 }));
  assert.equal(commercialSlotCount(four), 0, four.map((s) => s.kind).join(','));
});

test('the offer of help survives an inventory that wins every break', () => {
  /*
   * The regression: the in-loop Ask Zaffy check ran after the break check and only on
   * iterations that did not `continue`, so a feed where a paid slot won every
   * opportunity could end with `askPlaced === false` — no card at all, on the one
   * screen the card exists for. Found by scrolling the exported build to the end of a
   * 19-product feed and not finding it; the demo inventory is exactly this shape.
   *
   * `includeAskZaffy: true` has to mean the card is in the plan, whatever the ads do.
   */
  for (const n of [1, 2, 6, 19, 40]) {
    for (const inv of [
      inventory({ banners: 9, sponsored: 9, editorial: 9 }),
      inventory({ banners: 3, sponsored: 2, editorial: 1 }),
      inventory({ banners: 0, sponsored: 0, editorial: 0 }),
    ]) {
      const plan = buildFeedPlan(products(n), inv);
      const asks = plan.filter((s) => s.kind === 'askZaffy');
      assert.equal(
        asks.length,
        1,
        `n=${n} banners=${inv.banners} sponsored=${inv.sponsored}: expected one Ask Zaffy slot, found ${asks.length}`,
      );
    }
  }
});

test('the offer of help is never placed when the inventory says no', () => {
  // The guarantee above must not resurrect the card for a feed that opted out.
  const plan = buildFeedPlan(
    products(20),
    inventory({ includeAskZaffy: false, banners: 0, sponsored: 0, editorial: 0 }),
  );
  assert.equal(plan.filter((s) => s.kind === 'askZaffy').length, 0);
});

test('the Ask Zaffy slot is never the last slot', () => {
  /*
   * A card that asks "was this helpful?" after the end card would be read after the
   * feed has already said it is over. The catch-up placement goes *before* the end.
   */
  const plan = buildFeedPlan(products(19), inventory({ includeAskZaffy: true }));
  const askIndex = plan.findIndex((s) => s.kind === 'askZaffy');
  const endIndex = plan.findIndex((s) => s.kind === 'end');
  assert.ok(askIndex >= 0, 'no Ask Zaffy slot');
  assert.ok(endIndex === -1 || askIndex < endIndex, `ask at ${askIndex}, end at ${endIndex}`);
});
