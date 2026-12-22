import type { BarcodeHit } from './catalogueBarcode';

/**
 * Where a product photo came from, and who to thank for it.
 *
 * This exists because the credit used to live in the scan's status line, which is
 * one string that the next scan, refresh or price edit overwrites — while the
 * photograph it credited stayed on the shelf row for the whole session. A
 * CC-BY-SA photo shown without its attribution is a licence breach, and "we
 * printed it once in a toast" is not attribution.
 *
 * So the two travel together in one piece of state, and every way a photo can
 * appear or be replaced goes through here:
 *
 *   * an imported row (Open Food Facts, Open Products Facts) brings its credit;
 *   * our own master row brings none — nobody else needs crediting for our shelf;
 *   * the merchant's own upload replaces both, because leaving the old credit
 *     under a photograph of their own shelf is a wrong attribution, which is worse
 *     than none.
 */
export interface PhotoState {
  /** Product id → image URL. A null URL means the slot was explicitly emptied. */
  urls: Record<string, string | null>;
  /** Product id → the credit line the row must render. Absent means no credit. */
  credits: Record<string, string>;
}

export const EMPTY_PHOTOS: PhotoState = { urls: {}, credits: {} };

function cleared(credits: Record<string, string>, productId: string): Record<string, string> {
  if (!(productId in credits)) return credits;
  const next = { ...credits };
  delete next[productId];
  return next;
}

/**
 * The state after a scan filled a row.
 *
 * A hit with no photo changes nothing; a hit with a photo always sets the URL, and
 * sets the credit only when the source asks for one. The credit is keyed by the
 * row, so re-scanning the same packet cannot leave a stale credit behind.
 */
export function photosAfterScan(
  state: PhotoState,
  productId: string,
  hit: Pick<BarcodeHit, 'imageUrl' | 'credit'>,
): PhotoState {
  if (!hit.imageUrl) return state;
  return {
    urls: { ...state.urls, [productId]: hit.imageUrl },
    credits: hit.credit
      ? { ...state.credits, [productId]: hit.credit }
      : cleared(state.credits, productId),
  };
}

/** The state after the merchant replaced a photo with their own. */
export function photosAfterUpload(
  state: PhotoState,
  productId: string,
  url: string | null,
): PhotoState {
  return {
    urls: { ...state.urls, [productId]: url },
    credits: cleared(state.credits, productId),
  };
}
