/**
 * ZaffCoin — Profit-Funded Rewards Engine (client).
 *
 * The single place the app talks to the funding engine. Every read and write in
 * here goes through a SECURITY DEFINER function in
 * `infrastructure/database/090_zaffcoin_funding_engine.sql`; there is no table
 * access, because the tables are revoked from `authenticated` on purpose.
 *
 * ## The one rule this module exists to express
 *
 * `R = min(C x 0.10, W, F, S)`
 *
 * The app must never compute a discount. It asks `zaffcoin_redemption_quote` and
 * renders what comes back — including *why* the number is smaller than the
 * customer expects. A client that did the arithmetic itself would be a second
 * implementation of the platform's money rules, and the first divergence would be
 * a customer seeing a discount at checkout that the server refuses.
 *
 * ## Why the quote returns four numbers
 *
 * "You have 1,000 coins but this order allows 150" is a support ticket if the app
 * cannot explain it. `limits` is the answer to that question, and the UI shows
 * the binding constraint rather than a bare number.
 */
import { supabase } from '@/core/api/supabase';

/*
 * Types, defaults and the pure helpers live in `zaffcoinPure.ts` — no React, no
 * Supabase, so `node --test` can pin them. This file is the I/O half and holds no
 * rules of its own; re-exporting keeps one import site for screens.
 */
export {
  PAISE_PER_COIN,
  EMPTY_SUMMARY,
  noFundedQuote,
  bindingLimit,
  normaliseQuote,
  parseSummary,
} from '@/core/api/zaffcoinPure';
export type {
  CoinCampaign,
  CoinFunderKind,
  RedemptionLimits,
  RedemptionQuote,
  RedemptionReason,
  ZaffCoinSummary,
} from '@/core/api/zaffcoinPure';

import {
  parseSummary,
  normaliseQuote,
  type RedemptionQuote,
  type ZaffCoinSummary,
} from '@/core/api/zaffcoinPure';

export async function fetchZaffCoinSummary(): Promise<ZaffCoinSummary> {
  const { data, error } = await supabase.rpc('zaffcoin_summary');
  if (error) throw new Error(error.message);
  return parseSummary(data);
}

export async function fetchRedemptionQuote(
  userId: string,
  cartPaise: number,
  couponPaise = 0,
): Promise<RedemptionQuote> {
  const { data, error } = await supabase.rpc('zaffcoin_redemption_quote', {
    p_user_id: userId,
    p_cart_paise: Math.max(0, Math.round(cartPaise)),
    p_coupon_paise: Math.max(0, Math.round(couponPaise)),
  });
  if (error) throw new Error(error.message);
  return normaliseQuote(data);
}


/**
 * Admin: record money into a campaign.
 *
 * Failure here is a real failure — an admin who thinks they funded a campaign and
 * did not is exactly the state this migration exists to make impossible — so the
 * error is thrown rather than swallowed.
 */
export async function recordCampaignFunding(
  campaignId: string,
  committedPaise: number,
  collectedPaise: number,
  reference?: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('zaffcoin_record_funding', {
    p_campaign_id: campaignId,
    p_committed_paise: Math.round(committedPaise),
    p_collected_paise: Math.round(collectedPaise),
    p_reference: reference ?? null,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== 'string') throw new Error('Funding was not recorded');
  return data;
}

/**
 * Admin: open a campaign. The database validates the economics, not this file.
 *
 * Every refusal that matters lives in `zaffcoin_create_campaign`: a reward the
 * budget cannot pay for, a seller campaign with no shop, a window that ends
 * before it starts. Duplicating those checks here would mean two places to keep
 * in step and a client that disagrees with the engine about what is legal — so
 * this wrapper converts units and gets out of the way.
 *
 * `budgetRupees` / `rewardRupees` are rupees because that is what an admin types.
 * The conversion to paise happens once, here, at the boundary.
 */
export async function createCampaign(input: {
  name: string;
  funderKind: 'seller' | 'zaff_campaign' | 'referral' | 'service_recovery';
  budgetRupees: number;
  rewardCoins: number;
  storeId?: string | null;
  maxRewards?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  productIds?: string[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('zaffcoin_create_campaign', {
    p_name: input.name,
    p_funder_kind: input.funderKind,
    p_budget_paise: Math.round(input.budgetRupees * 100),
    p_coins_per_reward: Math.round(input.rewardCoins),
    p_store_id: input.storeId ?? null,
    p_max_rewards: input.maxRewards ?? null,
    p_starts_at: input.startsAt ?? null,
    p_ends_at: input.endsAt ?? null,
    p_product_ids: input.productIds ?? [],
  });
  if (error) throw new Error(messageFor(error.message));
  if (typeof data !== 'string') throw new Error('Campaign was not created');
  return data;
}

/**
 * Turn the engine's exception text into something an admin can act on.
 *
 * The function raises with a `zaffcoin_create_campaign:` prefix, which is right
 * for logs and wrong for a screen. Everything unrecognised passes through whole:
 * an error nobody anticipated is more useful untranslated than swallowed.
 */
function messageFor(raw: string): string {
  const body = raw.split('zaffcoin_create_campaign:').pop()?.trim() ?? raw;
  if (body.includes('admin only')) return 'Only an admin can create campaigns.';
  if (body.includes('need a store')) return 'Seller campaigns need a shop selected.';
  if (body.includes('budget must be positive')) return 'Budget must be more than zero.';
  if (body.includes('reward must be positive')) return 'Reward must be more than zero.';
  if (body.includes('window ends before it starts')) return 'End date is before the start date.';
  if (body.includes('cannot fund even one reward')) {
    return 'That budget cannot pay for a single reward. Raise the budget or lower the reward.';
  }
  return body;
}

/** Admin: what is still owed on a lot. Derived server-side, never cached here. */
export async function fetchLotOutstanding(lotId: string): Promise<{
  collected_paise: number;
  coins_issued: number;
  coins_redeemed: number;
  coins_outstanding: number;
  liability_paise: number;
}> {
  const { data, error } = await supabase.rpc('coin_lot_outstanding', { p_lot_id: lotId });
  if (error) throw new Error(error.message);
  const raw = (data ?? {}) as Record<string, unknown>;
  return {
    collected_paise: num(raw.collected_paise),
    coins_issued: num(raw.coins_issued),
    coins_redeemed: num(raw.coins_redeemed),
    coins_outstanding: num(raw.coins_outstanding),
    liability_paise: num(raw.liability_paise),
  };
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
