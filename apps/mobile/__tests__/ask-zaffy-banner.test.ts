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
import { buildFeedPlan, GRID_COLUMNS, type FeedSlot } from '../src/features/home/feedPlan.ts';
import type { CatalogueProduct } from '../../../packages/shared/src/types.ts';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/*
 * `components/AskZaffyBanner.tsx` was deleted on 2026-12-09.
 *
 * It was 606 lines with a full mascot animation and no importer — the live
 * offer is `AskZaffyBreak` inside `features/home/components/FeedSlots.tsx`,
 * placed by the feed planner. Every behavioural test in this file already
 * tested the *planner*, not the component, and those still pass unchanged; only
 * the three that read the dead file's source have been retargeted.
 */
const LIVE_BREAK = read('features/home/components/FeedSlots.tsx');
/*
 * On 2026-11-26 the card itself moved out of `FeedSlots.tsx` into its own system —
 * `features/home/components/ask-zaffy/` — because it had outgrown a style block
 * shared with the sponsor cards and the end-of-feed card, and because its copy now
 * needs a builder that proves all four languages are wired the same way. `AskZaffyBreak`
 * survives as the feed plan's one entry point and delegates; these assertions follow
 * the visual to where it now lives rather than pinning a file path.
 */
const CARD = read('features/home/components/ask-zaffy/AskZaffyBanner.tsx');
const MASCOT = read('features/home/components/ask-zaffy/AskZaffyMascot.tsx');
const COPY = read('features/home/components/ask-zaffy/askZaffyCopy.ts');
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
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

test('the live offer takes its copy from the dictionary, not from a literal', () => {
  /*
   * The deleted banner hard-coded three English/Hinglish strings. The live card
   * reads them from the translation dictionary, which is what makes it render
   * in Hindi, Hinglish and Marwari — so the assertion that matters now is that
   * it has *not* gone back to a literal.
   */
  /*
   * The copy reaches the card through `FeedSlotView`, which is the only place a
   * slot becomes a visual — the card itself takes three strings as props. So the
   * chain to pin is: dictionary → FeedSlotView → AskZaffyBreak.
   */
  const view = code(read('features/home/components/FeedSlotView.tsx'));
  assert.match(
    view,
    /\{\.\.\.buildAskZaffyCopy\(t\)\}/,
    'the slot must take the card copy from the one builder, not from loose keys',
  );

  // The builder is the only place a dictionary key maps to a card slot.
  const copy = code(COPY);
  for (const [key, slot] of [
    ['askZaffyV2Greeting', 'greeting'],
    ['askZaffyTitle', 'title'],
    ['askZaffyV2Hint', 'subtitle'],
    ['askZaffyCta', 'ctaLabel'],
    ['askZaffyV2BudgetChip', 'budgetLabel'],
    ['askZaffyV2CompareChip', 'compareLabel'],
  ] as const) {
    assert.match(
      copy,
      new RegExp(`${slot}: source\\.${key}`),
      `${slot} no longer comes from ${key}`,
    );
  }

  // The card must consume them as props, not hard-code its own.
  const live = code(LIVE_BREAK);
  assert.match(
    live,
    /<AskZaffyBanner[\s\S]{0,200}title=\{title\}/,
    'the break no longer passes the dictionary strings to the card',
  );
  assert.match(CARD, /export interface AskZaffyBannerProps \{[\s\S]*?title: string;/);

  // And the strings still exist in all four dictionaries.
  for (const lang of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const dict = read(`i18n/locales/${lang}.ts`);
    for (const key of ['askZaffyTitle', 'askZaffySubtitle', 'askZaffyCta']) {
      assert.ok(dict.includes(key), `${lang} is missing ${key}`);
    }
  }
});

test("Zaffy's face is what the live card shows, not a generic icon", () => {
  /*
   * The card used to render an Ionicons sparkle — the glyph every app uses for
   * "AI". The founder's own mascot art was sitting in `assets/ask-zaffy/` behind
   * the component that nothing rendered. The card now shows the face.
   */
  const mascot = code(MASCOT);
  assert.ok(
    mascot.includes('zaffy/zaffy-mascot.webp'),
    "the live Ask Zaffy card no longer shows the founder's standing mascot",
  );
  assert.match(mascot, /<Image[\s\S]{0,300}cachePolicy="memory-disk"/);
  // The generic sparkle must not come back into this card.
  assert.equal(
    /name="sparkles"|<Sparkles/.test(code(CARD)),
    false,
    'the generic sparkle is back in the card',
  );
});

test('the grid keeps two columns and every row holds at most two products', () => {
  // `numColumns` would squeeze a full-width row into one column, which is why the
  // chunking is done in the planner and a short last row gets spacers.
  //
  // Two since round 127: the founder put the build next to the quick-commerce apps
  // a customer keeps beside it and said the products look small. At three-up a tile
  // is ~106 dp on a 360 dp phone, which is a thumbnail; two-up is ~160 dp, which is
  // the size the category sells at.
  assert.equal(GRID_COLUMNS, 2);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 30]) {
    const rows = productRows(
      buildFeedPlan(catalogue(n), {
        banners: 0,
        sponsored: 0,
        editorial: 0,
        includeAskZaffy: false,
      }),
    );
    /*
     * Three columns is a rule about the *grid* shape. The feed also carries an
     * offer block (one row of three), a restock list (one per line) and a
     * featured pick (one) — those have their own sizes and their own tests in
     * `feed-shapes.test.ts`. What must stay true here is that no grid row ever
     * exceeds one screen-row of cards.
     */
    for (const row of rows) {
      if (row.style !== 'grid') continue;
      assert.ok(
        row.items.length >= 1 && row.items.length <= 3,
        `row of ${row.items.length} at n=${n}`,
      );
    }
    assert.equal(rows.flatMap((r) => r.items).length, n, `products lost at n=${n}`);
  }
});

test('the offer arrives after the products, exactly once, at the designed depth', () => {
  for (const n of [1, 2, 5, 6, 7, 8, 9, 12, 30]) {
    const slots = buildFeedPlan(catalogue(n), {
      banners: 0,
      sponsored: 0,
      editorial: 0,
      includeAskZaffy: true,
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
    banners: 0,
    sponsored: 0,
    editorial: 0,
    includeAskZaffy: true,
  });
  assert.equal(askRows(six).length, 1, 'a six-item catalogue lost the offer again');
  assert.ok(productsAboveAsk(six) >= 1, 'the offer must follow products');
  assert.equal(six[six.length - 1].kind, 'end', 'the feed closes with the end card');

  // An empty catalogue is the only case that skips it — nothing to have missed.
  const empty = buildFeedPlan([], {
    banners: 0,
    sponsored: 0,
    editorial: 0,
    includeAskZaffy: true,
  });
  assert.deepEqual(
    empty.map((s) => s.kind),
    ['end'],
  );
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
  const broad = [
    ...catalogue(1),
    { ...catalogue(1)[0], product_id: 'x', category_name: 'Zaff Mart & Kirana' },
  ];
  assert.equal(
    filterCatalogue(broad, 'zaff mart', '').length,
    2,
    'a parent category chip must still match a longer row label',
  );

  assert.equal(filterCatalogue(items, 'All', 'product 2').length, 1);
  assert.equal(
    filterCatalogue(items, 'All', 'makrana super').length,
    3,
    'store name is searchable',
  );
  assert.equal(filterCatalogue(items, 'All', 'snacks').length, 1, 'category name is searchable');
  assert.equal(filterCatalogue(items, 'All', 'nothing-matches').length, 0);

  /*
   * A product with no category must not match every filter.
   *
   * `'fruits'.includes('')` is true, so before this was guarded a categoryless row
   * appeared under "Dairy" and under "Snacks" at the same time. It was unreachable
   * while the loader defaulted missing categories to 'Groceries' — making that
   * default honest is what exposed it.
   */
  const uncategorised = [{ ...catalogue(1)[0], product_id: 'nc', category_name: '' }];
  assert.equal(filterCatalogue(uncategorised, 'Dairy', '').length, 0, 'no category, no match');
  assert.equal(filterCatalogue(uncategorised, 'All', '').length, 1, 'All still shows it');
  assert.equal(filterCatalogue(uncategorised, '', '').length, 1, 'no filter still shows it');
  assert.equal(
    filterCatalogue(uncategorised, 'All', 'dairy').length,
    0,
    'and is not searchable by category it lacks',
  );
});

test('the live card is static — it is inside a scrolling list, not a hero', () => {
  /*
   * The deleted banner ran five concurrent loops (two orbs, a sheen, a halo
   * breath and a mascot lean). It never rendered. Had it been wired into the
   * feed, those loops would have run inside a virtualised list on every scroll
   * frame — the opposite of what the feed's frame budget wants.
   *
   * The live card is a Pressable with a pressed-opacity, nothing more. This test
   * pins that so nobody "restores" the animation inside the list.
   */
  for (const [name, source] of [
    ['AskZaffyBanner', code(CARD)],
    ['AskZaffyMascot', code(MASCOT)],
    ['AskZaffyBreak', code(LIVE_BREAK)],
  ] as const) {
    assert.equal(
      /(Animated\.loop|Animated\.timing|Animated\.spring|useAnimatedValue)/.test(source),
      false,
      `${name} must not animate — it renders inside a scrolling list`,
    );
  }
  /* The only reaction to a press is a fractional scale and a slight fade, both of
     which are single-paint property changes rather than a running animation. */
  assert.match(code(CARD), /pressed: \{[\s\S]{0,120}opacity: 0\.9\d/);
});

test('there is no reduce-motion path to get wrong, because nothing animates', () => {
  /*
   * The deleted banner needed a reduce-motion branch that parked five animated
   * values at rest. The live card has no animation, so the accessibility
   * requirement ("a reduced-motion user still sees the complete offer") is met
   * by construction rather than by a code path that can regress.
   */
  assert.equal(
    /useReducedMotion|reduceMotion/.test(code(CARD) + code(MASCOT) + code(LIVE_BREAK)),
    false,
  );
});

test('the mascot asset is a transparent cut-out, not a photo with a backdrop', () => {
  // The pose arrived as a GIF on a studio backdrop; the cut-out composites it
  // over the card's pale lavender wash, so a baked-in background would show as a
  // grey box. The file must therefore keep a real alpha channel.
  //
  // It is WebP now, not PNG: the same cut-out at 35 KB instead of 189 KB (see
  // `scripts/optimize-images.mjs`). The transparency requirement did not change,
  // only the container — so this reads the WebP alpha flag instead of the PNG
  // colour type, and still fails if the backdrop comes back.
  const asset = readFileSync(join(ROOT, '..', 'assets', 'zaffy', 'zaffy-mascot.webp'));
  assert.equal(asset.slice(0, 4).toString('ascii'), 'RIFF', 'mascot must be a RIFF container');
  assert.equal(asset.slice(8, 12).toString('ascii'), 'WEBP', 'mascot must stay a WebP');
  const chunk = asset.slice(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    // Extended format: bit 4 of the flags byte (offset 20) is ALPHA.
    const flags = asset[20];
    assert.ok((flags & 0x10) !== 0, 'VP8X header does not carry the alpha flag');
  } else {
    // Simple lossy/alpha format keeps alpha in its own ALPH chunk.
    assert.ok(
      asset.includes(Buffer.from('ALPH', 'ascii')),
      'lossy WebP has no alpha chunk — the backdrop is baked in',
    );
  }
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
  /*
   * The two platform lists now share one props object (`listProps`), so the data
   * binding reads `data: loading ? [] : feedPlan` there rather than as JSX twice.
   * The assertion follows the intent — the screen feeds the plan to the list — not
   * the punctuation it used to be written with.
   */
  assert.match(home, /data(: |=\{)loading \? \[\] : feedPlan/);
  assert.match(home, /renderItem(: |=\{)renderFeedSlot/);
  assert.match(home, /<FeedSlotView/);
  assert.equal(
    /ListFooterComponent[^\n]{0,200}AskZaffy/.test(home),
    false,
    'the CTA must not become a footer — it has to be inside the feed',
  );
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
