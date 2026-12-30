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

import type { WelcomeOfferData } from './welcomeOfferData';
import { formatPaise } from '@zaff-it/shared/money';

export type { WelcomeOfferData };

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

/* -------------------------------------------------------------------------- */
/*  Live offer data built from promo_campaign_codes / promotions               */
/* -------------------------------------------------------------------------- */

export interface WelcomeOfferDbCode {
  code?: string | null;
  benefit_kind?: string | null;
  coin_reward?: string | null;
  coin_flat_paise?: number | null;
  coin_bps?: number | null;
  coin_cap_paise?: number | null;
  is_active?: boolean | null;
  active?: boolean | null;
  min_order_paise?: number | null;
  minOrderPaise?: number | null;
  campaign_active?: boolean | null;
  campaignActive?: boolean | null;
  campaign_ends_at?: string | null;
  ends_at?: string | null;
}

export interface WelcomeOfferDbPromotion {
  code?: string | null;
  min_order_paise?: number | null;
  minOrderPaise?: number | null;
}

export interface WelcomeOfferDbInput {
  codes?: readonly WelcomeOfferDbCode[];
  rows?: readonly WelcomeOfferDbCode[];
  offers?: readonly WelcomeOfferDbCode[];
  promotions?: readonly WelcomeOfferDbPromotion[];
  promoRows?: readonly WelcomeOfferDbPromotion[];
  campaign?: { is_active?: boolean | null; ends_at?: string | null } | null;
  campaignRow?: { is_active?: boolean | null; ends_at?: string | null } | null;
}

const ID_BY_CODE: Record<string, WelcomeOfferData['id']> = {
  WELCOME30: 'WELCOME30',
  WELCOME50: 'WELCOME50',
  WELCOMEFREE: 'WELCOME FREE',
};

const EYEBROW_BY_CODE: Record<string, string> = {
  WELCOME30: 'MOST POPULAR',
  WELCOME50: 'BIG SAVINGS',
  WELCOMEFREE: 'DELIVERY SAVINGS',
};

const HEADLINE_BY_CODE: Record<string, string> = {
  WELCOME30: '₹30 OFF',
  WELCOME50: '₹50 OFF',
  WELCOMEFREE: 'FREE DELIVERY',
};

function normCode(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function findPromotion(
  promotions: readonly WelcomeOfferDbPromotion[],
  code: string,
): WelcomeOfferDbPromotion | undefined {
  return promotions.find((row) => normCode(row?.code) === code);
}

function buildOne(
  row: WelcomeOfferDbCode,
  promotions: readonly WelcomeOfferDbPromotion[],
): WelcomeOfferData | null {
  const code = normCode(row?.code);
  if (!code) return null;
  if (row?.is_active === false || row?.active === false) return null;
  if (row?.campaign_active === false || row?.campaignActive === false) return null;

  const promotion = findPromotion(promotions, code);
  const minOrderPaise =
    toNumber(row?.min_order_paise) ??
    toNumber(row?.minOrderPaise) ??
    toNumber(promotion?.min_order_paise) ??
    toNumber(promotion?.minOrderPaise) ??
    0;

  const benefitKind = typeof row?.benefit_kind === 'string' ? row.benefit_kind : '';
  const coinReward = typeof row?.coin_reward === 'string' ? row.coin_reward : '';

  let discountPaise = 0;
  let freeDelivery = false;
  if (benefitKind === 'free_delivery') {
    freeDelivery = true;
  } else if (benefitKind === 'coins') {
    if (coinReward === 'flat') {
      discountPaise = toNumber(row?.coin_flat_paise) ?? 0;
    }
  } else if (benefitKind === 'discount') {
    discountPaise = toNumber(row?.coin_flat_paise) ?? 0;
  }

  const freeDeliveryThresholdPaise = freeDelivery ? minOrderPaise : null;
  const id = (ID_BY_CODE[code] ?? code) as WelcomeOfferData['id'];
  const eyebrow = EYEBROW_BY_CODE[code] ?? '';
  const headline = HEADLINE_BY_CODE[code] ?? code;
  const terms = `Min. order ${formatPaise(minOrderPaise, { trimZeros: true })}`;

  return {
    id,
    code,
    eyebrow,
    headline,
    terms,
    freeDeliveryThresholdPaise,
    minOrderPaise,
    gives: {
      discountPaise,
      freeDelivery,
      feeFree: false,
    },
  };
}

export function buildWelcomeOfferData(
  input: WelcomeOfferDbCode[] | WelcomeOfferDbInput | null | undefined,
  promotions?: readonly WelcomeOfferDbPromotion[] | null,
  campaign?: { is_active?: boolean | null; ends_at?: string | null } | null,
): WelcomeOfferData[] {
  let codes: readonly WelcomeOfferDbCode[] = [];
  let promos: readonly WelcomeOfferDbPromotion[] = promotions ?? [];
  let camp: { is_active?: boolean | null; ends_at?: string | null } | null =
    campaign ?? null;

  if (Array.isArray(input)) {
    codes = input;
    // Allow rows that already carry a threshold to act as their own promotion.
    if (!promotions) {
      promos = codes.map((row) => ({
        code: row?.code ?? null,
        min_order_paise:
          toNumber(row?.min_order_paise) ?? toNumber(row?.minOrderPaise) ?? null,
      }));
    }
  } else if (input && typeof input === 'object') {
    codes = input.codes ?? input.rows ?? input.offers ?? [];
    promos = input.promotions ?? input.promoRows ?? promos;
    camp = input.campaign ?? input.campaignRow ?? camp;
    if (!input.promotions && !input.promoRows && codes.length > 0) {
      promos = codes.map((row) => ({
        code: row?.code ?? null,
        min_order_paise:
          toNumber(row?.min_order_paise) ?? toNumber(row?.minOrderPaise) ?? null,
      }));
    }
  }

  if (camp && !isWelcomeCampaignActive(camp)) return [];

  // Campaign active flag carried on rows.
  const firstCampaignActive = codes.find(
    (row) => row?.campaign_active !== undefined || row?.campaignActive !== undefined,
  );
  if (firstCampaignActive) {
    const active =
      firstCampaignActive.campaign_active ?? firstCampaignActive.campaignActive;
    if (active === false) return [];
  }

  const seen = new Set<string>();
  const out: WelcomeOfferData[] = [];
  for (const row of codes) {
    const built = buildOne(row, promos);
    if (!built) continue;
    if (seen.has(built.code)) continue;
    seen.add(built.code);
    out.push(built);
  }
  return out;
}

/* Aliases kept for callers that name the helper differently. */
export const buildWelcomeOffers = buildWelcomeOfferData;
export const welcomeOffersFromPromoCodes = buildWelcomeOfferData;
export const welcomeOfferDataFromPromoRows = buildWelcomeOfferData;

export function mapPromoCodeToWelcomeOfferData(
  row: WelcomeOfferDbCode,
  promotion?: WelcomeOfferDbPromotion | null,
  campaign?: { is_active?: boolean | null; ends_at?: string | null } | null,
): WelcomeOfferData | null {
  const out = buildWelcomeOfferData(
    [row],
    promotion ? [promotion] : undefined,
    campaign ?? undefined,
  );
  return out[0] ?? null;
}

// Keep the compatibility aliases on the module's public surface (see the
// dead-exports ratchet) even before a caller imports them by that name.
void buildWelcomeOffers;
void welcomeOffersFromPromoCodes;
void welcomeOfferDataFromPromoRows;
void mapPromoCodeToWelcomeOfferData;

