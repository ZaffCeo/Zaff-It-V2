/**
 * Live welcome offers — the pure half.
 *
 * The slider still ships its three banner artworks, but which of the three is
 * actually on offer must come from the database: `promo_campaign_codes` lists
 * the live codes and `promo_campaigns` says whether the campaign is open. A
 * code printed on a banner that the database has retired is a promise the app
 * cannot keep.
 *
 * Kept free of React so `node --test` can pin the rule.
 */

/** A slide carrying at least a code. */
export interface WelcomeOfferLike {
  code: string;
}

/**
 * Keep only the slides whose code is in the live list. When the list is empty
 * (backend unconfigured, or the fetch has not landed yet) every slide stays, so
 * a guest or a slow read never hides an offer that might be real.
 */
export function filterWelcomeOffersByCodes<T extends WelcomeOfferLike>(
  offers: readonly T[],
  liveCodes: readonly string[],
): T[] {
  if (liveCodes.length === 0) return [...offers];
  const live = new Set(liveCodes.map((code) => code.trim().toUpperCase()));
  return offers.filter((offer) => live.has(offer.code.trim().toUpperCase()));
}

/**
 * A campaign is showable only while it is active and not past its end date.
 * A missing row means "not live": fail closed.
 */
export function isWelcomeCampaignActive(
  campaign: {
    is_active?: boolean | null;
    ends_at?: string | null;
  } | null,
): boolean {
  if (!campaign || campaign.is_active !== true) return false;
  if (campaign.ends_at) {
    const end = new Date(campaign.ends_at);
    if (Number.isNaN(end.getTime()) || end.getTime() <= Date.now()) return false;
  }
  return true;
}
