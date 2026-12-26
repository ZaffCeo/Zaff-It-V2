/**
 * Undo for a cart line emptied by the minus button.
 *
 * The store keeps `lastCartRemoval` so the UI can offer "Undo"; these helpers are
 * the pure part (which line a delta removes, and how a restored line merges back),
 * kept out of the store so a sub-second node test can pin it.
 */

export interface CartLineLike {
  productId: string;
  storeId: string;
  quantity: number;
}

/** The line a delta would empty, or `null` if it survives (or is not found). */
export function removalAfterDelta<T extends CartLineLike>(
  items: readonly T[],
  productId: string,
  delta: number,
  storeId?: string | null,
): T | null {
  const target = items.find(
    (item) =>
      item.productId === productId &&
      (storeId === undefined || storeId === null || item.storeId === storeId),
  );
  if (!target) return null;
  return Math.trunc(target.quantity + delta) > 0 ? null : target;
}

/** Put a removed line back, adding to it if the customer re-added it meanwhile. */
export function withRestored<T extends CartLineLike>(items: readonly T[], restored: T): T[] {
  const same = (item: T): boolean =>
    item.productId === restored.productId && item.storeId === restored.storeId;
  return items.some(same)
    ? items.map((item) =>
        same(item) ? { ...item, quantity: item.quantity + restored.quantity } : item,
      )
    : [...items, restored];
}
