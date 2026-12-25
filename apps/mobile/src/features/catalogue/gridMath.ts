/**
 * The category grid's geometry — pure arithmetic, no React Native imports.
 *
 * It lives outside `categoryGridStyles.ts` for one reason: the rule below is a
 * measurement, and a measurement that cannot be asserted is a preference. This
 * module is imported by the stylesheet *and* by
 * `apps/mobile/__tests__/category-grid-width.test.ts`, which runs in under a
 * second with no bundler.
 *
 * ## Why the column count is not a constant
 *
 * Four across a 336pt row (a 360dp phone) leaves a 74pt card and a ~64pt label
 * box. "Pharmacy" at 11.5/600 needs ~63pt and "Hardware" ~62pt, so the renderer
 * broke them mid-word: the audit screenshots read "Pharmac / y" and
 * "Hardwar / e", which a customer reads as a typo in the catalogue rather than as
 * a layout decision.
 *
 * Three across gives a 101pt card and a 91pt label box — every shipped label fits
 * on whole words — and the artwork gets the extra width too.
 */
export const GRID_GAP = 8;
const COLUMNS = 4;

/** Measured threshold: 360dp (336pt row) uses 3 cols; 390dp+ (358pt+ row) fits all 4 tiles per row. */
const NARROW_BELOW = 350;
const COLUMNS_NARROW = 3;

/** Used for the single frame before the row has laid out. */
export const FALLBACK_CARD_WIDTH = 90;

/** How many tiles fit on one row of a measured row. */
export const columnsFor = (rowWidth: number): number =>
  rowWidth > 0 && rowWidth < NARROW_BELOW ? COLUMNS_NARROW : COLUMNS;

/**
 * Card width for a measured row.
 *
 * Subtracts the gaps *before* dividing — the mistake that made an earlier
 * percentage version wrap to three columns at every width.
 */
export const cardWidthFor = (rowWidth: number, fallback: number = FALLBACK_CARD_WIDTH): number => {
  if (!Number.isFinite(rowWidth) || rowWidth <= 0) return fallback;
  const columns = columnsFor(rowWidth);
  return (rowWidth - GRID_GAP * (columns - 1)) / columns;
};

/**
 * Single-line horizontal row card width: shows 4 cards plus a clear peek of the
 * 5th on standard phones (380dp+), 3 cards plus a peek on compact phones, and
 * scales cleanly on tablets.
 */
export const rowCardWidthFor = (
  viewportWidth: number,
  gutter: number = 16,
  fallback: number = 82,
): number => {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return fallback;
  if (viewportWidth >= 720) {
    const fit8 = (viewportWidth - gutter * 2 - GRID_GAP * 7) / 8;
    return Math.min(108, Math.max(82, fit8));
  }
  if (viewportWidth < 380) {
    return Math.max(82, (viewportWidth - gutter - 36 - GRID_GAP * 3) / 3);
  }
  const width = (viewportWidth - gutter - 20 - GRID_GAP * 4) / 4;
  return Math.max(80, Math.min(98, width));
};
