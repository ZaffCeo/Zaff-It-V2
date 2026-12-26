/**
 * ReUse's final three pieces (migration 253), as pure rules: rent dates, reviews
 * and the seller's reputation. Kept in a subfolder because `core/reuse/` counts
 * its top-level files; each helper mirrors a database constraint.
 */

/* ── final round (migration 253): rental dates, reviews, seller reputation ── */

export const RENT_DAY_OPTIONS = [1, 3, 7, 14, 30] as const;
export const RENT_DAY_MIN = 1;
export const RENT_DAY_MAX = 60;
export const RENT_START_OFFSETS = [0, 1] as const;

/** Today + offset as a local `YYYY-MM-DD` date. */
export function startDateIso(offsetDays: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Add whole days in UTC arithmetic — no DST surprises. */
export function addDaysIso(iso: string, days: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  if (Number.isNaN(d.getTime())) return null;
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

/** Last rental day, inclusive. */
export function rentalEndsOn(startsOnIso: string, days: number): string | null {
  if (!Number.isInteger(days) || days < RENT_DAY_MIN) return null;
  return addDaysIso(startsOnIso, days - 1);
}

/** Day rate × days, mirroring `reuse_accept_offer` (253). 0 when invalid. */
export function rentalTotalPaise(perDayPaise: number, days: number): number {
  if (!Number.isFinite(perDayPaise) || perDayPaise <= 0) return 0;
  if (!Number.isInteger(days) || days < RENT_DAY_MIN || days > RENT_DAY_MAX) return 0;
  return perDayPaise * days;
}

export type RentalProblem = 'rate' | 'days' | 'date' | null;

export function rentalProblem(
  listing: { deal: string; rent_per_day_paise: number | null },
  days: number,
  startsOn: string | null,
): RentalProblem {
  if (listing.deal !== 'rent' || listing.rent_per_day_paise === null) return 'rate';
  if (!Number.isInteger(days) || days < RENT_DAY_MIN || days > RENT_DAY_MAX) return 'days';
  if (!startsOn || addDaysIso(startsOn, 0) === null) return 'date';
  return null;
}

/** Short local date, or the ISO date if formatting fails. */
export function prettyDate(iso: string | null | undefined, language: string): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const locale = language === 'hi' || language === 'mwr' ? 'hi-IN' : 'en-IN';
  try {
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(
      locale,
      { day: 'numeric', month: 'short', timeZone: 'UTC' },
    );
  } catch {
    return iso;
  }
}

/** Fixed review tags — mirrors `reuse_review_tags_allowed` (253). */
export const REVIEW_TAGS = ['on_time', 'as_described', 'polite', 'careful'] as const;
export type ReuseReviewTag = (typeof REVIEW_TAGS)[number];
export const REVIEW_TAG_MAX = 3;
export const REVIEW_RATINGS = [1, 2, 3, 4, 5] as const;
export const REVIEW_BODY_MAX = 300;

export function toggleReviewTag(
  current: readonly ReuseReviewTag[],
  tag: ReuseReviewTag,
): ReuseReviewTag[] {
  if (current.includes(tag)) return current.filter((t) => t !== tag);
  if (current.length >= REVIEW_TAG_MAX) return [...current];
  return [...current, tag];
}

/** Only a released deal can be reviewed, once per side. */
export function canReview(dealStatus: string, alreadyReviewed: boolean): boolean {
  return dealStatus === 'released' && !alreadyReviewed;
}

/** Client copy of the RPC's checks, before a round trip. */
export function validReviewInput(rating: number, tags: readonly string[], body: string): boolean {
  return (
    Number.isInteger(rating) &&
    rating >= 1 &&
    rating <= 5 &&
    tags.length <= REVIEW_TAG_MAX &&
    tags.every((tag) => (REVIEW_TAGS as readonly string[]).includes(tag)) &&
    body.trim().length <= REVIEW_BODY_MAX
  );
}

export type ReviewProblem = 'exists' | 'not_settled' | 'not_yours' | 'invalid' | 'generic';

export function reviewProblem(reason: string | null | undefined): ReviewProblem {
  if (reason === 'exists') return 'exists';
  if (reason === 'not_settled') return 'not_settled';
  if (reason === 'not_yours' || reason === 'not_signed_in' || reason === 'not_found') {
    return 'not_yours';
  }
  if (reason === 'invalid_rating' || reason === 'invalid_tags' || reason === 'invalid_body') {
    return 'invalid';
  }
  return 'generic';
}

export type SellerReview = {
  rating: number;
  tags: string[] | null;
  body: string | null;
  created_at: string;
  reviewer_name: string;
};

export type SellerProfile = {
  found: boolean;
  seller_id?: string;
  name?: string;
  member_since?: string;
  deals_done?: number;
  rating_avg?: number | null;
  review_count?: number;
  recent?: SellerReview[];
};

/** Read `reuse_seller_profile` jsonb defensively: bad shape is "not found". */
export function parseSellerProfile(data: unknown): SellerProfile {
  if (!data || typeof data !== 'object') return { found: false };
  const raw = data as Record<string, unknown>;
  if (raw.found !== true) return { found: false };
  const avg = raw.rating_avg;
  return {
    found: true,
    seller_id: typeof raw.seller_id === 'string' ? raw.seller_id : undefined,
    name: typeof raw.name === 'string' ? raw.name : '',
    member_since: typeof raw.member_since === 'string' ? raw.member_since : undefined,
    deals_done: typeof raw.deals_done === 'number' ? raw.deals_done : 0,
    rating_avg: typeof avg === 'number' ? avg : null,
    review_count: typeof raw.review_count === 'number' ? raw.review_count : 0,
    recent: Array.isArray(raw.recent) ? (raw.recent as SellerReview[]) : [],
  };
}

export function filledStars(avg: number | null | undefined): number {
  if (avg === null || avg === undefined || !Number.isFinite(avg)) return 0;
  return Math.max(0, Math.min(5, Math.round(avg)));
}

export function reviewTagLabel(tag: string, labels: Record<ReuseReviewTag, string>): string {
  return (labels as Record<string, string>)[tag] ?? tag;
}
