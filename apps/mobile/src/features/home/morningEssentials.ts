/**
 * The breakfast rail — one row, three names, one honest one at a time.
 *
 * ## What changed and why
 *
 * The first version hid this rail entirely outside 06:00–11:00. That was too
 * strict, and the reason is not aesthetic: the rail's contents — milk, bread,
 * eggs, curd, poha — are **not** morning-only purchases. A parent cooking Maggi
 * at 11 PM needs milk; a tiffin packed the night before needs bread. Hiding a rail
 * of things people need all day, at 11 AM sharp, taught customers that this part
 * of the screen is unreliable — and an unreliable row is worse than no row,
 * because it also makes the badges around it look decorative.
 *
 * Making it permanently "Morning Essentials" was the other tempting answer, and it
 * is worse in a subtler way: at 8 PM the *contents* are right and the *name* is a
 * small lie that repeats every single evening. A brand that says a small false
 * thing nightly should not be surprised when nobody believes the big claims.
 *
 * So the rail keeps its items and its place, and changes its **name** with the
 * clock:
 *
 * | IST           | Phase     | Header                  |
 * |---------------|-----------|-------------------------|
 * | 06:00 – 11:00 | `morning` | ☀ Morning Essentials    |
 * | 11:00 – 06:00 | `day`     | Breakfast & Dairy       |
 * | closed        | `closed`  | same items, Add disabled|
 *
 * ## The third phase is not a clock
 *
 * Phase is `morning` / `day`, and then — separately — the row can be `closed`. That
 * is deliberate: **whether Zaff can deliver right now is not something the phone's
 * clock knows.** Zone hours are `06:00–21:00` with MKN-CENTRAL running kwick until
 * `01:00`, and a merchant can close early or open late with `stores.is_open`. A
 * hard-coded "closed after 9 PM" would be wrong for exactly the customers most
 * likely to be ordering late, which is the population that uses this app at 11 PM.
 *
 * So `closed` comes from the caller — from the stores the app already has — and
 * this module never invents it. The rail still renders when it is closed, with Add
 * disabled and one line of copy saying so, because "you can see it, you cannot buy
 * it yet" is a true thing to say, whereas a row that vanishes at an hour nobody
 * can see coming is not.
 */

/** The morning window, in IST hours. `[start, end)` — 11:00 is already "after". */
export const MORNING_WINDOW = { startHour: 6, endHour: 11 } as const;

/**
 * Categories that count as a morning purchase.
 *
 * Matched case-insensitively against `CatalogueProduct.category_name`, which comes
 * from the database and is a free-text field — so the match is substring-based and
 * tolerant, and the list is naming what this town buys in the morning rather than
 * trying to mirror the whole catalogue taxonomy.
 *
 * ── BREAKFAST ONLY (revised) ───────────────────────────────────────────────
 * `fruits` and `veggies` used to be here, and they made the row something it said
 * it was not: a "Morning Essentials / Breakfast" rail whose first cards were
 * bananas and tomatoes. Two problems, and neither is taste:
 *
 *   1. The row has a *name*. A breakfast row that opens with vegetables is the
 *      same small lie as calling an evening rail "Morning" — it trains customers
 *      to read every label on this screen as decoration.
 *   2. Fruit and vegetables already have the first tile in the category grid
 *      ("Fruits & Veggies"), one tap away and stocked by every store. Putting them
 *      in the breakfast row did not add reach; it took the breakfast items off the
 *      first screenful.
 *
 * So the row is breakfast: dairy, bakery, eggs, and the breakfast shelf itself.
 */
export const MORNING_CATEGORY_MATCHES = ['dairy', 'breakfast', 'bakery', 'eggs'] as const;

/**
 * Words that appear in the *product* name and make it a morning item even when its
 * category is generic. `Groceries` is where atta and poha live in this catalogue,
 * and a morning rail of biscuits and chips would be worse than no rail at all.
 */
export const MORNING_NAME_MATCHES = [
  'milk',
  'bread',
  'egg',
  'tea',
  'poha',
  'curd',
  'dahi',
  'butter',
  'pav',
  'bun',
  'oats',
  'corn flakes',
  'chai',
  'coffee',
  'paneer',
  /* ── added with the breakfast-only rule ──────────────────────────────── */
  // The Indian breakfast shelf that a Makrana shop actually stocks. These were
  // missing, which is why the rail used to fill its last cards with fruit: it had
  // run out of breakfast items to show and took whatever matched.
  'idli',
  'dosa',
  'uttapap',
  'uttapam',
  'upma',
  'suji',
  'sooji',
  'rava',
  'besan',
  'paratha',
  'vermicelli',
  'sevai',
  'muesli',
  'granola',
  'jam',
  'honey',
  'cheese',
  'lassi',
  'buttermilk',
  'chach',
] as const;

/**
 * Fruit, named explicitly so it can never come back by accident.
 *
 * The category list above already excludes `Fruits & Veggies`, but a banana is
 * often filed under `Groceries` or `Dairy & Breakfast` by whoever typed the
 * product, and that is exactly how it reappeared the first time the rail was
 * "fixed". One exclusion list beats three matchers that each need remembering.
 */
export const NOT_BREAKFAST_MATCHES = [
  'banana',
  'apple',
  'orange',
  'mango',
  'grapes',
  'papaya',
  'watermelon',
  'pomegranate',
  'guava',
  'tomato',
  'potato',
  'onion',
  'cucumber',
  'carrot',
  'spinach',
  'coriander',
  'chilli',
  'ginger',
  'garlic',
  'lemon',
] as const;

/**
 * The IST hour for a given instant, 0–23.
 *
 * Uses `Intl` rather than adding hours to UTC by hand: India has no daylight
 * saving today, but hand-rolled offsets are exactly the code that breaks silently
 * the day that changes, and `Intl` is already what the rest of the app uses for
 * dates (`MerchantKhataScreen`, `RiderShiftKycScreen`).
 */
export function istHourOf(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  // `hour12: false` can yield "24" for midnight in some engines; normalise to 0.
  const hour = Number.parseInt(hourPart, 10) % 24;
  return Number.isFinite(hour) ? hour : 0;
}

/** True between 06:00 (inclusive) and 11:00 (exclusive), IST. */
export function isMorningWindow(now: Date = new Date()): boolean {
  const hour = istHourOf(now);
  return hour >= MORNING_WINDOW.startHour && hour < MORNING_WINDOW.endHour;
}

/**
 * Which name the rail wears right now.
 *
 * Two phases, not three. `closed` is not a phase — it is a fact about the
 * *delivery zone*, supplied by the caller, and it can be true at any hour (`day`
 * at 6 AM when every store is shut for a holiday). Folding it in here would make
 * this function claim to know something a clock cannot.
 */
export type RailPhase = 'morning' | 'day';

export function railPhase(now: Date = new Date()): RailPhase {
  return isMorningWindow(now) ? 'morning' : 'day';
}

/**
 * Does `text` contain `needle` as a whole word (or a whole phrase)?
 *
 * The rail matched substrings, and "Lay’s **Classic** Salted Chips" contains
 * "**lassi**" — so a packet of chips sat in the breakfast row, under a heading
 * that promised milk and bread. It was not a data problem: the fallback catalogue
 * files chips under `Snacks & Munchies` and the exclusion list never saw them
 * because nothing excluded them by name. One `lassi` in `Classic` did it.
 *
 * Boundaries are `[^\p{L}\p{N}]` (or the ends of the string), so Hindi names work
 * too and `egg` no longer matches `eggless` or `eggplant`, `lemon` no longer
 * matches `lemonade`, and `lassi` only matches lassi.
 */
function hasWholeWordOrPhrase(text: string, needle: string): boolean {
  if (needle.includes(' ')) return text.includes(needle);
  return new RegExp(`(^|[^\\p{L}\\p{N}])${needle}($|[^\\p{L}\\p{N}])`, 'u').test(text);
}

export function isMorningProduct(product: { name: string; category_name: string }): boolean {
  const category = product.category_name.toLowerCase();
  const name = product.name.toLowerCase();

  /*
   * The exclusion runs first and wins. A "Banana Milk" shake is a fruit product
   * filed under Dairy; without this order it would pass the category check and
   * land in a breakfast row — which is precisely the complaint that started this.
   */
  if (NOT_BREAKFAST_MATCHES.some((m) => hasWholeWordOrPhrase(name, m))) return false;

  return (
    MORNING_CATEGORY_MATCHES.some((m) => category.includes(m)) ||
    MORNING_NAME_MATCHES.some((m) => hasWholeWordOrPhrase(name, m))
  );
}

/** How many items the morning rail holds. Long enough to browse, short to scan. */
export const MORNING_RAIL_LIMIT = 10;

/**
 * The morning rail, built from the live catalogue.
 *
 * Rules, in order, and each one earns its place:
 *
 *  1. **In stock only.** A morning rail of sold-out milk is worse than no rail.
 *  2. **Morning items only** — see `isMorningProduct`.
 *  3. **One listing per product name.** The catalogue can hold the same milk at two
 *     stores; showing it twice makes the rail look broken. Cheapest wins, the same
 *     rule the Fresh rail uses.
 *  4. **Alternate daily.** See `alternateSlice`.
 *
 * No price is invented and no item is added — everything comes from `products`,
 * which is the same array every other row renders.
 */
export function buildMorningRail<
  T extends {
    name: string;
    category_name: string;
    available_to_sell: number;
    selling_price_paise: number;
  },
>(products: readonly T[], dayKey: number, limit = MORNING_RAIL_LIMIT): T[] {
  const inStock = products.filter((p) => p.available_to_sell > 0 && isMorningProduct(p));

  // Cheapest listing per product name, preserving first-seen order.
  const byName = new Map<string, T>();
  for (const p of inStock) {
    const key = p.name.trim().toLowerCase();
    const existing = byName.get(key);
    if (!existing || p.selling_price_paise < existing.selling_price_paise) byName.set(key, p);
  }

  return alternateSlice(Array.from(byName.values()), dayKey, limit);
}

/**
 * A rotating window over a list.
 *
 * Returns `limit` items starting at `dayKey` (modulo the list length), wrapping
 * around. Wrapping rather than truncating is the point: a 40-item list with a
 * 7-item window must always fill the 7, whatever the offset.
 *
 * The product rails that need this each carry their own copy rather than sharing
 * one module, because the `node:test` suites import source files directly and a
 * source-to-source import through the `@/` alias does not resolve there. Two small
 * copies of ten lines, each covered by its own tests, beat a shared module that
 * cannot be loaded by the tests that are supposed to guard it.
 */
export function alternateSlice<T>(items: readonly T[], dayKey: number, limit: number): T[] {
  if (items.length <= limit) return items.slice();
  const offset = ((dayKey % items.length) + items.length) % items.length;
  return Array.from({ length: limit }, (_, i) => items[(offset + i) % items.length]);
}

/** The IST calendar day as an integer — the rotation key. */
export function istDayKey(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // en-CA gives YYYY-MM-DD
  const [y, m, d] = parts.split('-').map((n) => Number.parseInt(n, 10));
  // Days since epoch, in IST terms. Arithmetic, stable, no timezone math.
  return Math.floor(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}
