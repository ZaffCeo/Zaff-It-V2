/**
 * The product page's arithmetic — everything that can be decided without a
 * screen, a request or a colour.
 *
 * It lives apart from the components for one reason: the two things that were
 * wrong about this page were *logic*, not layout. The discount was computed in
 * three places (hero pill, price row, pack card) and could disagree; the pack
 * options were one card that always claimed to be the customer's choice. Both
 * are cheap to get right once and impossible to keep right three times.
 */

/** A pack size the customer can actually buy right now. */
export type PackOption = {
  productId: string;
  unitLabel: string;
  sellingPricePaise: number;
  mrpPaise: number;
  availableToSell: number;
};

/** How a shelf reads at this instant. `low` is a courtesy, not a limit. */
export type StockState = 'in' | 'low' | 'out';

/** Below this, "only N left" is more useful than a green tick. */
export const LOW_STOCK_AT = 5;

const UNIT_WORDS =
  /\b\d+(?:[.,]\d+)?\s*(?:g|gm|gms|gram|grams|kg|kgs|kilo|kilos|l|ltr|litre|liter|litres|liters|ml|pc|pcs|piece|pieces|unit|units|pack|packs|dozen)\b/gi;

/**
 * The name a product shares with its other pack sizes.
 *
 * "Zaff Fresh Guava (Amrud)" at 500 g and "Zaff Fresh Guava 500 g" at 1 kg are
 * the same fruit; the size is the difference, so the size is what gets removed.
 * Removing only `unitLabel` is not enough — the sibling says "1 kg" and the name
 * may or may not repeat it — so every size-shaped token goes, then the
 * punctuation, so two spellings of one fruit converge.
 */
export function packRoot(name: string, unitLabel: string): string {
  const withoutUnit = name.toLowerCase().split(unitLabel.toLowerCase()).join(' ');
  return (
    withoutUnit
      .replace(UNIT_WORDS, ' ')
      /* Devanagari stays: a Hindi product name must keep its letters, and the
       * `u` flag is what lets the script be named instead of range-typed. */
      .replace(/[^a-z0-9\p{Script=Devanagari}]+/gu, ' ')
      .trim()
  );
}

/** 0 when there is no discount — never a negative or a NaN. */
export function discountPercent(mrpPaise: number, sellingPricePaise: number): number {
  if (!Number.isFinite(mrpPaise) || !Number.isFinite(sellingPricePaise)) return 0;
  if (mrpPaise <= 0 || sellingPricePaise <= 0 || mrpPaise <= sellingPricePaise) return 0;
  return Math.round(((mrpPaise - sellingPricePaise) * 100) / mrpPaise);
}

export function stockState(availableToSell: number): StockState {
  const qty = Math.trunc(Number(availableToSell) || 0);
  if (qty <= 0) return 'out';
  return qty <= LOW_STOCK_AT ? 'low' : 'in';
}

/** Grams (or millilitres, treated the same) for ordering 250 g before 1 kg. */
export function unitMagnitude(unitLabel: string): number | null {
  const match = unitLabel.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|ltr|litre|liter)/);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(value)) return null;
  const unit = match[2];
  if (unit === 'kg' || unit === 'l' || unit === 'ltr' || unit === 'litre' || unit === 'liter') {
    return value * 1000;
  }
  return value;
}

/**
 * The pack sizes to offer: the one being viewed, plus every sibling that is the
 * same item in another size.
 *
 * The current pack is always first and always present — a page that cannot offer
 * the thing you are looking at is a worse page. Siblings with the same unit as
 * the current pack are dropped rather than shown twice, and sizes sort small to
 * large so the row reads like a shelf instead of like a database.
 */
export function buildPackOptions(
  current: PackOption,
  siblings: readonly PackOption[],
): PackOption[] {
  const seen = new Set<string>([current.unitLabel.trim().toLowerCase()]);
  const options: PackOption[] = [current];
  for (const sibling of siblings) {
    if (sibling.productId === current.productId) continue;
    const key = sibling.unitLabel.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(sibling);
  }
  if (options.length < 2) return options;
  return options.sort(
    (a, b) => (unitMagnitude(a.unitLabel) ?? 0) - (unitMagnitude(b.unitLabel) ?? 0),
  );
}

/**
 * What the pack printed, in the shape the page reads it.
 *
 * Every field is nullable because every field was *read off a pack by hand* and
 * the tape (`scripts/catalogue/tape.json`) has gaps. A gap must render as no row:
 * "Shelf Life — 6 months" invented by a machine is a page that can make someone
 * ill, and there is no version of this page worth that.
 */
export type PackFacts = {
  origin: string | null;
  storage_note: string | null;
  grade: string | null;
  allergens: string | null;
  pack_type: string | null;
  /** The pack's own words. Preferred over the day count: it is what the pack says. */
  shelf_life_text: string | null;
  shelf_life_days: number | null;
  facts_source: string | null;
  facts_read_on: string | null;
};

/** The labels, passed in so this file stays free of a language. */
export type FactLabels = {
  shelfLife: string;
  origin: string;
  storage: string;
  grade: string;
  type: string;
  allergens: string;
  /** `'{n} days'` — the template, not the number. */
  shelfLifeValue: string;
};

/**
 * The rows, in the design's order: how long it keeps, where it came from, how to
 * store it, then the pack's own words about quality and contents.
 *
 * A row exists only because a value exists. That is the whole function.
 */
export function packFactRows(
  facts: PackFacts | null,
  labels: FactLabels,
): Array<{ label: string; value: string }> {
  if (!facts) return [];
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: string | null | undefined) => {
    const text = (value ?? '').trim();
    if (text) rows.push({ label, value: text });
  };
  /* The pack's own sentence first, because "Best before 6 months from packaging" is
   * the fact and "180 days" is our arithmetic on it. A bare number is the fallback,
   * for the day a seller types days instead of reading the pack. */
  const days = facts.shelf_life_days;
  const words = facts.shelf_life_text ? facts.shelf_life_text.trim() : '';
  push(
    labels.shelfLife,
    words ||
      (days !== null && Number.isFinite(days) && days > 0
        ? labels.shelfLifeValue.replace('{n}', String(Math.trunc(days)))
        : null),
  );
  push(labels.origin, facts.origin);
  push(labels.storage, facts.storage_note);
  push(labels.grade, facts.grade);
  push(labels.type, facts.pack_type);
  push(labels.allergens, facts.allergens);
  return rows;
}

/**
 * The day the pack was read, as `10 Dec 2026`, or `null` when nobody wrote it
 * down.
 *
 * Deliberately not `toLocaleDateString`: the phone's locale is not the app's
 * language, and a Marwari reader should not get a date in a script they did not
 * pick. The parts are formatted once, with the month spelled in English — the
 * same three letters every Indian pack prints.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function factsReadOnLabel(facts: PackFacts | null): string | null {
  const raw = facts?.facts_read_on;
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return null;
  const [, year, month, day] = match;
  const monthName = MONTHS[Number(month) - 1];
  if (!monthName) return null;
  return `${Number(day)} ${monthName} ${year}`;
}

/** The printed nutrition table, as stored: a basis line and the rows under it. */
export type NutritionTable = { basis: string; rows: Array<{ label: string; value: string }> };

/**
 * The four cells the design draws, from a table that may have ten rows.
 *
 * The grid is a summary, not the table: a shopper scanning a product page wants
 * energy and the three macros, and the pack's remaining rows (saturated fat, sugars,
 * sodium, vitamins) are what the footnote is for. Taking the first four printed rows
 * is the only non-inventing choice — picking "the interesting ones" would reorder a
 * table the pack printed in an order that means something.
 *
 * Returns `null` when there is nothing to draw, so the card can disappear rather than
 * render an empty grid.
 */
export function nutritionGrid(
  table: NutritionTable | null,
): { basis: string; cells: Array<{ label: string; value: string }>; more: number } | null {
  if (!table) return null;
  const rows = (table.rows ?? []).filter(
    (row) => Boolean(row.label?.trim()) && Boolean(row.value?.trim()),
  );
  if (rows.length === 0) return null;
  return {
    basis: (table.basis ?? '').trim(),
    cells: rows.slice(0, 4).map((row) => ({ label: row.label.trim(), value: row.value.trim() })),
    more: Math.max(0, rows.length - 4),
  };
}
