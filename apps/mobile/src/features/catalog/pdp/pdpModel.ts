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
