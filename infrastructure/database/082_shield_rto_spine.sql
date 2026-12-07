-- ============================================================================
-- 082 — ZAFF SHIELD · RTO spine and the order timeline
--
-- THE GAP THIS CLOSES
-- -------------------
-- `delivery_tasks.status` has allowed 'failed' since migration 001, and nothing in
-- this repository ever writes it. Grep confirms it: the only 'failed' writes are
-- payment rows, webhook rows and OCR jobs. So an order can be picked up and then
-- never resolve — and, worse for Zaff Shield, *a failed delivery cannot be recorded
-- at all*.
--
-- That makes the entire anti-RTO half of the project unreachable. A risk engine
-- built on top of it would read "no customer-caused RTOs" for every customer for
-- ever and score everyone 0. The failure spine has to come before the score that
-- consumes it; that ordering is the single most important decision in this round.
--
-- DESIGN NOTES
-- ------------
-- * A failed attempt is NOT an RTO. A reschedulable reason records the attempt and
--   returns the task to 'assigned'. Only a final RTO cancels the order.
-- * Attribution is decided by the reason, in one function (`shield_rto_party`), not
--   by whoever fills in the form. "Customer refused" is a customer event;
--   "customer unreachable" is `unverified` and must never be scored as customer
--   fault (brief §6) — a rider who could not get through has not proved anything.
-- * `shield_order_events` is written by a trigger on `orders`, so no code path,
--   present or future, can change a status without leaving a timeline entry.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. shield_config — one row, every business threshold, no constants in code
--
--    The brief's ₹1,500 and 2-order numbers are pilot guesses, so they live here
--    as data. An operator can change them without a deploy, and the audit trail
--    records who did.
-- ---------------------------------------------------------------------------
create table if not exists public.shield_config (
    singleton                     boolean primary key default true check (singleton),

    -- COD exposure (brief §4)
    cod_enforcement               boolean not null default true,
    cod_max_active_orders         integer not null default 2
                                  check (cod_max_active_orders between 1 and 20),
    cod_high_value_paise          integer not null default 150000
                                  check (cod_high_value_paise > 0),
    cod_velocity_window_hours     integer not null default 24
                                  check (cod_velocity_window_hours between 1 and 168),
    cod_velocity_max              integer not null default 3
                                  check (cod_velocity_max >= 1),

    -- Delivery attempts / RTO (brief §6 "reschedule: reasonable second attempt")
    max_delivery_attempts         integer not null default 2
                                  check (max_delivery_attempts between 1 and 5),

    -- Handover OTP (brief §5)
    otp_ttl_minutes               integer not null default 45
                                  check (otp_ttl_minutes between 5 and 240),
    otp_max_attempts              integer not null default 5
                                  check (otp_max_attempts between 3 and 10),

    -- Risk bands (brief §3: 0-24 / 25-49 / 50-74 / 75-100)
    risk_band_low_max             integer not null default 24 check (risk_band_low_max between 0 and 98),
    risk_band_moderate_max        integer not null default 49 check (risk_band_moderate_max between 1 and 99),
    risk_band_high_max            integer not null default 74 check (risk_band_high_max between 2 and 100),

    -- Temporary restrictions (brief §7: time-bound, reviewable)
    restriction_days              integer not null default 14
                                  check (restriction_days between 1 and 180),

    updated_by                    uuid,
    updated_at                    timestamptz not null default now(),

    constraint shield_config_bands_ordered
        check (risk_band_low_max < risk_band_moderate_max
           and risk_band_moderate_max < risk_band_high_max)
);

insert into public.shield_config (singleton) values (true) on conflict (singleton) do nothing;

alter table public.shield_config enable row level security;

/* Readable by staff only. Customers never need the thresholds, and publishing them
 * teaches an attacker exactly where the line is. */
do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'shield_config'
                    and policyname = 'shield_config_admin_read') then
    create policy shield_config_admin_read on public.shield_config
      for select to authenticated using (public.is_admin());
  end if;
end $$;

revoke all on public.shield_config from anon, authenticated;
grant select on public.shield_config to authenticated;   -- admin-only via RLS

create or replace function public.set_shield_config(
    p_cod_enforcement           boolean default null,
    p_cod_max_active_orders     integer default null,
    p_cod_high_value_paise      integer default null,
    p_cod_velocity_max          integer default null,
    p_max_delivery_attempts     integer default null,
    p_otp_ttl_minutes           integer default null,
    p_otp_max_attempts          integer default null,
    p_risk_band_low_max         integer default null,
    p_risk_band_moderate_max    integer default null,
    p_risk_band_high_max        integer default null,
    p_restriction_days          integer default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_old jsonb;
begin
    if not public.is_admin() then
        raise exception 'Admin access required';
    end if;

    select to_jsonb(c) into v_old from public.shield_config c where c.singleton = true;

    update public.shield_config set
        cod_enforcement       = coalesce(p_cod_enforcement, cod_enforcement),
        cod_max_active_orders = coalesce(p_cod_max_active_orders, cod_max_active_orders),
        cod_high_value_paise  = coalesce(p_cod_high_value_paise, cod_high_value_paise),
        cod_velocity_max      = coalesce(p_cod_velocity_max, cod_velocity_max),
        max_delivery_attempts = coalesce(p_max_delivery_attempts, max_delivery_attempts),
        otp_ttl_minutes       = coalesce(p_otp_ttl_minutes, otp_ttl_minutes),
        otp_max_attempts      = coalesce(p_otp_max_attempts, otp_max_attempts),
        risk_band_low_max     = coalesce(p_risk_band_low_max, risk_band_low_max),
        risk_band_moderate_max= coalesce(p_risk_band_moderate_max, risk_band_moderate_max),
        risk_band_high_max    = coalesce(p_risk_band_high_max, risk_band_high_max),
        restriction_days      = coalesce(p_restriction_days, restriction_days),
        updated_by            = auth.uid(),
        updated_at            = now()
    where singleton = true;

    perform public.record_audit_log(
        auth.uid(), 'admin', 'shield.config_updated', 'shield_config', null,
        v_old, (select to_jsonb(c) from public.shield_config c where c.singleton = true)
    );
    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.set_shield_config(boolean,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer)
    from public, anon, authenticated;
grant execute on function public.set_shield_config(boolean,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer)
    to authenticated;   -- admin-checked inside

-- ---------------------------------------------------------------------------
-- 2. shield_order_events — immutable status timeline
--
--    Written by an AFTER trigger on orders. Deliberately SECURITY DEFINER: the
--    trigger must be able to append even when the caller has no INSERT grant on
--    the timeline table, otherwise a status change could be blocked by a *missing*
--    permission, which is the same class of bug as the 081 guard being a no-op.
--
--    It reads the actor from auth.uid(), which comes from the request GUC and is
--    unaffected by the definer switch — so, unlike a role *check*, this is safe
--    under SECURITY DEFINER. (Round 15 lesson: DEFINER breaks role checks, not
--    audit writers.)
-- ---------------------------------------------------------------------------
create table if not exists public.shield_order_events (
    id           bigserial primary key,
    order_id     uuid not null references public.orders(id) on delete cascade,
    from_status  text,
    to_status    text not null,
    actor_id     uuid,
    actor_role   text,
    cause        text,          -- 'customer' | 'merchant' | 'rider' | 'system' | 'admin'
    reason       text,
    metadata     jsonb not null default '{}'::jsonb,
    created_at   timestamptz not null default now()
);

create index if not exists idx_shield_order_events_order
    on public.shield_order_events (order_id, created_at desc);

alter table public.shield_order_events enable row level security;

/* Column-level grant: the customer may read the timeline but not actor ids or
 * metadata, which can carry rider identifiers and internal notes. */
revoke all on public.shield_order_events from anon, authenticated;
grant select (id, order_id, from_status, to_status, actor_role, cause, reason, created_at)
    on public.shield_order_events to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'shield_order_events'
                    and policyname = 'shield_order_events_read_scoped') then
    create policy shield_order_events_read_scoped on public.shield_order_events
      for select to authenticated
      using (
          exists (select 1 from public.orders o
                   where o.id = shield_order_events.order_id
                     and (o.customer_id = auth.uid()
                          or public.is_merchant_owner_of_store(o.store_id)
                          or public.is_rider_for_order(o.id)))
          or public.is_admin()
      );
  end if;
end $$;

create or replace function public.trg_shield_order_timeline()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_cause text;
begin
    if tg_op = 'UPDATE' and new.status is not distinct from old.status then
        return new;
    end if;

    /* Attribute the transition. `auth.uid()` is null for service-role and cron
     * writes, which is not an error — it is the honest answer. */
    v_cause := case
        when auth.uid() is null then 'system'
        when public.is_admin() then 'admin'
        when new.customer_id = auth.uid() then 'customer'
        when exists (select 1 from public.user_roles ur
                      where ur.user_id = auth.uid() and ur.role = 'rider' and ur.is_active) then 'rider'
        when public.is_merchant_owner_of_store(new.store_id) then 'merchant'
        else 'system'
    end;

    insert into public.shield_order_events
        (order_id, from_status, to_status, actor_id, actor_role, cause, reason)
    values (
        new.id,
        case when tg_op = 'UPDATE' then old.status else null end,
        new.status,
        auth.uid(),
        case when public.is_admin() then 'admin' else 'user' end,
        v_cause,
        new.cancellation_reason
    );
    return new;
end;
$$;

drop trigger if exists trg_shield_order_timeline on public.orders;
create trigger trg_shield_order_timeline
    after insert or update of status on public.orders
    for each row execute function public.trg_shield_order_timeline();

revoke all on function public.trg_shield_order_timeline() from public, anon, authenticated;

/* Backfill the existing orders so the timeline is complete from day one, not from
 * the day this migration ran. */
insert into public.shield_order_events (order_id, from_status, to_status, cause, metadata, created_at)
select o.id, null, o.status, 'system',
       jsonb_build_object('backfilled', true), coalesce(o.created_at, now())
  from public.orders o
 where not exists (select 1 from public.shield_order_events e where e.order_id = o.id);

-- ---------------------------------------------------------------------------
-- 3. RTO taxonomy — who is actually responsible
--
--    `shield_rto_party` is the only place this mapping exists. If a new reason is
--    added to the CHECK without adding it here the function returns NULL and the
--    insert fails loudly, rather than silently defaulting to blaming the customer.
-- ---------------------------------------------------------------------------
create or replace function public.shield_rto_party(p_reason text)
returns text
language sql
immutable
as $$
    select case p_reason
        when 'customer_refused'              then 'customer'
        when 'wrong_address'                 then 'customer'
        when 'customer_requested_reschedule' then 'customer'   -- no penalty: not an RTO
        when 'customer_unreachable'          then 'unverified' -- brief §6: unverified
        when 'merchant_stock_unavailable'    then 'merchant'
        when 'merchant_preparation_failure'  then 'merchant'
        when 'rider_failed_to_attempt'       then 'rider'
        when 'vehicle_breakdown'             then 'operational'
        when 'technical_failure'             then 'technical'
        when 'other_verified_operational'    then 'operational'
        else null
    end;
$$;

create or replace function public.shield_rto_is_reschedulable(p_reason text)
returns boolean
language sql
immutable
as $$
    select p_reason in (
        'customer_unreachable',
        'customer_requested_reschedule',
        'vehicle_breakdown',
        'technical_failure'
    );
$$;

create or replace function public.shield_rto_counts_against_customer(p_reason text)
returns boolean
language sql
immutable
as $$
    /* Only a *verified* customer-caused failure counts, and a reschedule request
     * never does. "Unreachable" is deliberately absent: a phone that rang out is
     * not evidence of intent, and the brief says so explicitly. */
    select p_reason in ('customer_refused', 'wrong_address');
$$;

revoke all on function public.shield_rto_party(text) from public, anon, authenticated;
revoke all on function public.shield_rto_is_reschedulable(text) from public, anon, authenticated;
revoke all on function public.shield_rto_counts_against_customer(text) from public, anon, authenticated;
grant execute on function public.shield_rto_party(text) to authenticated;
grant execute on function public.shield_rto_is_reschedulable(text) to authenticated;
grant execute on function public.shield_rto_counts_against_customer(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. shield_rto_events — every failed attempt, attributed and evidenced
-- ---------------------------------------------------------------------------
create table if not exists public.shield_rto_events (
    id                uuid primary key default gen_random_uuid(),
    order_id          uuid not null references public.orders(id) on delete cascade,
    task_id           uuid references public.delivery_tasks(id) on delete set null,
    rider_id          uuid references public.profiles(id) on delete set null,
    attempt_no        integer not null check (attempt_no >= 1),
    reason            text not null check (reason in (
                          'customer_refused',
                          'customer_unreachable',
                          'wrong_address',
                          'customer_requested_reschedule',
                          'merchant_stock_unavailable',
                          'merchant_preparation_failure',
                          'rider_failed_to_attempt',
                          'vehicle_breakdown',
                          'technical_failure',
                          'other_verified_operational'
                      )),
    reason_detail     text check (char_length(reason_detail) <= 500),
    responsible_party text not null check (responsible_party in
                          ('customer','merchant','rider','operational','technical','unverified')),
    is_final          boolean not null default false,
    counts_against_customer boolean not null default false,
    evidence          jsonb not null default '{}'::jsonb,
    recorded_by       uuid,
    recorded_role     text,
    created_at        timestamptz not null default now()
);

create index if not exists idx_shield_rto_order on public.shield_rto_events (order_id, created_at desc);
create index if not exists idx_shield_rto_party on public.shield_rto_events (responsible_party, created_at desc);

/* One final RTO per order. Repeated calls are idempotent at the application layer
 * but this index makes a double-finalise physically impossible. */
create unique index if not exists uq_shield_rto_final_per_order
    on public.shield_rto_events (order_id) where is_final;

alter table public.shield_rto_events enable row level security;

revoke all on public.shield_rto_events from anon, authenticated;
grant select on public.shield_rto_events to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'shield_rto_events'
                    and policyname = 'shield_rto_events_read_staff') then
    /* Staff only. A customer sees the *consequence* through order status and the
     * timeline; they never see the attribution machinery, because the brief §7
     * says not to expose fraud-detection signals. */
    create policy shield_rto_events_read_staff on public.shield_rto_events
      for select to authenticated
      using (
          public.is_admin()
          or exists (select 1 from public.orders o
                      where o.id = shield_rto_events.order_id
                        and public.is_merchant_owner_of_store(o.store_id))
          or shield_rto_events.rider_id = auth.uid()
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. record_delivery_failure — the write path that did not exist
-- ---------------------------------------------------------------------------
create or replace function public.record_delivery_failure(
    p_order_id uuid,
    p_reason   text,
    p_detail   text default null,
    p_evidence jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_actor      uuid := auth.uid();
    v_is_admin   boolean := false;
    v_order      public.orders%rowtype;
    v_task       public.delivery_tasks%rowtype;
    v_reason     text := lower(btrim(coalesce(p_reason, '')));
    v_party      text;
    v_reschedulable boolean;
    v_attempt_no integer;
    v_is_final   boolean;
    v_max        integer;
    v_attempt_no_counted integer;
    v_event_id   uuid;
begin
    if v_actor is null then
        raise exception 'Authentication required' using errcode = 'insufficient_privilege';
    end if;

    begin
        v_is_admin := public.is_admin();
    exception when others then
        v_is_admin := false;
    end;

    v_party := public.shield_rto_party(v_reason);
    if v_party is null then
        raise exception 'Unknown delivery-failure reason: %', coalesce(p_reason, '(null)')
            using errcode = 'check_violation';
    end if;

    select * into v_order from public.orders where id = p_order_id for update;
    if not found then
        raise exception 'Order not found' using errcode = 'no_data_found';
    end if;

    select * into v_task from public.delivery_tasks where order_id = p_order_id for update;
    if not found then
        raise exception 'No delivery task for this order' using errcode = 'no_data_found';
    end if;

    /* A rider may only fail their own task. An admin may record on anyone's behalf
     * — support does this when the rider's phone died mid-route. */
    if not v_is_admin and v_task.rider_id is distinct from v_actor then
        raise exception 'Only the assigned rider can record a delivery failure'
            using errcode = 'insufficient_privilege';
    end if;

    if v_task.status in ('delivered', 'cancelled') then
        raise exception 'Task is already %', v_task.status using errcode = 'check_violation';
    end if;
    if v_order.status = 'cancelled' then
        raise exception 'Order is already cancelled' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.shield_rto_events e where e.order_id = p_order_id and e.is_final) then
        raise exception 'This order already has a final RTO' using errcode = 'unique_violation';
    end if;

    select coalesce(max(attempt_no), 0) + 1 into v_attempt_no
      from public.shield_rto_events where order_id = p_order_id;

    select max_delivery_attempts into v_max from public.shield_config where singleton = true;
    v_max := coalesce(v_max, 2);

    v_reschedulable := public.shield_rto_is_reschedulable(v_reason);

    /*
     * WHEN DOES AN ATTEMPT END THE ORDER?
     *
     *   not reschedulable          → final, always. A refusal is a refusal.
     *   reschedulable, attempts left → retry.
     *   reschedulable, attempts used → final.
     *
     * And a customer-initiated reschedule is final on NEITHER path: it is not a
     * failed attempt at all, it is a request to move the slot. Counting it would
     * let a rider end an order by recording "customer asked to reschedule" twice.
     *
     * THE BUG THIS FIXES, found by running the test rather than by reading it:
     * `v_is_final := (not reschedulable) or attempt_no >= max` finalised a
     * reschedule as soon as it was the second event, so the comment above it
     * ("a customer who simply asked to reschedule never consumes the last
     * attempt") was a lie the code did not tell. The third attempt then failed
     * with "Order is already cancelled", which is how a fairness bug surfaces —
     * as a crash, after the wrong decision has already been written.
     *
     * `customer_requested_reschedule` is therefore excluded from the attempt count
     * as well as from finality, so the cap measures genuine failed attempts.
     */
    if v_reason = 'customer_requested_reschedule' then
        v_is_final := false;
    else
        select count(*) into v_attempt_no_counted
          from public.shield_rto_events
         where order_id = p_order_id
           and reason <> 'customer_requested_reschedule';
        v_attempt_no_counted := v_attempt_no_counted + 1;
        v_is_final := (not v_reschedulable) or v_attempt_no_counted >= v_max;
    end if;

    insert into public.shield_rto_events (
        order_id, task_id, rider_id, attempt_no, reason, reason_detail,
        responsible_party, is_final, counts_against_customer, evidence, recorded_by, recorded_role
    ) values (
        p_order_id, v_task.id, v_task.rider_id, v_attempt_no, v_reason,
        nullif(btrim(coalesce(p_detail, '')), ''),
        v_party, v_is_final, public.shield_rto_counts_against_customer(v_reason),
        coalesce(p_evidence, '{}'::jsonb), v_actor,
        case when v_is_admin then 'admin' else 'rider' end
    ) returning id into v_event_id;

    if v_is_final then
        update public.delivery_tasks
           set status = 'failed', updated_at = now()
         where id = v_task.id;

        update public.orders
           set status = 'cancelled',
               cancellation_reason = 'rto:' || v_reason,
               cancelled_at = now(),
               cancelled_by = case when v_is_admin then v_actor else null end,
               updated_at = now()
         where id = p_order_id;
    else
        /* Re-arm the same task: delivery_tasks.order_id is UNIQUE, so a retry
         * cannot be a second task row. The failed attempt lives in
         * shield_rto_events, which is why the task status is safe to reset. */
        update public.delivery_tasks
           set status = 'assigned', updated_at = now()
         where id = v_task.id;
    end if;

    perform public.record_audit_log(
        v_actor,
        case when v_is_admin then 'admin' else 'rider' end,
        'shield.delivery_failure_recorded',
        'orders',
        p_order_id,
        jsonb_build_object('delivery_status', v_task.status, 'order_status', v_order.status),
        jsonb_build_object('reason', v_reason, 'party', v_party, 'final', v_is_final, 'attempt', v_attempt_no),
        jsonb_build_object('rto_event_id', v_event_id)
    );

    return jsonb_build_object(
        'ok', true,
        'event_id', v_event_id,
        'attempt_no', v_attempt_no,
        'reason', v_reason,
        'responsible_party', v_party,
        'is_final', v_is_final,
        'counts_against_customer', public.shield_rto_counts_against_customer(v_reason),
        'order_status', case when v_is_final then 'cancelled' else v_order.status end,
        'will_retry', not v_is_final
    );
end;
$$;

revoke all on function public.record_delivery_failure(uuid, text, text, jsonb)
    from public, anon, authenticated;
grant execute on function public.record_delivery_failure(uuid, text, text, jsonb)
    to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Analytics — the numbers the Control Center will read
-- ---------------------------------------------------------------------------
create or replace view public.shield_rto_summary
with (security_invoker = on) as
select
    e.responsible_party,
    e.reason,
    count(*)                                              as events,
    count(*) filter (where e.is_final)                    as final_rto,
    count(*) filter (where not e.is_final)                as retried_attempts,
    count(*) filter (where e.counts_against_customer)      as customer_fault,
    round(avg(e.attempt_no)::numeric, 2)                  as avg_attempt,
    max(e.created_at)                                     as last_seen
  from public.shield_rto_events e
 where e.created_at >= now() - interval '90 days'
 group by e.responsible_party, e.reason
 order by final_rto desc, events desc;

comment on view public.shield_rto_summary is
  'RTO root cause, 90-day window. customer_fault counts only verified customer-refused / wrong-address — never "unreachable".';

/*
 * `from public` is load-bearing. Postgres grants SELECT on a new view/table to
 * PUBLIC, and `grant … to authenticated` only ADDS — it never removes that
 * default. Revoking from anon/authenticated alone leaves anon able to read this
 * (proved against the live project: has_table_privilege('anon', …, 'SELECT')
 * returned true for three Shield views). Policy rule BND-11.
 */
revoke all on public.shield_rto_summary from public, anon, authenticated;
grant select on public.shield_rto_summary to authenticated;
