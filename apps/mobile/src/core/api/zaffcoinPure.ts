/**
 * The pure half of the ZaffCoin funding client.
 *
 * No React, no Supabase, no `@/` alias — so `node --test` can import it directly
 * and pin the rules that must not drift. `core/api/zaffcoin.ts` is the thin
 * I/O wrapper around this file.
 *
 * ## What belongs here
 *
 * Normalisation and explanation. **Never arithmetic.** The redemption amount is
 * computed by `zaffcoin_redemption_quote` in Postgres; if this module also
 * computed it, the app would hold a second implementation of a money rule and
 * the two would disagree at the worst possible moment — a customer seeing a
 * discount at checkout that the server refuses.
 */

/** 10 coins = ₹1, everywhere. Mirrors the ledger valuation in 025. */
export const PAISE_PER_COIN = 10;

export type CoinFunderKind = 'seller' | 'zaff_campaign' | 'referral' | 'service_recovery';

export type CoinCampaign = {
  id: string;
  name: string;
  funder_kind: CoinFunderKind;
  coins_per_reward: number;
  ends_at: string | null;
  store_id: string | null;
};

export type ZaffCoinSummary = {
  balance_coins: number;
  /** The part of `balance_coins` that a funder has actually paid for. */
  funded_coins: number;
  balance_paise: number;
  funded_paise: number;
  next_expiry_at: string | null;
  /** Coins expiring within 14 days — the number that belongs on the wallet card. */
  expiring_coins: number;
  active_campaigns: CoinCampaign[];
};

/** The four terms of the formula, in coins. The smallest one is the answer. */
export type RedemptionLimits = {
  cart_cap: number;
  wallet: number;
  funded: number;
  safe: number;
};

export type RedemptionReason =
  | 'ok'
  | 'redemption_disabled'
  | 'below_minimum_cart'
  | 'no_funded_coins';

export type RedemptionQuote = {
  coins: number;
  paise: number;
  enabled: boolean;
  reason: RedemptionReason;
  limits: RedemptionLimits;
};

export const EMPTY_SUMMARY: ZaffCoinSummary = {
  balance_coins: 0,
  funded_coins: 0,
  balance_paise: 0,
  funded_paise: 0,
  next_expiry_at: null,
  expiring_coins: 0,
  active_campaigns: [],
};

/**
 * What a failed or unavailable quote renders as.
 *
 * Zero, not a computed fallback. A preview that shows a discount the ledger
 * cannot honour is worse than a preview that shows none.
 */
export const noFundedQuote: RedemptionQuote = {
  coins: 0,
  paise: 0,
  enabled: false,
  reason: 'no_funded_coins',
  limits: { cart_cap: 0, wallet: 0, funded: 0, safe: 0 },
};

export function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function normaliseQuote(data: unknown): RedemptionQuote {
  if (data === null || typeof data !== 'object') return { ...noFundedQuote };

  const raw = data as Record<string, unknown>;
  const limits = (
    raw.limits !== null && typeof raw.limits === 'object' ? raw.limits : {}
  ) as Record<string, unknown>;

  const reason = raw.reason;
  /*
   * An unknown reason is NOT `ok`. Defaulting to success would render a zero
   * discount with a success explanation — the one combination that makes a
   * customer think the coins vanished.
   */
  const safeReason: RedemptionReason =
    reason === 'ok' ||
    reason === 'redemption_disabled' ||
    reason === 'below_minimum_cart' ||
    reason === 'no_funded_coins'
      ? reason
      : 'no_funded_coins';

  return {
    coins: num(raw.coins),
    paise: num(raw.paise),
    enabled: raw.enabled === true,
    reason: safeReason,
    limits: {
      cart_cap: num(limits.cart_cap),
      wallet: num(limits.wallet),
      funded: num(limits.funded),
      safe: num(limits.safe),
    },
  };
}

/**
 * Which term is holding the discount down.
 *
 * This is the difference between a loyalty programme a customer trusts and one
 * they think is broken: they can see that their 1,000 coins are real and that
 * *this order* is capped, rather than concluding the coins vanished.
 */
export function bindingLimit(quote: RedemptionQuote): keyof RedemptionLimits | null {
  // A policy reason is not the customer's balance; there is no term to blame.
  if (quote.reason === 'redemption_disabled' || quote.reason === 'below_minimum_cart') {
    return null;
  }

  const { cart_cap, wallet, funded, safe } = quote.limits;
  const smallest = Math.min(cart_cap, wallet, funded, safe);

  // Nothing is available at all: the funded balance is the honest answer.
  if (smallest <= 0) return 'funded';

  if (smallest === funded) return 'funded';
  if (smallest === safe) return 'safe';
  if (smallest === cart_cap) return 'cart_cap';
  return 'wallet';
}

export function parseSummary(data: unknown): ZaffCoinSummary {
  if (data === null || typeof data !== 'object') return { ...EMPTY_SUMMARY };

  const raw = data as Record<string, unknown>;
  return {
    balance_coins: num(raw.balance_coins),
    funded_coins: num(raw.funded_coins),
    balance_paise: num(raw.balance_paise),
    funded_paise: num(raw.funded_paise),
    next_expiry_at: typeof raw.next_expiry_at === 'string' ? raw.next_expiry_at : null,
    expiring_coins: num(raw.expiring_coins),
    active_campaigns: Array.isArray(raw.active_campaigns)
      ? (raw.active_campaigns as CoinCampaign[]).filter(
          (c) => c !== null && typeof c === 'object' && typeof c.id === 'string',
        )
      : [],
  };
}
