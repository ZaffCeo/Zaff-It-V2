/**
 * Morning Essentials — the row that only exists in the morning.
 *
 * ## The rule
 *
 * Between **06:00 and 11:00 IST** the home screen shows a rail of things people
 * actually buy before work: milk, bread, eggs, tea, poha, curd. Outside that
 * window the rail does not exist — not dimmed, not "come back tomorrow", gone.
 *
 * This is the whole point of it. A "Morning Essentials" header at 9 PM is a lie
 * dressed as a feature, and the second time a customer sees it they stop believing
 * every other badge on the screen too. A row that is only there when it is true is
 * worth more than a row that is always there.
 *
 * ## Why IST and not the phone's timezone
 *
 * The window is an operations fact, not a customer preference: the dairy counter
 * opens at six and the breakfast rush is over by eleven, in Makrana, on the clock
 * the shop uses. A phone set to a different zone — a driver passing through, a
 * customer with a factory-reset device — must still see the same schedule as the
 * shop. So the hour is computed in `Asia/Kolkata` regardless of the device zone.
 *
 * ## Why a hook with a timer instead of a render-time check
 *
 * `isMorning()` at render is correct the moment the screen mounts and then goes
 * stale: a customer who opens the app at 10:58 and keeps reading it still sees
 * "Morning Essentials" at 11:20. The hook re-checks on a timer and flips itself
 * off, so the row disappears while the customer is looking at the screen — which
 * is the honest behaviour, and the reason this is testable pure logic with a thin
 * timer around it rather than a `new Date().getHours()` inline in a component.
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
 */
export const MORNING_CATEGORY_MATCHES = [
  'dairy',
  'breakfast',
  'bakery',
  'eggs',
  'fruits',
  'veggies',
] as const;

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
  'banana',
  'paneer',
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
 * Minutes until the window next opens, or `0` when it is already open.
 *
 * Used only for the "back tomorrow at 6" affordance if one is ever wanted; kept
 * here so the arithmetic lives with the rule rather than in a component.
 */
export function minutesUntilMorning(now: Date = new Date()): number {
  if (isMorningWindow(now)) return 0;
  const hour = istHourOf(now);
  // Hours until 06:00 tomorrow, wrapped.
  const hoursUntil = (MORNING_WINDOW.startHour - hour + 24) % 24;
  return hoursUntil * 60;
}

/**
 * Does this product belong in a morning rail?
 *
 * Category **or** name — not both. A bakery item called "Whole Wheat Bread" has
 * `category_name: 'Dairy & Breakfast'` and matches on category alone; poha sits
 * under plain `Groceries` and matches only on its name. Requiring both would drop
 * half the rail, and requiring neither-match-never would fill it with chips.
 */
export function isMorningProduct(product: {
  name: string;
  category_name: string;
}): boolean {
  const category = product.category_name.toLowerCase();
  const name = product.name.toLowerCase();
  return (
    MORNING_CATEGORY_MATCHES.some((m) => category.includes(m)) ||
    MORNING_NAME_MATCHES.some((m) => name.includes(m))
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
  T extends { name: string; category_name: string; available_to_sell: number; selling_price_paise: number },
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
