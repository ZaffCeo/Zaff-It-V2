/**
 * The wishlist, as pure functions.
 *
 * A heart is one bit of state per listing, and the screen that draws hearts is already
 * the largest screen in the feature. Keeping the set arithmetic here means the rules
 * are testable without a renderer and the screen only has to know how to call them:
 *
 *  * toggling is *immutable* — the returned set is a new object, so a React state
 *    update is a real change and a rollback can keep the previous set by reference;
 *  * `wishlistOf` preserves the server's order (newest saved first), which is what the
 *    customer means by "my list": the thing they tapped most recently is at the top;
 *  * a listing that has since been paused or sold simply is not in the row set any
 *    more, so the wishlist cannot show a dead card. The saved *id* stays until the
 *    listing is deleted (cascade) — the count and the list are allowed to disagree for
 *    a moment, and the count is the one that eventually expires.
 */

/** Saved listing ids. Never mutated. */
export type SavedSet = ReadonlySet<string>;

export const EMPTY_SAVED: SavedSet = new Set<string>();

/** True when this listing is hearted. */
export function isSaved(saved: SavedSet, listingId: string): boolean {
  return saved.has(listingId);
}

/**
 * The next set after a tap. Toggling is pure: same input, same output, and the input is
 * untouched — an in-place `add` would mutate a value React is holding and the heart
 * would not redraw.
 */
export function toggleSaved(saved: SavedSet, listingId: string): SavedSet {
  const next = new Set(saved);
  if (next.has(listingId)) next.delete(listingId);
  else next.add(listingId);
  return next;
}

/** How many things are hearted — the number under the dock's heart. */
export function savedCount(saved: SavedSet): number {
  return saved.size;
}

/**
 * The wishlist itself, in the order the customer saved them.
 *
 * `rows` is whatever the screen has loaded (the hub's pool), `order` is the saved ids
 * newest-first. Rows with no id in `order` are dropped — the heart is the only way in.
 */
export function wishlistOf<T extends { id: string }>(
  rows: readonly T[],
  order: readonly string[],
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const out: T[] = [];
  for (const id of order) {
    const row = byId.get(id);
    if (row) out.push(row);
  }
  return out;
}

/**
 * A label for the heart's accessibility hint.
 *
 * The founder's rule for this app is 1–3 word buttons and zero jargon; "Save" and
 * "Saved" are both, and the two read differently to a screen reader, which is the point
 * of having two.
 */
export function heartLabel(saved: boolean, labels: { save: string; saved: string }): string {
  return saved ? labels.saved : labels.save;
}
