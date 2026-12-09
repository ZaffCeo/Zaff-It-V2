-- ============================================================================
-- 084 — ZAFF SHIELD · COD exposure limits and the risk engine
--
-- WHAT WAS MISSING
-- ----------------
-- Grepping for `cod_limit`, `max_cod`, `active_cod`, `risk_score`, `risk_profiles`
-- across the whole repository returns nothing. A brand-new account could place
-- unlimited concurrent COD orders of unlimited value, and no signal of any kind
-- fed a decision. The brief's launch configuration (₹1,500 high-value threshold,
-- 2 simultaneous COD orders) had nowhere to live, and its 0–100 risk scale had
-- nothing to compute.
--
-- DESIGN PRINCIPLES, taken from the brief's §3 and §7 rather than invented
-- ----------------------------------------------------------------------
-- 1. **New customers are not punished.** A fresh account has no history, so it
--    scores Low. Absence of evidence is not evidence of fraud.
-- 2. **A single event cannot cross a threshold.** Every signal contribution is
--    capped, and the total is capped, so one bad night does not lock a customer
--    out of buying food.
-- 3. **Unverified signals are recorded, never scored.** `customer_unreachable`
--    and rider-reported failures create events with weight 0. Only verified,
--    attributable failures move the score.
-- 4. **Every point is traceable.** `shield_risk_decisions` stores the component
--    breakdown, so a decision can be explained to the customer and replayed after
--    the weights are recalibrated.
-- 5. **Admin can always override**, and an override is not a hack — it is a
--    first-class verdict with an audit trail.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. shield_risk_profiles — one row per subject
--
--    Separate profiles for customers, merchants and riders (brief §8). A rider
--    with five failed attempts and a customer with five cancelled orders are
--    different problems and must not share a scoring scale.
-- ---------------------------------------------------------------------------
create table if not exists public.shield_risk_profiles (
    id              uuid primary key default gen_random_uuid(),
    subject_type    text not null check (subject_type in ('customer','merchant','rider')),
    subject_id      uuid not null,
    score           integer not null default 0 check (score between 0 and 100),
    band            text not null default 'low' check (band in ('low','moderate','high','critical')),
    cod_restricted_until timestamptz,
    restriction_reason   text,
    lifetime_cod_orders      integer not null default 0,
    lifetime_cod_delivered   integer not null default 0,
    lifetime_customer_rto    integer not null default 0,
    lifetime_unverified_rto  integer not null default 0,
    last_scored_at  timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    unique (subject_type, subject_id)
);

create index if not exists idx_shield_profiles_subject
    on public.shield_risk_profiles (subject_type, subject_id);
create index if not exists idx_shield_profiles_band
    on public.shield_risk_profiles (band) where band in ('high','critical');

alter table public.shield_risk_profiles enable row level security;

revoke all on public.shield_risk_profiles from anon, authenticated;
grant select on public.shield_risk_profiles to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='shield_risk_profiles'
                    and policyname='shield_risk_profiles_read_scoped') then
    /* A subject may see their own band — they need to know COD is unavailable and
     * why (brief §7), without seeing the scoring breakdown. */
    create policy shield_risk_profiles_read_scoped on public.shield_risk_profiles
      for select to authenticated
      using (public.is_admin()
             or (subject_type = 'customer' and subject_id = auth.uid())
             or (subject_type = 'rider'    and subject_id = auth.uid()));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. shield_fraud_events — append-only weighted signal log
-- ---------------------------------------------------------------------------
create table if not exists public.shield_fraud_events (
    id            uuid primary key default gen_random_uuid(),
    subject_type  text not null check (subject_type in ('customer','merchant','rider')),
    subject_id    uuid not null,
    signal        text not null,
    weight        integer not null,
    verified      boolean not null default false,
    order_id      uuid references public.orders(id) on delete set null,
    rto_event_id  uuid references public.shield_rto_events(id) on delete set null,
    metadata      jsonb not null default '{}'::jsonb,
    -- Signals decay: an event older than the window stops counting, so a customer
    -- is not haunted by one bad month for ever (brief §7 "time-bound").
    counts_until  timestamptz not null default (now() + interval '180 days'),
    created_at    timestamptz not null default now()
);

create index if not exists idx_shield_fraud_events_subject
    on public.shield_fraud_events (subject_type, subject_id, created_at desc);
/* The "active signals" index cannot be partial. Its first version was
 *     create index … where counts_until > now();
 * and PostgreSQL refuses it:
 *     functions in index predicate must be marked IMMUTABLE
 * A partial index predicate may only use immutable expressions, and now() moves.
 * There is no correct partial form of "still inside the decay window", because
 * the set of matching rows changes without any write. `counts_until` is therefore
 * the third key column: a lookup by subject reads only that subject's rows, and
 * the caller's `counts_until > now()` filter stops at the right place in the
 * index instead of scanning the whole subject history. */
drop index if exists public.idx_shield_fraud_events_active;
create index if not exists idx_shield_fraud_events_active
    on public.shield_fraud_events (subject_type, subject_id, counts_until);

/* One signal per (subject, signal, order). A retried webhook or a double-submitted
 * delivery confirmation must not double-charge the score. */
create unique index if not exists uq_shield_fraud_event_dedup
    on public.shield_fraud_events (subject_type, subject_id, signal, order_id)
    where order_id is not null;

alter table public.shield_fraud_events enable row level security;

revoke all on public.shield_fraud_events from anon, authenticated;
grant select on public.shield_fraud_events to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='shield_fraud_events'
                    and policyname='shield_fraud_events_admin_only') then
    /* Staff only, always. The brief §7 forbids exposing detection signals. */
    create policy shield_fraud_events_admin_only on public.shield_fraud_events
      for select to authenticated using (public.is_admin());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. shield_risk_decisions — why an order got its verdict
-- ---------------------------------------------------------------------------
create table if not exists public.shield_risk_decisions (
    id           uuid primary key default gen_random_uuid(),
    order_id     uuid references public.orders(id) on delete cascade,
    subject_type text not null default 'customer',
    subject_id   uuid not null,
    score        integer not null,
    band         text not null check (band in ('low','moderate','high','critical')),
    decision     text not null check (decision in (
                     'allow',            -- normal COD
                     'confirm_required', -- extra confirmation
                     'manual_review',    -- queued for a human
                     'restrict_cod'      -- COD refused, prepaid offered
                 )),
    components   jsonb not null default '[]'::jsonb,
    reasons      text[] not null default '{}',
    decided_by   text not null default 'engine' check (decided_by in ('engine','admin','policy')),
    created_at   timestamptz not null default now()
);

create index if not exists idx_shield_decisions_order
    on public.shield_risk_decisions (order_id, created_at desc);

alter table public.shield_risk_decisions enable row level security;

revoke all on public.shield_risk_decisions from anon, authenticated;
grant select on public.shield_risk_decisions to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='shield_risk_decisions'
                    and policyname='shield_risk_decisions_read_scoped') then
    create policy shield_risk_decisions_read_scoped on public.shield_risk_decisions
      for select to authenticated
      using (public.is_admin()
             or exists (select 1 from public.orders o
                         where o.id = shield_risk_decisions.order_id
                           and o.customer_id = auth.uid()));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Signal weights — configuration, not constants
--
--    Seeded with the brief's illustrative numbers, except where the brief's own
--    fairness rules contradict them (noted inline). Calibration is an operator
--    task against real data; the audit says the numbers are unvalidated.
-- ---------------------------------------------------------------------------
create table if not exists public.shield_signal_weights (
    signal        text primary key,
    weight        integer not null,
    applies_to    text not null default 'customer' check (applies_to in ('customer','merchant','rider')),
    max_count     integer not null default 3 check (max_count between 1 and 50),
    description   text not null,
    updated_at    timestamptz not null default now()
);

insert into public.shield_signal_weights (signal, weight, applies_to, max_count, description) values
    ('cod_delivered',           -20, 'customer', 5,
     'Each previous successful COD delivery. Negative = reduces risk.'),
    ('customer_caused_rto',      20, 'customer', 2,
     'Verified customer-refused or wrong-address RTO. Unreachable never counts.'),
    ('unverified_unreachable',    0, 'customer', 9,
     'Recorded for context, weight 0 by design: a phone that rang out is not proof.'),
    ('high_value_order',         10, 'customer', 1,
     'Order above shield_config.cod_high_value_paise.'),
    ('velocity_exceeded',        15, 'customer', 1,
     'Too many COD orders inside the velocity window.'),
    ('many_active_cod',          10, 'customer', 1,
     'At or above the simultaneous-COD cap.'),
    ('shared_address_failures',  15, 'customer', 1,
     'Address with other customers'' verified failures. Low confidence.'),
    ('new_account_high_value',   10, 'customer', 1,
     'Account younger than 7 days placing a high-value COD order.'),
    ('merchant_stock_failure',   10, 'merchant', 3,
     'Merchant accepted an order it could not fulfil.'),
    ('rider_failed_attempt',     15, 'rider', 3,
     'Rider recorded as not having attempted delivery.'),
    ('rider_cash_shortfall',     25, 'rider', 3,
     'Rider collected less than the authoritative COD amount.')
on conflict (signal) do nothing;

alter table public.shield_signal_weights enable row level security;
revoke all on public.shield_signal_weights from anon, authenticated;
grant select on public.shield_signal_weights to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='shield_signal_weights'
                    and policyname='shield_signal_weights_admin_read') then
    create policy shield_signal_weights_admin_read on public.shield_signal_weights
      for select to authenticated using (public.is_admin());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. band_for_score — one place that maps score to band
-- ---------------------------------------------------------------------------
create or replace function public.shield_band_for_score(p_score integer)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
    c public.shield_config%rowtype;
begin
    select * into c from public.shield_config where singleton = true;
    return case
        when p_score <= coalesce(c.risk_band_low_max, 24)      then 'low'
        when p_score <= coalesce(c.risk_band_moderate_max, 49) then 'moderate'
        when p_score <= coalesce(c.risk_band_high_max, 74)     then 'high'
        else 'critical'
    end;
end;
$$;

revoke all on function public.shield_band_for_score(integer) from public, anon, authenticated;
grant execute on function public.shield_band_for_score(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. compute_cod_risk — the engine
--
--    p_persist=false makes it a dry run, which is what the preview path uses: we
--    must be able to ask "would this be allowed?" without writing a decision row
--    every time a customer opens the payment screen.
-- ---------------------------------------------------------------------------
create or replace function public.compute_cod_risk(
    p_customer_id uuid,
    p_order_id    uuid default null,
    p_order_paise integer default null,
    p_persist     boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    c            public.shield_config%rowtype;
    v_profile    public.shield_risk_profiles%rowtype;
    v_score      integer := 0;
    v_component  jsonb := '[]'::jsonb;
    v_reasons    text[] := '{}';
    v_w          record;
    v_count      integer;
    v_contrib    integer;
    v_band       text;
    v_decision   text;
    v_order_paise integer;
    v_active_cod integer;
    v_recent_cod integer;
    v_acct_age_days integer;
    v_has_profile boolean := false;
begin
    select * into c from public.shield_config where singleton = true;

    select * into v_profile from public.shield_risk_profiles
     where subject_type = 'customer' and subject_id = p_customer_id;
    v_has_profile := found;

    v_order_paise := p_order_paise;

    /* Active COD orders — the exposure the brief caps at 2. */
    select count(*) into v_active_cod
      from public.orders o
     where o.customer_id = p_customer_id
       and lower(o.payment_method) = 'cod'
       and o.status not in ('delivered','cancelled','refunded','refund_pending')
       and (p_order_id is null or o.id <> p_order_id);

    select count(*) into v_recent_cod
      from public.orders o
     where o.customer_id = p_customer_id
       and lower(o.payment_method) = 'cod'
       and o.created_at >= now() - make_interval(hours => coalesce(c.cod_velocity_window_hours, 24))
       and (p_order_id is null or o.id <> p_order_id);

    select coalesce(extract(day from now() - pr.created_at)::int, 0) into v_acct_age_days
      from public.profiles pr where pr.id = p_customer_id;

    /*
     * Each signal contributes weight × occurrences, capped at max_count
     * occurrences, and each signal's total is capped at its own weight × max_count.
     * Deduplication is by the unique index on fraud_events, so a replayed call
     * cannot inflate anything.
     */
    for v_w in
        select w.signal, w.weight, w.max_count
          from public.shield_signal_weights w
         where w.applies_to = 'customer'
         order by w.signal
    loop
        select count(*) into v_count
          from public.shield_fraud_events e
         where e.subject_type = 'customer'
           and e.subject_id = p_customer_id
           and e.signal = v_w.signal
           and e.counts_until > now();

        /* Fall back to live history for the two signals that can be derived without
         * an event row, so a fresh deployment scores correctly before any event has
         * been written. */
        if v_w.signal = 'cod_delivered' and v_count = 0 then
            select count(*) into v_count from public.orders o
             where o.customer_id = p_customer_id
               and lower(o.payment_method) = 'cod' and o.status = 'delivered';
        elsif v_w.signal = 'customer_caused_rto' and v_count = 0 then
            select count(*) into v_count from public.shield_rto_events e
              join public.orders o on o.id = e.order_id
             where o.customer_id = p_customer_id and e.counts_against_customer;
        elsif v_w.signal = 'unverified_unreachable' and v_count = 0 then
            select count(*) into v_count from public.shield_rto_events e
              join public.orders o on o.id = e.order_id
             where o.customer_id = p_customer_id
               and e.responsible_party = 'unverified';
        end if;

        /*
         * These four signals are DERIVED from live state rather than read from the
         * event log. The first draft *assigned* the derived value, which silently
         * discarded a recorded event whenever the live condition was false — an
         * admin-recorded `velocity_exceeded` vanished the moment the rolling window
         * emptied. Found by testing: a customer with a recorded velocity event
         * scored 0 for it.
         *
         * `greatest(recorded, derived)` means a signal can only be added to, never
         * erased. Derived-true still fires without any event row, which is what
         * makes a fresh deployment score correctly.
         */
        if v_w.signal = 'high_value_order' then
            v_count := greatest(v_count,
                case when v_order_paise is not null and v_order_paise > c.cod_high_value_paise
                     then 1 else 0 end);
        elsif v_w.signal = 'velocity_exceeded' then
            v_count := greatest(v_count,
                case when v_recent_cod > c.cod_velocity_max then 1 else 0 end);
        elsif v_w.signal = 'many_active_cod' then
            v_count := greatest(v_count,
                case when v_active_cod >= c.cod_max_active_orders then 1 else 0 end);
        elsif v_w.signal = 'new_account_high_value' then
            /* Only when BOTH are true: a new account alone is not a signal. */
            v_count := greatest(v_count,
                case when v_acct_age_days < 7 and v_order_paise is not null
                      and v_order_paise > c.cod_high_value_paise then 1 else 0 end);
        end if;

        v_count := least(v_count, v_w.max_count);
        if v_count = 0 then
            continue;
        end if;

        v_contrib := v_w.weight * v_count;
        v_score := v_score + v_contrib;
        v_component := v_component || jsonb_build_array(jsonb_build_object(
            'signal', v_w.signal, 'weight', v_w.weight, 'count', v_count,
            'contribution', v_contrib));
        v_reasons := v_reasons || (v_w.signal || ' x' || v_count)::text;
    end loop;

    /* Clamp. A negative total means "better than neutral", which we express as 0 /
     * Low rather than -40, so the band boundaries stay meaningful. */
    v_score := greatest(0, least(100, v_score));
    v_band := public.shield_band_for_score(v_score);

    /*
     * An existing, unexpired restriction outranks the arithmetic. Otherwise a
     * time-bound restriction would be silently lifted the moment a customer's
     * score drifted down, and the brief requires restrictions to be explicit and
     * reviewable, not emergent.
     */
    if v_has_profile and v_profile.cod_restricted_until is not null
       and v_profile.cod_restricted_until > now() then
        v_score := greatest(v_score, coalesce(c.risk_band_high_max, 74) + 1);
        v_band := 'critical';
        v_reasons := v_reasons || 'active_restriction'::text;
    end if;

    v_decision := case v_band
        when 'low'      then 'allow'
        when 'moderate' then 'confirm_required'
        when 'high'     then 'manual_review'
        else 'restrict_cod'
    end;

    /* Hard caps fire regardless of band: the brief's "max 2 simultaneous COD
     * orders" is an exposure limit, not a risk opinion. */
    if c.cod_enforcement and v_active_cod >= c.cod_max_active_orders then
        v_decision := 'restrict_cod';
        v_reasons := v_reasons || 'active_cod_cap'::text;
    end if;
    if c.cod_enforcement and v_recent_cod >= c.cod_velocity_max * 2 then
        v_decision := 'restrict_cod';
        v_reasons := v_reasons || 'velocity_hard_cap'::text;
    end if;

    if p_persist then
        insert into public.shield_risk_decisions
            (order_id, subject_type, subject_id, score, band, decision, components, reasons, decided_by)
        values (p_order_id, 'customer', p_customer_id, v_score, v_band, v_decision,
                v_component, v_reasons, 'engine');

        insert into public.shield_risk_profiles
            (subject_type, subject_id, score, band, last_scored_at, updated_at)
        values ('customer', p_customer_id, v_score, v_band, now(), now())
        on conflict (subject_type, subject_id) do update
            set score = excluded.score,
                band = excluded.band,
                last_scored_at = now(),
                updated_at = now();
    end if;

    return jsonb_build_object(
        'score', v_score,
        'band', v_band,
        'decision', v_decision,
        'components', v_component,
        'reasons', v_reasons,
        'active_cod_orders', v_active_cod,
        'recent_cod_orders', v_recent_cod,
        'account_age_days', v_acct_age_days,
        'cash_allowed', v_decision in ('allow','confirm_required'),
        'persisted', p_persist);
end;
$$;

revoke all on function public.compute_cod_risk(uuid, uuid, integer, boolean)
    from public, anon, authenticated;
grant execute on function public.compute_cod_risk(uuid, uuid, integer, boolean)
    to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Apply a time-bound restriction / lift it
-- ---------------------------------------------------------------------------
create or replace function public.set_cod_restriction(
    p_customer_id uuid,
    p_days        integer default null,
    p_reason      text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_days integer;
    v_until timestamptz;
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode='insufficient_privilege';
    end if;

    select coalesce(p_days, restriction_days) into v_days
      from public.shield_config where singleton = true;

    if v_days is null or v_days <= 0 then
        raise exception 'Restriction length must be positive' using errcode='check_violation';
    end if;
    v_until := now() + make_interval(days => v_days);

    insert into public.shield_risk_profiles
        (subject_type, subject_id, cod_restricted_until, restriction_reason, band, score)
    values ('customer', p_customer_id, v_until, p_reason, 'critical',
            (select risk_band_high_max from public.shield_config where singleton = true))
    on conflict (subject_type, subject_id) do update
        set cod_restricted_until = v_until,
            restriction_reason = p_reason,
            updated_at = now();

    perform public.record_audit_log(
        auth.uid(), 'admin', 'shield.cod_restriction_set', 'profiles', p_customer_id,
        null, jsonb_build_object('until', v_until, 'days', v_days, 'reason', p_reason));

    return jsonb_build_object('ok', true, 'restricted_until', v_until, 'days', v_days);
end;
$$;

create or replace function public.lift_cod_restriction(p_customer_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode='insufficient_privilege';
    end if;

    update public.shield_risk_profiles
       set cod_restricted_until = null,
           restriction_reason = null,
           updated_at = now()
     where subject_type = 'customer' and subject_id = p_customer_id;

    perform public.record_audit_log(
        auth.uid(), 'admin', 'shield.cod_restriction_lifted', 'profiles', p_customer_id,
        null, jsonb_build_object('reason', p_reason));

    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.set_cod_restriction(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.set_cod_restriction(uuid, integer, text) to authenticated;
revoke all on function public.lift_cod_restriction(uuid, text) from public, anon, authenticated;
grant execute on function public.lift_cod_restriction(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Post-RTO scoring hook
--
--    A trigger rather than application code, so the score updates even when a
--    failure is recorded by an admin or a migration. Unverified reasons write an
--    event with weight 0 — visible in the trail, never scored.
-- ---------------------------------------------------------------------------
create or replace function public.trg_shield_score_rto_event()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_customer uuid;
    v_signal text;
    v_weight integer;
begin
    select o.customer_id into v_customer from public.orders o where o.id = new.order_id;
    if v_customer is null then
        return new;
    end if;

    if new.counts_against_customer then
        v_signal := 'customer_caused_rto';
    elsif new.responsible_party = 'unverified' then
        v_signal := 'unverified_unreachable';
    else
        return new;   -- merchant / rider / operational: not this customer's problem
    end if;

    select weight into v_weight from public.shield_signal_weights where signal = v_signal;

    insert into public.shield_fraud_events
        (subject_type, subject_id, signal, weight, verified, order_id, rto_event_id, metadata)
    values ('customer', v_customer, v_signal, coalesce(v_weight, 0),
            new.counts_against_customer, new.order_id, new.id,
            jsonb_build_object('reason', new.reason, 'party', new.responsible_party))
    on conflict do nothing;

    return new;
end;
$$;

drop trigger if exists trg_shield_score_rto on public.shield_rto_events;
create trigger trg_shield_score_rto
    after insert on public.shield_rto_events
    for each row execute function public.trg_shield_score_rto_event();

revoke all on function public.trg_shield_score_rto_event() from public, anon, authenticated;

-- Rider signal: a shortfall is attributed to the rider, not the customer
create or replace function public.trg_shield_score_cod_shortfall()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_weight integer;
begin
    if new.status <> 'shortfall' then
        return new;
    end if;

    select weight into v_weight from public.shield_signal_weights where signal = 'rider_cash_shortfall';

    insert into public.shield_fraud_events
        (subject_type, subject_id, signal, weight, verified, order_id, metadata)
    values ('rider', new.rider_id, 'rider_cash_shortfall', coalesce(v_weight, 25), true,
            new.order_id,
            jsonb_build_object('expected', new.expected_paise,
                               'collected', new.collected_paise,
                               'discrepancy', new.discrepancy_paise))
    on conflict do nothing;

    return new;
end;
$$;

drop trigger if exists trg_shield_score_shortfall on public.shield_cod_collections;
create trigger trg_shield_score_shortfall
    after insert on public.shield_cod_collections
    for each row execute function public.trg_shield_score_cod_shortfall();

revoke all on function public.trg_shield_score_cod_shortfall() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9. Backfill profiles from existing history
-- ---------------------------------------------------------------------------
insert into public.shield_risk_profiles
    (subject_type, subject_id, lifetime_cod_orders, lifetime_cod_delivered, lifetime_customer_rto)
select 'customer', o.customer_id,
       count(*) filter (where lower(o.payment_method) = 'cod'),
       count(*) filter (where lower(o.payment_method) = 'cod' and o.status = 'delivered'),
       (select count(*) from public.shield_rto_events e
          join public.orders o2 on o2.id = e.order_id
         where o2.customer_id = o.customer_id and e.counts_against_customer)
  from public.orders o
 group by o.customer_id
on conflict (subject_type, subject_id) do nothing;
