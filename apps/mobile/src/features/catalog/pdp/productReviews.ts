/**
 * Ratings, from a row the database actually returned.
 *
 * The PDP's review block has to survive three states that production already
 * contains: no rating summary at all (an RPC that has not answered yet), a
 * summary of zeros (a product nobody has reviewed), and a real one. Only the
 * last should look like evidence, so everything here is total: no throw, no
 * NaN, no "NaN stars".
 */

export type RatingBar = {
  stars: number;
  count: number;
  /** 0..1 — the width of the distribution bar. */
  share: number;
};

export type RatingSummary = {
  reviewCount: number;
  /** One decimal place, or null when nobody has rated the product. */
  average: number | null;
  bars: RatingBar[];
};

export type RatingSummaryRow = {
  review_count: number | string | null;
  average_rating: number | string | null;
  five_star: number | string | null;
  four_star: number | string | null;
  three_star: number | string | null;
  two_star: number | string | null;
  one_star: number | string | null;
};

const count = (value: unknown): number => {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export const emptyRatingSummary: RatingSummary = {
  reviewCount: 0,
  average: null,
  bars: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, share: 0 })),
};

/**
 * `null` in, `null` out: the block renders nothing rather than "0.0 (0)".
 */
export function summarizeRatings(row: RatingSummaryRow | null | undefined): RatingSummary | null {
  if (!row) return null;

  const counts = [
    count(row.five_star),
    count(row.four_star),
    count(row.three_star),
    count(row.two_star),
    count(row.one_star),
  ];
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total === 0) return emptyRatingSummary;

  const rawAverage =
    typeof row.average_rating === 'string' ? Number(row.average_rating) : row.average_rating;
  // Prefer the database's average, but never publish a number the stars cannot
  // produce: if it is missing or out of range, compute it from the bars.
  const weighted = counts.reduce((sum, n, index) => sum + n * (5 - index), 0) / total;
  const average =
    typeof rawAverage === 'number' &&
    Number.isFinite(rawAverage) &&
    rawAverage >= 1 &&
    rawAverage <= 5
      ? Math.round(rawAverage * 10) / 10
      : Math.round(weighted * 10) / 10;

  return {
    // review_count can disagree with the bars if a reviewer later deleted a
    // review between two reads; the bars are the ones on screen.
    reviewCount: total,
    average,
    bars: counts.map((n, index) => ({
      stars: 5 - index,
      count: n,
      share: n / total,
    })),
  };
}

/**
 * "14 Nov 2026", in the customer's language, from a timestamp the database
 * actually sent. Anything unreadable returns null and the line is dropped —
 * a review is still readable without its date.
 */
export function formatReviewDate(iso: string | null | undefined, locale: string): string | null {
  if (!iso) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(when);
  } catch {
    return null;
  }
}

export type ProductReview = {
  rating: number | null;
  comment: string | null;
  author_label: string | null;
  created_at: string | null;
};

export type ReviewLine = {
  stars: number;
  author: string;
  date: string | null;
  comment: string;
};

/**
 * The review rows worth drawing: a rating between 1 and 5, nothing else.
 */
export function toReviewLines(
  rows: ProductReview[] | null | undefined,
  locale: string,
  fallbackAuthor: string,
): ReviewLine[] {
  if (!rows || rows.length === 0) return [];
  const lines: ReviewLine[] = [];
  for (const row of rows) {
    const stars = count(row.rating);
    if (stars < 1 || stars > 5) continue;
    const comment = (row.comment ?? '').trim();
    if (!comment) continue;
    lines.push({
      stars,
      author: (row.author_label ?? '').trim() || fallbackAuthor,
      date: formatReviewDate(row.created_at, locale),
      comment,
    });
  }
  return lines;
}
