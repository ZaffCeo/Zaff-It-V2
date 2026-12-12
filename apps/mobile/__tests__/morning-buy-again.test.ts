/**
 * Morning Essentials and Buy Again — the two rules that are easy to get subtly
 * wrong and impossible to notice in a screenshot.
 *
 * ── WHAT EACH SET OF TESTS IS GUARDING ──────────────────────────────────────
 * Morning Essentials: the *window*. A row called "Morning Essentials" visible at
 * 9 PM is a small lie, and a small lie about when something is true is what makes
 * customers stop believing every other badge on the screen.
 *
 * Buy Again: *recency*, not frequency, and a window that actually rotates. A rail
 * that shows the same seven items for a month is a rail nobody looks at twice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const HEADER = join(ROOT, 'src', 'features', 'home', 'components', 'HomeHeader.tsx');
/** Source with block comments stripped — a comment must not satisfy an assertion. */
const code = (p: string) =>
  readFileSync(p, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

const {
  isMorningWindow,
  istHourOf,
  isMorningProduct,
  buildMorningRail,
  alternateSlice,
  istDayKey,
  railPhase,
  MORNING_RAIL_LIMIT,
} = await import('../src/features/home/morningEssentials.ts');

const { rankBuyAgain, nextBuyAgainIds, BUY_AGAIN_LIMIT } =
  await import('../src/features/home/buyAgain.ts');

/* ── the window ─────────────────────────────────────────────────────────────── */

/** An instant at a given IST hour, expressed in UTC (IST = UTC+5:30). */
const atIst = (hour: number, minute = 0) => new Date(Date.UTC(2026, 10, 27, hour - 5, minute - 30));

test('IST hour is read from the clock, not the device zone', () => {
  // 06:00 IST is 00:30 UTC. A phone in any zone must still say 6.
  assert.equal(istHourOf(atIst(6)), 6);
  assert.equal(istHourOf(atIst(0)), 0);
  assert.equal(istHourOf(atIst(23)), 23);
});

test('the rail opens at 06:00 sharp and not a minute before', () => {
  assert.equal(isMorningWindow(atIst(5, 59)), false, '05:59 is still night');
  assert.equal(isMorningWindow(atIst(6, 0)), true, '06:00 is morning');
  assert.equal(isMorningWindow(atIst(6, 1)), true);
});

test('the rail closes at 11:00 and stays closed all evening', () => {
  assert.equal(isMorningWindow(atIst(10, 59)), true, '10:59 is the last minute');
  assert.equal(isMorningWindow(atIst(11, 0)), false, '11:00 is already over');
  assert.equal(isMorningWindow(atIst(21, 0)), false, 'never at 9 PM');
});

test('midnight is 0, not 24', () => {
  // `hour12: false` yields "24" for midnight in some engines; the normalisation
  // is what stops midnight from reading as "before 6" by luck rather than design.
  assert.equal(istHourOf(atIst(0)), 0);
  assert.equal(isMorningWindow(atIst(0)), false);
});

/* ── which items ────────────────────────────────────────────────────────────── */

test('a morning item is matched by category OR by name', () => {
  assert.equal(isMorningProduct({ name: 'Amul Taaza', category_name: 'Dairy & Breakfast' }), true);
  // Poha sits under plain Groceries — name-only match is what saves it.
  assert.equal(isMorningProduct({ name: 'Poha 500g', category_name: 'Groceries' }), true);
  assert.equal(
    isMorningProduct({ name: 'Marie Biscuits', category_name: 'Snacks & Munchies' }),
    false,
  );
  assert.equal(isMorningProduct({ name: 'Floor Cleaner', category_name: 'Home Care' }), false);
});

test('the breakfast rail refuses fruit and vegetables, whatever they are filed under', () => {
  /*
   * The row is called "Morning Essentials" / "Breakfast & Dairy". A banana in it
   * is the same small lie as an evening rail named "Morning" — and it was really
   * happening, because a banana can be filed under Groceries, Dairy or a fruit
   * category by whoever typed the product.
   */
  assert.equal(isMorningProduct({ name: 'Banana', category_name: 'Fruits & Veggies' }), false);
  assert.equal(isMorningProduct({ name: 'Robusta Banana 1kg', category_name: 'Groceries' }), false);
  assert.equal(
    isMorningProduct({ name: 'Banana Milkshake', category_name: 'Dairy & Breakfast' }),
    false,
  );
  assert.equal(
    isMorningProduct({ name: 'Tomato Local', category_name: 'Dairy & Breakfast' }),
    false,
  );

  // …while the breakfast shelf itself is included.
  assert.equal(isMorningProduct({ name: 'Idli Batter 500g', category_name: 'Groceries' }), true);
  assert.equal(isMorningProduct({ name: 'Masala Oats', category_name: 'Groceries' }), true);
  assert.equal(isMorningProduct({ name: 'Brown Bread', category_name: 'Bakery' }), true);
});

test('the rail drops out-of-stock items and duplicate listings', () => {
  const products = [
    {
      name: 'Full Cream Milk',
      category_name: 'Dairy & Breakfast',
      available_to_sell: 5,
      selling_price_paise: 3300,
    },
    // Same milk, second store, cheaper — the cheaper one wins the card.
    {
      name: 'full cream milk',
      category_name: 'Dairy & Breakfast',
      available_to_sell: 9,
      selling_price_paise: 3200,
    },
    {
      name: 'Brown Bread',
      category_name: 'Dairy & Breakfast',
      available_to_sell: 0,
      selling_price_paise: 4500,
    },
    {
      name: 'Marie Biscuits',
      category_name: 'Snacks & Munchies',
      available_to_sell: 9,
      selling_price_paise: 3000,
    },
  ];
  const rail = buildMorningRail(products, 0);
  assert.equal(rail.length, 1, 'one card per product name, in stock only');
  assert.equal(rail[0].selling_price_paise, 3200, 'the cheaper listing wins');
});

test('the morning rail never exceeds its cap', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({
    name: `Milk ${i}`,
    category_name: 'Dairy',
    available_to_sell: 5,
    selling_price_paise: 3000 + i,
  }));
  assert.equal(buildMorningRail(many, 0).length, MORNING_RAIL_LIMIT);
});

/* ── rotation ───────────────────────────────────────────────────────────────── */

test('a short list is returned whole, never padded or invented', () => {
  assert.deepEqual(alternateSlice(['a', 'b'], 5, 7), ['a', 'b']);
});

test('the window moves by one per key and wraps around', () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  assert.deepEqual(alternateSlice(items, 0, 3), [1, 2, 3]);
  assert.deepEqual(alternateSlice(items, 1, 3), [2, 3, 4], 'one place per refresh');
  assert.deepEqual(alternateSlice(items, 8, 3), [9, 1, 2], 'wraps instead of short-filling');
});

test('a negative or absurd key still lands inside the list', () => {
  assert.deepEqual(alternateSlice([1, 2, 3], -1, 2), [3, 1]);
  assert.deepEqual(alternateSlice([1, 2, 3], 1_000_000, 2).length, 2);
});

test('the day key changes once per IST day, not per hour', () => {
  const morning = istDayKey(atIst(7));
  const evening = istDayKey(atIst(22));
  assert.equal(morning, evening, 'a rail that reshuffles at lunch breaks muscle memory');
  assert.notEqual(istDayKey(atIst(7)), istDayKey(new Date(Date.UTC(2026, 10, 28, 1, 30))));
});

/* ── buy again ──────────────────────────────────────────────────────────────── */

test('buy again is ranked by RECENCY, not by quantity', () => {
  const orders = [
    { created_at: '2026-11-27', order_items: [{ product_id: 'cooker', qty: 1 }] },
    { created_at: '2026-11-26', order_items: [{ product_id: 'milk', qty: 12 }] },
  ];
  // The cooker was bought once but it was the most recent purchase: it is what
  // "buy again" means. Frequency is "Your Usuals", a different rail.
  assert.deepEqual(rankBuyAgain(orders), ['cooker', 'milk']);
});

test('a product bought again takes its MOST RECENT position', () => {
  const orders = [
    { created_at: '2026-11-27', order_items: [{ product_id: 'milk', qty: 1 }] },
    { created_at: '2026-11-20', order_items: [{ product_id: 'bread', qty: 1 }] },
    { created_at: '2026-11-01', order_items: [{ product_id: 'milk', qty: 1 }] },
  ];
  const ranked = rankBuyAgain(orders);
  assert.deepEqual(ranked, ['milk', 'bread'], 'milk moved to the front, not duplicated');
});

test('no id appears twice and malformed rows are ignored', () => {
  const orders = [
    {
      created_at: '2026-11-27',
      order_items: [
        { product_id: 'a', qty: 1 },
        { product_id: 'a', qty: 2 },
      ],
    },
    { created_at: '2026-11-26', order_items: null },
    { created_at: '2026-11-25', order_items: [{ product_id: 'b', qty: 1 }] },
  ];
  assert.deepEqual(rankBuyAgain(orders), ['a', 'b']);
});

test('the rail spins by one on each refresh and stays capped', () => {
  const ranked = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const first = nextBuyAgainIds(ranked, 0);
  const second = nextBuyAgainIds(ranked, 1);
  assert.equal(first.length, BUY_AGAIN_LIMIT);
  assert.deepEqual(first, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.deepEqual(second, ['b', 'c', 'd', 'e', 'f', 'g', 'h'], 'one place per refresh');
  assert.notDeepEqual(first, second, 'a refresh must actually change the rail');
});

test('a customer with fewer purchases than the cap sees all of them', () => {
  assert.deepEqual(nextBuyAgainIds(['a', 'b'], 3), ['a', 'b'], 'no padding, no invented cards');
});

test('a customer with no history gets an empty rail, not a fake one', () => {
  assert.deepEqual(nextBuyAgainIds([], 0), []);
});

/*
 * ── Where the rails sit on the screen ────────────────────────────────────────
 *
 * A source-order assertion, which this repo normally avoids in favour of
 * behaviour. The exception is the one thing behaviour tests genuinely cannot see:
 * both rails render unconditionally, so mounting the header at 10 AM and at 10 PM
 * produces the same tree with the *same* components — just in the wrong place. The
 * brief was explicit about the order (morning, then buy-again, then the banner),
 * and the first implementation of it put both rails *below* the hero because the
 * banner's slot had been renamed and the comment above it no longer said "hero".
 * That is exactly the kind of slip that survives review, so it gets a test.
 */
test('on Home the offer opens the feed, then the Kwick rail, then Buy Again', () => {
  /*
   * Revision 2026-11-26. This test used to require both rails ABOVE the welcome
   * offers, which is what the previous brief asked for. The hierarchy changed: the
   * offer is now the first thing under the search field, because Buy Again is empty
   * on a fresh install and the top of the page was a gap where the offer belonged.
   * A returning customer still meets a repeat-purchase rail immediately below Kwick.
   *
   * The assertion is still source order, for the same reason as before: both rails
   * render unconditionally, so mounting the header cannot tell you where they sit.
   */
  const header = code(HEADER);
  const heroSlot = header.indexOf('<WelcomeOffersSlider');
  const morning = header.indexOf('<MorningEssentialsRail');
  const buyAgain = header.indexOf('<BuyAgainRail');

  assert.ok(morning > -1 && buyAgain > -1 && heroSlot > -1, 'all three must render');
  assert.ok(
    heroSlot < morning,
    'the welcome offer must open the feed — it is the first commercial decision on the screen',
  );
  assert.ok(morning < buyAgain, 'morning rail comes before buy-again');
});

test('the dead 7 AM row cannot come back', () => {
  const header = code(HEADER);
  assert.equal(
    /homeBefore7Badge|homeEssentialsTitle/.test(header),
    false,
    'the dairy row with a hard-coded "BEFORE 7 AM" badge was replaced by the IST-gated rail',
  );
});

/*
 * ── The rename, which is the compromise this round landed on ─────────────────
 *
 * The rail used to vanish at 11:00. It does not any more: milk and bread are not
 * morning-only, and a row that disappears teaches customers not to trust the top
 * of the screen. What changes at 11:00 is the NAME.
 *
 * These tests exist because the whole honesty claim of the rail now rests on the
 * rename actually happening — a stale phase means the screen says "Morning
 * Essentials" at 9 PM, which is the exact lie the first version set out to avoid.
 */
test('the rail is "morning" up to 10:59 and "day" from 11:00 sharp', () => {
  assert.equal(railPhase(atIst(5, 59)), 'day');
  assert.equal(railPhase(atIst(6, 0)), 'morning');
  assert.equal(railPhase(atIst(10, 59)), 'morning');
  assert.equal(railPhase(atIst(11, 0)), 'day');
  assert.equal(railPhase(atIst(21, 30)), 'day');
  assert.equal(railPhase(atIst(0, 0)), 'day');
});

test('there are only two phases — "closed" is not a time of day', () => {
  /*
   * `closed` has to come from the caller, because stores know it and a clock does
   * not: the zone closes at 21:00 but MKN-CENTRAL runs kwick until 01:00, and a
   * merchant can shut early. If a third phase ever appears here, someone has
   * hard-coded a closing hour into the app and the next test in this file is what
   * catches it.
   */
  const phases = new Set<string>();
  for (let hour = 0; hour < 24; hour += 1) phases.add(railPhase(atIst(hour)));
  assert.deepEqual([...phases].sort(), ['day', 'morning']);

  const source = code(join(ROOT, 'src', 'features', 'home', 'morningEssentials.ts'));
  assert.equal(
    /21|0[12]:00|closedAfter|CLOSING_HOUR/.test(source),
    false,
    'no hard-coded closing hour: delivery closure comes from stores.is_open',
  );
});

test('a word inside another word does not put a snack on the breakfast rail', () => {
  /*
   * The bug this pins, seen on a real screen: "Lay’s **Classic** Salted Chips" sat
   * in the "Breakfast & Dairy" row because `lassi` is a substring of `Classic`.
   * Substring matching had the same failure mode waiting for `egg`/`eggplant`,
   * `lemon`/`lemonade` and `tea`/`steam`. Matching is whole-word (or whole-phrase)
   * now, and these are the cases that prove it.
   */
  assert.equal(
    isMorningProduct({ name: 'Lay’s Classic Salted Chips', category_name: 'Snacks & Munchies' }),
    false,
    'Classic contains lassi — chips must still stay out of the breakfast row',
  );
  assert.equal(
    isMorningProduct({ name: 'Eggless Whole Wheat Bread', category_name: 'Bakery' }),
    true,
    'a bakery item is breakfast on its category, whatever its name says',
  );
  assert.equal(
    isMorningProduct({ name: 'Brinjal (Eggplant) 500g', category_name: 'Groceries' }),
    false,
    'eggplant is not an egg',
  );
  assert.equal(
    isMorningProduct({ name: 'Lemonade 1L', category_name: 'Drinks & Chai' }),
    false,
    'lemonade is not a lemon',
  );

  /* The true positives still work: a real lassi and a real milk. */
  assert.equal(isMorningProduct({ name: 'Amul Masti Lassi', category_name: 'Dairy' }), true);
  assert.equal(
    isMorningProduct({ name: 'Amul Taaza Toned Milk', category_name: 'Dairy & Breakfast' }),
    true,
  );
  /* And the exclusion still wins over the category. */
  assert.equal(
    isMorningProduct({ name: 'Banana Milk Shake', category_name: 'Dairy & Breakfast' }),
    false,
    'a banana drink is still a banana for this row',
  );
});
