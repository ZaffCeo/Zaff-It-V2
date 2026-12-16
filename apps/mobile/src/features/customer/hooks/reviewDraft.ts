/**
 * The pure half of "rate what you got".
 *
 * The database owns the rule that a review needs a delivered order that belongs
 * to you (migration 182). This file owns the smaller rules that make the form
 * usable: which lines can be sent, how long a note may be, and what a row looks
 * like on the way out.
 */

export type ReviewLineDraft = {
  /** `store_products.id` — what the review is attached to. */
  storeProductId: string;
  productName: string;
  unitLabel: string | null;
};

export type ReviewDraftState = {
  /** lineKey -> 1..5, absent when the customer has not tapped. */
  ratings: Record<string, number>;
  /** lineKey -> free text. */
  notes: Record<string, string>;
};

export const REVIEW_COMMENT_MAX = 280;

/** A line's key in the draft: the store_product id is already unique per order. */
export const lineKey = (storeProductId: string): string => storeProductId;

export const draftIsEmpty = (draft: ReviewDraftState): boolean =>
  Object.keys(draft.ratings).length === 0;

export type ReviewInsertRow = {
  order_id: string;
  user_id: string;
  store_product_id: string;
  rating: number;
  comment: string | null;
};

/**
 * Rows to send. A line without a rating is left out entirely rather than
 * defaulted to five stars — a missing opinion must not become a good one.
 */
export function toInsertRows(
  orderId: string,
  userId: string,
  lines: ReviewLineDraft[],
  draft: ReviewDraftState,
): ReviewInsertRow[] {
  const rows: ReviewInsertRow[] = [];
  for (const line of lines) {
    const rating = draft.ratings[lineKey(line.storeProductId)];
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) continue;
    const note = (draft.notes[lineKey(line.storeProductId)] ?? '')
      .trim()
      .slice(0, REVIEW_COMMENT_MAX);
    rows.push({
      order_id: orderId,
      user_id: userId,
      store_product_id: line.storeProductId,
      rating,
      comment: note.length > 0 ? note : null,
    });
  }
  return rows;
}

/**
 * How many characters are left, counting the already-trimmed text. The input is
 * capped by length, not by a validation message: a customer typing a long note
 * should see the counter stop, not be rejected after the fact.
 */
export function remainingChars(note: string | undefined): number {
  return Math.max(0, REVIEW_COMMENT_MAX - (note ?? '').trim().length);
}

/** Lines that already carry a review, so the form can say so instead of failing. */
export function alreadyReviewedKeys(reviewedStoreProductIds: string[]): Set<string> {
  return new Set(reviewedStoreProductIds.map(lineKey));
}
