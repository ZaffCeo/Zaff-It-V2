/**
 * The two lines a product card decides about, in one place so they can be tested.
 *
 * Both are judgement calls that look like formatting, and both were the kind of
 * thing that gets argued about in a screenshot review instead of being written
 * down: when does a brand deserve a line, and when is "only 4 left" true.
 */

/**
 * The brand, or `null` when it would just repeat the name.
 *
 * `products.brand` is often the first words of `products.name` — "ZAFF Fresh" over
 * "Zaff Fresh Guava (Amrud)", "Amul" over "Amul Taaza Toned Milk". Rendering both
 * is not extra information, it is the same words twice in two sizes, which is
 * exactly the padding that makes a grocery grid look machine-filled. The eyebrow
 * earns its line only when it tells the customer something the name does not.
 *
 * Compared case-insensitively and word-wise: "Britannia" matches "Britannia Good
 * Day Cashew", while "Brit" does not match "Britannia…" and would still show.
 */
export function brandEyebrow(name: string, brand: string | null | undefined): string | null {
  const label = typeof brand === 'string' ? brand.trim() : '';
  if (label.length === 0) return null;
  const nameLower = name.trim().toLowerCase();
  const brandLower = label.toLowerCase();
  if (nameLower.startsWith(brandLower)) {
    const next = nameLower.charAt(brandLower.length);
    /* A word boundary, so "Amul" does not hide itself inside "Amulparlour". */
    if (next === '' || !/[a-z0-9]/.test(next)) return null;
  }
  return label;
}

/**
 * Below this many units the shelf is worth warning about: at five, a two-unit
 * basket can empty it, and quick-commerce customers re-order the same SKU weekly.
 * Above it, "in stock" is the whole message and a number only adds noise.
 */
export const LOW_STOCK_MAX = 5;

/**
 * The count to warn with, or `null` for "plenty" and "none".
 *
 * Zero is deliberately not low — it is *out*, which the card says with a disabled
 * control and a dimmed photograph. Two different warnings for the same card is how
 * a tile starts shouting.
 */
export function lowStockCount(available: number): number | null {
  if (!Number.isFinite(available)) return null;
  const n = Math.trunc(available);
  return n > 0 && n <= LOW_STOCK_MAX ? n : null;
}
