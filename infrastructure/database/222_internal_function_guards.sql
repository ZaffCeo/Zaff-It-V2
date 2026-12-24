-- 222: internal functions check their caller (row 27, 2026-12-22 scan).
--
-- Two halves:
--   1. verify_delivery_otp was granted to every authenticated user and never
--      checked WHO was calling, so anyone who knew an order id could burn its
--      five attempts and lock the delivery code. Now only the assigned rider,
--      an admin, or the service role (the edge function) may attempt, and the
--      direct grant is revoked — the edge function is the only caller.
--   2. finance_ledger_health, seller_payable_paise, wallet_spendable_funded
--      and store_plan_state were granted to authenticated with no in-function
--      check, so any signed-in user could read platform totals or another
--      user's/seller's balances. Each now checks admin / self / owner.
--      compute_cod_risk is revoked to service_role only (its caller is the
--      definer checkout RPC from 215; the app never calls it directly).

create or replace function public.verify_delivery_otp(
    p_order_id uuid,
    p_otp      text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    c          public.shield_config%rowtype;
    v_task     public.delivery_tasks%rowtype;
    v_vault    public.delivery_handover_otps%rowtype;
    v_stored   text;
    v_supplied text;
    v_next     integer;
    v_locked   boolean;
begin
    select * into c from public.shield_config where singleton = true;

    select * into v_task from public.delivery_tasks where order_id = p_order_id for update;
    if not found then
        return jsonb_build_object('ok', false, 'code', 'NO_TASK',
                                  'message', 'No delivery task for this order');
    end if;

    /* Row 27: only the assigned rider (or an admin / the service role via the
     * edge function) may attempt codes against this task. Previously any
     * signed-in user who knew an order id could burn the five attempts and
     * lock a stranger's delivery code. Checked BEFORE any attempt counting. */
    if auth.uid() is not null
       and v_task.rider_id is distinct from auth.uid()
       and not public.is_admin() then
        return jsonb_build_object('ok', false, 'code', 'FORBIDDEN',
                                  'message', 'Only the assigned rider can verify this delivery code');
    end if;

    if v_task.status = 'delivered' then
        return jsonb_build_object('ok', false, 'code', 'ALREADY_DELIVERED',
                                  'message', 'This delivery is already complete');
    end if;

    select * into v_vault from public.delivery_handover_otps where task_id = v_task.id for update;
    if not found then
        return jsonb_build_object('ok', false, 'code', 'NO_OTP',
                                  'message', 'No handover OTP issued for this task yet');
    end if;

    if v_vault.consumed_at is not null then
        return jsonb_build_object('ok', false, 'code', 'OTP_CONSUMED',
                                  'message', 'This OTP has already been used. Ask support to reissue.');
    end if;

    /* TTL is enforced here, not in the client, so a stale app build cannot verify an
     * hour-old code. */
    if v_vault.generated_at < now() - make_interval(mins => coalesce(c.otp_ttl_minutes, 45)) then
        return jsonb_build_object('ok', false, 'code', 'OTP_EXPIRED',
                                  'message', 'This delivery OTP has expired. Ask support to reissue.',
                                  'expired_at', v_vault.generated_at + make_interval(mins => coalesce(c.otp_ttl_minutes, 45)));
    end if;

    if coalesce(v_vault.locked, false) then
        return jsonb_build_object('ok', false, 'code', 'OTP_LOCKED',
                                  'message', 'Too many wrong attempts. Ask support to reassign the task.');
    end if;

    v_stored := coalesce(v_vault.delivery_otp_hash,
                         public.shield_otp_hash(v_task.id, v_vault.delivery_otp));
    v_supplied := public.shield_otp_hash(v_task.id, btrim(coalesce(p_otp, '')));

    if v_supplied is distinct from v_stored then
        v_next := coalesce(v_vault.failed_attempts, 0) + 1;
        v_locked := v_next >= coalesce(c.otp_max_attempts, 5);

        update public.delivery_handover_otps
           set failed_attempts = v_next,
               locked = v_locked,
               updated_at = now()
         where task_id = v_task.id;

        return jsonb_build_object(
            'ok', false,
            'code', case when v_locked then 'OTP_LOCKED' else 'OTP_INVALID' end,
            'message', case when v_locked
                            then 'Too many wrong attempts. Ask support to reassign the task.'
                            else 'Invalid OTP.' end,
            'attempts_remaining', greatest(0, coalesce(c.otp_max_attempts,5) - v_next));
    end if;

    /* Success. Consume the OTP so a replay cannot authorise a second handover, even
     * if the Edge Function is called again with the same code. */
    update public.delivery_handover_otps
       set consumed_at = now(), updated_at = now()
     where task_id = v_task.id;

    return jsonb_build_object('ok', true, 'code', 'OK', 'task_id', v_task.id,
                              'message', 'Handover OTP verified');
end;
$$;

CREATE OR REPLACE FUNCTION public.finance_ledger_health()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $function$
BEGIN
    -- Row 27: platform-wide money totals are admin/service-role only. The
    -- grant to authenticated (146) let any signed-in user read them.
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
    END IF;
    RETURN (
    SELECT jsonb_build_object(
        'captured_payments_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.payments
          WHERE status IN ('captured', 'refund_pending', 'partially_refunded', 'refunded')),
        'ledger_payment_captured_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'payment_captured'),
        'payment_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.payments
          WHERE status IN ('captured', 'refund_pending', 'partially_refunded', 'refunded'))
                       - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'payment_captured'),
        'processed_refunds_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.refunds WHERE status = 'processed'),
        'ledger_refund_paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'refund_paid'),
        'refund_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.refunds WHERE status = 'processed')
                      - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'refund_paid'),
        'payouts_paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts WHERE status = 'paid'),
        'ledger_payout_paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'payout_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts WHERE status = 'paid')
                      - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'verified_cod_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.rider_cod_deposits WHERE status = 'verified'),
        'ledger_cod_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'cod_deposit_verified'),
        'cod_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.rider_cod_deposits WHERE status = 'verified')
                   - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'cod_deposit_verified'),
        'settled_ledger_paise', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger WHERE status = 'settled'),
        'ledger_payouts_against_settled', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'settlement_payout_drift', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger WHERE status = 'settled')
                                 - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'fee_config_bps', (SELECT default_bps FROM public.ops_payment_fee_config WHERE singleton = true),
        'checked_at', now()
    ));
END;
$function$;

CREATE OR REPLACE FUNCTION public.seller_payable_paise(p_merchant_id UUID)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    -- Row 27: 122 granted this to every authenticated user ("admins may open
    -- the diagnostics") with no check — anyone could read any seller's
    -- payable balance. Admins, the service role, and the merchant themselves.
    IF auth.uid() IS NOT NULL
       AND NOT public.is_admin()
       AND NOT EXISTS (SELECT 1 FROM public.merchants m
                        WHERE m.id = p_merchant_id AND m.owner_user_id = auth.uid()) THEN
        RAISE EXCEPTION 'Not authorized for this merchant' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((SELECT SUM(net_amount_paise) FROM public.settlement_ledger
                      WHERE merchant_id = p_merchant_id AND status = 'pending'), 0)::BIGINT;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_spendable_funded(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    -- Row 27: a wallet balance is readable only by its owner (or admin /
    -- service role). 090 granted this to all authenticated users unchecked.
    IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Not authorized for this wallet' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((SELECT SUM(remaining_coins)::INTEGER FROM public.wallet_ledger
                      WHERE user_id = p_user_id
                        AND funding_lot_id IS NOT NULL
                        AND remaining_coins > 0
                        AND (expires_at IS NULL OR expires_at > now())), 0);
END;
$function$;

create or replace function public.store_plan_state(p_store_id UUID)
returns JSONB
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_sub      public.seller_subscriptions%rowtype;
  v_plan     public.subscription_plans%rowtype;
  v_sku_used INTEGER;
  v_plans    JSONB;
  v_trial_used BOOLEAN;
  v_pending  JSONB;
begin
  -- Row 27: the seller screens call this for their OWN store; anyone else
  -- (other merchants, customers) reading a store's plan state is refused.
  if auth.uid() is not null
     and not public.is_admin()
     and not public.is_merchant_owner_of_store(p_store_id) then
    raise exception 'not_your_store' using errcode = '42501';
  end if;

  select * into v_sub from public.seller_plan_now(p_store_id);
  if found then
    select * into v_plan from public.subscription_plans p where p.key = v_sub.plan_key;
  end if;

  select count(*) into v_sku_used from public.store_products sp where sp.store_id = p_store_id;

  select exists (
    select 1 from public.seller_subscriptions ss where ss.store_id = p_store_id and ss.is_trial
  ) into v_trial_used;

  select coalesce(jsonb_agg(jsonb_build_object(
    'key', p.key,
    'name', p.name,
    'tagline', p.tagline,
    'monthly_paise', p.monthly_paise,
    'sku_limit', p.sku_limit,
    'category_limit', p.category_limit,
    'eta_days', p.eta_days,
    'ads_budget_paise', p.ads_budget_paise,
    'sponsored_tiles', p.sponsored_tiles,
    'terms', (
      select coalesce(jsonb_agg(jsonb_build_object('months', t.months, 'price_paise', t.price_paise) order by t.months), '[]'::jsonb)
      from public.subscription_terms t where t.plan_key = p.key
    )
  ) order by p.sort_order), '[]'::jsonb)
  into v_plans
  from public.subscription_plans p
  where p.is_active;

  select jsonb_build_object('plan_key', r.plan_key, 'months', r.term_months, 'status', r.status, 'created_at', r.created_at)
  into v_pending
  from public.seller_plan_requests r
  where r.store_id = p_store_id and r.status = 'requested'
  order by r.created_at desc
  limit 1;

  return jsonb_build_object(
    'store_id', p_store_id,
    'status', case
      when v_sub.id is null then 'free'
      when v_sub.is_trial then 'trialing'
      else 'active'
    end,
    'plan_key', v_sub.plan_key,
    'plan_name', v_plan.name,
    'starts_at', v_sub.starts_at,
    'ends_at', v_sub.ends_at,
    'days_left', case when v_sub.id is null then 0
                      else floor(extract(epoch from (v_sub.ends_at - now())) / 86400)::integer end,
    'is_trial', coalesce(v_sub.is_trial, false),
    'trial_used', v_trial_used,
    'sku_used', v_sku_used,
    'sku_limit', public.seller_sku_limit(p_store_id),
    'commission_bps', public.seller_commission_rate_bps(p_store_id),
    'pending_request', v_pending,
    'plans', v_plans
  );
end;
$$;

-- Grants after the replaces (a CREATE OR REPLACE resets the ACL).
REVOKE ALL ON FUNCTION public.verify_delivery_otp(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_delivery_otp(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.finance_ledger_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_ledger_health() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.seller_payable_paise(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seller_payable_paise(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.wallet_spendable_funded(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_spendable_funded(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.store_plan_state(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_plan_state(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.compute_cod_risk(uuid, uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_cod_risk(uuid, uuid, integer, boolean) TO service_role;
