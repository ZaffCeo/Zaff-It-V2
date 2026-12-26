/**
 * Price per standard unit — the "₹70/L" a grocery shopper uses to compare a
 * 500 ml bottle against a 1 L one, or a 400 g pack against a 1 kg pack.
 *
 * Pure, so the parsing is pinned by a node test instead of trusted: a wrong
 * ₹/kg is worse than no ₹/kg. Count packs ("12 pcs", "1 set"), lengths ("1 m")
 * and anything that is not a mass or a volume return null and the line is not
 * shown at all.
 */
export interface UnitPrice {
  /** Price for the standard basis, in paise, rounded. */
  paise: number;
  /** What that paise is for: 100 grams of mass, or 1 litre of volume. */
  suffix: '100g' | 'L';
}

const KG = new Set(['kg', 'kgs', 'kilogram', 'kilograms']);
const GRAM = new Set(['g', 'gm', 'gms', 'gram', 'grams']);
const LITRE = new Set(['l', 'ltr', 'litre', 'litres', 'liter', 'liters']);
const ML = new Set(['ml']);

export function unitPriceOf(
  unitLabel: string | null | undefined,
  pricePaise: number,
): UnitPrice | null {
  if (!unitLabel || !Number.isFinite(pricePaise) || pricePaise <= 0) return null;

  const match = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)/i.exec(unitLabel);
  if (!match) return null;

  const qty = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(qty) || qty <= 0) return null;

  let grams = 0;
  let millilitres = 0;
  if (KG.has(unit)) grams = qty * 1000;
  else if (GRAM.has(unit)) grams = qty;
  else if (LITRE.has(unit)) millilitres = qty * 1000;
  else if (ML.has(unit)) millilitres = qty;
  else return null;

  if (grams > 0) {
    const paise = Math.round((pricePaise * 100) / grams);
    return paise > 0 ? { paise, suffix: '100g' } : null;
  }
  if (millilitres > 0) {
    const paise = Math.round((pricePaise * 1000) / millilitres);
    return paise > 0 ? { paise, suffix: 'L' } : null;
  }
  return null;
}

/** The display string, e.g. `₹70/L`; `format` is the caller's currency formatter. */
export function unitPriceText(
  unitLabel: string | null | undefined,
  pricePaise: number,
  format: (paise: number) => string,
): string | null {
  const unitPrice = unitPriceOf(unitLabel, pricePaise);
  return unitPrice ? `${format(unitPrice.paise)}/${unitPrice.suffix}` : null;
}
