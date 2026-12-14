-- ============================================================================
-- 128. COINS EXPIRE SILENTLY — THE WALLET SHOULD SAY SO FIRST
-- ============================================================================
--
-- ── THE BUG THIS FIXES ──────────────────────────────────────────────────────
-- `025_w6_wallet_rules.sql` (R3) gives every earn/bonus credit a 90-day life
-- (180 for refunds), and `expire_wallet_credits()` runs at 00:10 IST zeroing
-- whatever has passed. Nothing in the app ever mentions it. `get_z_coin_summary()`
-- returns a balance, a lifetime total and a redeemed total — three numbers that all
-- look stable right up to the morning a customer discovers a hundred coins gone.
--
-- That is the worst shape a money rule can have: correct in the database,
-- invisible in the product. Coins are printed next to rupees all over the app, and
-- value that disappears without warning reads as theft, not as a policy.
--
-- ── WHAT THIS ADDS ──────────────────────────────────────────────────────────
-- Three fields, added to the existing summary rather than a second RPC:
--
--   expiring_7d     coins whose expiry falls in the next week
--   expiring_30d    coins whose expiry falls in the next month (INCLUDES the 7-day
--                   ones — it is a window, not a bucket, so the two can never be
--                   added together by accident on a screen)
--   next_expiry_at  the soonest expiry among spendable credits, or NULL
--
-- The counts walk `remaining_coins`, not `coins`: coins already spent or already
-- expired are not a warning to give. `expires_at > now()` excludes the rows the
-- nightly sweep is about to zero, so the number never counts a coin twice.
--
-- ── WHAT THIS DOES NOT DO ───────────────────────────────────────────────────
-- No expiry policy changes. No new table. No client-side arithmetic beyond turning
-- coins into a date: the numbers are computed here, by the same SQL that decides
-- what is spendable.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_z_coin_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_balance integer;
  v_lifetime integer;
  v_redeemed integer;
  v_expiring_7d integer;
  v_expiring_30d integer;
  v_next_expiry timestamptz;
BEGIN
  if v_user is null then
    raise exception 'get_z_coin_summary: authentication required';
  end if;

  -- Spendable balance (mirrors wallet_spendable: FIFO-expiry aware).
  select coalesce(sum(remaining_coins), 0)::integer into v_balance
  from public.wallet_ledger
  where user_id = v_user
    and source_type in ('earn', 'bonus', 'refund', 'topup')
    and (expires_at is null or expires_at > now());

  -- Lifetime EARNED drives tiers (redeeming must never demote a tier).
  select coalesce(sum(coins), 0)::integer into v_lifetime
  from public.wallet_ledger
  where user_id = v_user and coins > 0;

  select coalesce(sum(-coins), 0)::integer into v_redeemed
  from public.wallet_ledger
  where user_id = v_user and coins < 0;

  /*
   * Expiry, counted from what can still be spent. A single query with FILTER so
   * both windows and the soonest date are read from one snapshot — three separate
   * SELECTs could disagree with each other under concurrent redemption, and a
   * screen that says "120 expiring" above a balance of 100 is worse than silence.
   */
  select
    coalesce(sum(remaining_coins) filter (
      where expires_at <= now() + interval '7 days'
    ), 0)::integer,
    coalesce(sum(remaining_coins) filter (
      where expires_at <= now() + interval '30 days'
    ), 0)::integer,
    min(expires_at)
  into v_expiring_7d, v_expiring_30d, v_next_expiry
  from public.wallet_ledger
  where user_id = v_user
    and source_type in ('earn', 'bonus', 'refund', 'topup')
    and remaining_coins > 0
    and expires_at is not null
    and expires_at > now();

  return jsonb_build_object(
    'balance', v_balance,
    'lifetime_earned', v_lifetime,
    'redeemed_total', v_redeemed,
    'expiring_7d', v_expiring_7d,
    'expiring_30d', v_expiring_30d,
    'next_expiry_at', v_next_expiry
  );
end;
$function$;

COMMENT ON FUNCTION public.get_z_coin_summary() IS
  'Spendable balance, lifetime earned, redeemed, and what is about to expire (7d/30d windows + soonest expiry). Security definer, auth.uid()-scoped.';
