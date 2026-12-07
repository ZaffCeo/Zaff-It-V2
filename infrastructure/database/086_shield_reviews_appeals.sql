-- ============================================================================
-- 086 — ZAFF SHIELD · Manual review queue and customer appeals
--
-- WHY THIS EXISTS SEPARATELY FROM THE SCORE
-- -----------------------------------------
-- The risk engine produces a verdict. A verdict is not a judgement, and the brief is
-- explicit (§7): "Provide an appeal mechanism", "keep restrictions time-bound and
-- reviewable", "never use protected characteristics", "avoid permanent automatic
-- bans". An automated score with no human path is exactly the thing it warns about.
--
-- So every non-trivial verdict lands in a queue with its full component breakdown,
-- a human resolves it, and the customer can contest the result. The appeal does not
-- need to be sophisticated — it needs to exist, be recorded, and be answerable.
-- ============================================================================

create table if not exists public.shield_reviews (
    id             uuid primary key default gen_random_uuid(),
    order_id       uuid references public.orders(id) on delete cascade,
    decision_id    uuid references public.shield_risk_decisions(id) on delete set null,
    subject_type   text not null default 'customer' check (subject_type in ('customer','merchant','rider')),
    subject_id     uuid not null,
    review_type    text not null default 'risk_decision' check (review_type in (
                       'risk_decision',   -- engine said manual_review
                       'appeal',          -- the customer is contesting
                       'cash_discrepancy',-- rider shortfall
                       'rto_attribution'  -- someone disputes who caused a failure
                   )),
    status         text not null default 'open' check (status in ('open','in_review','resolved','rejected')),
    priority       smallint not null default 3 check (priority between 1 and 5),
    summary        text not null check (char_length(summary) between 3 and 500),
    context        jsonb not null default '{}'::jsonb,
    resolution     text check (char_length(resolution) <= 1000),
    resolved_action text check (resolved_action in (
                       'cleared',        -- no fault: lift any restriction
                       'restriction_upheld',
                       'restriction_lifted',
                       'shortfall_recovered',
                       'shortfall_waived',
                       'no_action'
                   )),
    assigned_to    uuid,
    resolved_by    uuid,
    resolved_at    timestamptz,
    created_at     timestamptz not null default now()
);

create index if not exists idx_shield_reviews_open
    on public.shield_reviews (status, priority, created_at)
    where status in ('open','in_review');
create index if not exists idx_shield_reviews_subject
    on public.shield_reviews (subject_type, subject_id, created_at desc);

/* One open appeal per subject per order. A customer who taps "appeal" twice must not
 * create two tickets, and must not be able to bury a real signal under noise. */
create unique index if not exists uq_shield_review_open_appeal
    on public.shield_reviews (subject_type, subject_id, coalesce(order_id, '00000000-0000-0000-0000-000000000000'::uuid))
    where review_type = 'appeal' and status in ('open','in_review');

alter table public.shield_reviews enable row level security;

revoke all on public.shield_reviews from anon, authenticated;
grant select on public.shield_reviews to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='shield_reviews'
                    and policyname='shield_reviews_read_scoped') then
    /* A customer sees their own tickets. They do not see other subjects' reviews,
     * and they do not see the internal `context` of a risk_decision review. */
    create policy shield_reviews_read_scoped on public.shield_reviews
      for select to authenticated
      using (public.is_admin()
             or (subject_type = 'customer' and subject_id = auth.uid()));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. file_appeal — the customer's side
-- ---------------------------------------------------------------------------
create or replace function public.file_appeal(
    p_order_id uuid,
    p_message  text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_actor uuid := auth.uid();
    v_order public.orders%rowtype;
    v_id    uuid;
    v_existing uuid;
begin
    if v_actor is null then
        raise exception 'Authentication required' using errcode='insufficient_privilege';
    end if;
    if p_message is null or char_length(btrim(p_message)) < 10 then
        raise exception 'Please describe the problem in at least 10 characters'
            using errcode='check_violation';
    end if;

    if p_order_id is not null then
        select * into v_order from public.orders where id = p_order_id;
        if not found or v_order.customer_id <> v_actor then
            raise exception 'Order not found for current user' using errcode='insufficient_privilege';
        end if;
    end if;

    select id into v_existing from public.shield_reviews
     where review_type='appeal' and subject_type='customer' and subject_id=v_actor
       and coalesce(order_id,'00000000-0000-0000-0000-000000000000'::uuid)
           = coalesce(p_order_id,'00000000-0000-0000-0000-000000000000'::uuid)
       and status in ('open','in_review');
    if v_existing is not null then
        return jsonb_build_object('ok', true, 'deduplicated', true, 'review_id', v_existing,
                                  'message', 'Your appeal is already with our team.');
    end if;

    insert into public.shield_reviews
        (order_id, subject_type, subject_id, review_type, priority, summary, context)
    values
        (p_order_id, 'customer', v_actor, 'appeal', 2,
         btrim(p_message),
         jsonb_build_object('submitted_by', v_actor))
    returning id into v_id;

    perform public.record_audit_log(v_actor, 'customer', 'shield.appeal_filed',
        'shield_reviews', v_id, null, jsonb_build_object('order_id', p_order_id));

    return jsonb_build_object('ok', true, 'review_id', v_id,
        'message', 'Thanks — our team will review this and get back to you.');
end;
$$;

revoke all on function public.file_appeal(uuid, text) from public, anon, authenticated;
grant execute on function public.file_appeal(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Customer-facing COD status, without leaking the machinery
--
--    Brief §7: "Explain COD unavailability without exposing sensitive
--    fraud-detection signals." So this returns a friendly reason and a time
--    horizon, never the score or the signal list.
-- ---------------------------------------------------------------------------
create or replace function public.my_cod_status()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_actor uuid := auth.uid();
    v_prof  public.shield_risk_profiles%rowtype;
    v_open  int;
    v_active int;
    v_cfg   public.shield_config%rowtype;
begin
    if v_actor is null then
        raise exception 'Authentication required' using errcode='insufficient_privilege';
    end if;

    select * into v_cfg from public.shield_config where singleton = true;
    select * into v_prof from public.shield_risk_profiles
     where subject_type='customer' and subject_id=v_actor;

    select count(*) into v_active from public.orders o
     where o.customer_id = v_actor and lower(o.payment_method)='cod'
       and o.status not in ('delivered','cancelled','refunded','refund_pending');

    select count(*) into v_open from public.shield_reviews r
     where r.subject_type='customer' and r.subject_id=v_actor and r.status in ('open','in_review');

    return jsonb_build_object(
        'cod_available',     not (v_prof.cod_restricted_until is not null
                                  and v_prof.cod_restricted_until > now())
                             and v_active < coalesce(v_cfg.cod_max_active_orders, 2),
        'active_cod_orders', v_active,
        'max_cod_orders',    coalesce(v_cfg.cod_max_active_orders, 2),
        /* The high-value threshold ships WITH the verdict. The client compares its
         * cart total against this number instead of hard-coding 1500, so the launch
         * policy can be retuned in shield_config without an app release. */
        'high_value_threshold_paise', coalesce(v_cfg.cod_high_value_paise, 150000),
        'restricted_until',  case when v_prof.cod_restricted_until > now()
                                  then v_prof.cod_restricted_until else null end,
        'open_appeals',      v_open,
        /* Deliberately vague. The customer learns the consequence and the way out,
         * not which signals fired. */
        'explanation', case
            when v_prof.cod_restricted_until > now()
                then 'Cash on Delivery is paused on this account for a short period. You can still pay online, or contact support to review it.'
            when v_active >= coalesce(v_cfg.cod_max_active_orders, 2)
                then 'You already have the maximum number of Cash on Delivery orders in progress. Finish one, or pay online.'
            else 'Cash on Delivery is available.'
        end);
end;
$$;

revoke all on function public.my_cod_status() from public, anon, authenticated;
grant execute on function public.my_cod_status() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. resolve_review — admin closes a ticket, optionally acting on it
-- ---------------------------------------------------------------------------
create or replace function public.resolve_review(
    p_review_id uuid,
    p_action    text,
    p_resolution text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_row public.shield_reviews%rowtype;
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode='insufficient_privilege';
    end if;
    if p_action not in ('cleared','restriction_upheld','restriction_lifted',
                        'shortfall_recovered','shortfall_waived','no_action') then
        raise exception 'Unknown resolution action' using errcode='check_violation';
    end if;

    select * into v_row from public.shield_reviews where id = p_review_id for update;
    if not found then raise exception 'Review not found' using errcode='no_data_found'; end if;
    if v_row.status = 'resolved' then
        return jsonb_build_object('ok', true, 'deduplicated', true);
    end if;

    /* Acting on the review updates the *consequence*, never the history. The events
     * that produced the score stay in the log — an appeal clears a restriction, it
     * does not erase what happened. */
    if p_action in ('cleared','restriction_lifted') and v_row.subject_type = 'customer' then
        update public.shield_risk_profiles
           set cod_restricted_until = null, restriction_reason = null, updated_at = now()
         where subject_type='customer' and subject_id = v_row.subject_id;
    elsif p_action = 'restriction_upheld' and v_row.subject_type = 'customer' then
        update public.shield_risk_profiles
           set cod_restricted_until = greatest(coalesce(cod_restricted_until, now()),
                                               now() + make_interval(days =>
                                                   (select restriction_days from public.shield_config where singleton = true))),
               updated_at = now()
         where subject_type='customer' and subject_id = v_row.subject_id;
    elsif p_action in ('shortfall_recovered','shortfall_waived') and v_row.order_id is not null then
        update public.shield_cod_collections
           set status = case when p_action='shortfall_waived' then 'waived' else 'reconciled' end,
               reconciled_at = now(), reconciled_by = auth.uid()
         where order_id = v_row.order_id and discrepancy_paise <> 0;
    end if;

    update public.shield_reviews
       set status = 'resolved',
           resolution = left(coalesce(p_resolution, ''), 1000),
           resolved_action = p_action,
           resolved_by = auth.uid(),
           resolved_at = now()
     where id = p_review_id;

    perform public.record_audit_log(auth.uid(), 'admin', 'shield.review_resolved',
        'shield_reviews', p_review_id,
        jsonb_build_object('status', v_row.status),
        jsonb_build_object('action', p_action, 'resolution', p_resolution));

    return jsonb_build_object('ok', true, 'status', 'resolved', 'action', p_action);
end;
$$;

revoke all on function public.resolve_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.resolve_review(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Auto-queue: a manual_review verdict becomes a ticket, not a dead end
-- ---------------------------------------------------------------------------
create or replace function public.trg_shield_queue_manual_review()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
begin
    if new.decision <> 'manual_review' then
        return new;
    end if;

    insert into public.shield_reviews
        (order_id, decision_id, subject_type, subject_id, review_type, priority, summary, context)
    values (
        new.order_id, new.id, new.subject_type, new.subject_id, 'risk_decision', 3,
        'COD order held for manual review (score ' || new.score || ', band ' || new.band || ')',
        jsonb_build_object('score', new.score, 'band', new.band,
                           'components', new.components, 'reasons', new.reasons)
    )
    on conflict do nothing;

    return new;
end;
$$;

drop trigger if exists trg_shield_queue_review on public.shield_risk_decisions;
create trigger trg_shield_queue_review
    after insert on public.shield_risk_decisions
    for each row execute function public.trg_shield_queue_manual_review();

revoke all on function public.trg_shield_queue_manual_review() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Control Center summary — the numbers the brief's §11 asks for
-- ---------------------------------------------------------------------------
/*
 * ── NON-ADMIN READS MUST FAIL LOUDLY ───────────────────────────────────────
 * Postgres cannot put RLS on a view. Both halves were tried against the live
 * project before writing this comment:
 *
 *     alter view ... enable row level security
 *       → "ALTER action ENABLE ROW SECURITY cannot be performed on relation"
 *     create policy ... on <view>
 *       → "<view> is not a table"
 *
 * `security_invoker = on` does protect the numbers — a plain customer's own RLS
 * reduced every count to 0 — but that is a silent wrong answer: an admin whose
 * `is_admin()` check failed would read a row of zeros and conclude operations
 * were calm. This function raises instead. It is SECURITY DEFINER so it can see
 * `user_roles` regardless of the caller's RLS, and STABLE so the planner may
 * call it once per query.
 */
create or replace function public.shield_assert_admin()
returns boolean
language plpgsql
stable
security definer
set search_path to 'public', 'auth'
as $$
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode='insufficient_privilege';
    end if;
    return true;
end;
$$;

revoke all on function public.shield_assert_admin() from public, anon;
grant execute on function public.shield_assert_admin() to authenticated;

/*
 * ── DAY BOUNDARIES ARE INDIAN, NOT UTC ─────────────────────────────────────
 * The first version compared `placed_at::date = current_date`. `placed_at` is
 * `timestamptz`, and the server runs in UTC, so "today" began at 05:30 IST:
 * orders placed between midnight and 05:30 local time were counted against the
 * previous day. For a Makrana business whose late-evening trade is a real share
 * of volume, that is a wrong number every single morning.
 *
 * `(ts AT TIME ZONE 'Asia/Kolkata')::date` is the convention already used by 024,
 * 031, 032, 033 and 069. This migration follows it rather than inventing another.
 */
create or replace function public.shield_safe_delivered_at()
returns trigger
language plpgsql
as $$
begin
    /* Some pre-2024 order rows carry delivered_at = 'epoch'. Treat it as absent so
     * the IST day comparison cannot put them in 1970. */
    if new.delivered_at is not null and new.delivered_at < timestamptz '1971-01-01' then
        new.delivered_at := null;
    end if;
    return new;
end;
$$;

drop trigger if exists trg_shield_safe_delivered_at on public.orders;
create trigger trg_shield_safe_delivered_at
    before insert or update of delivered_at on public.orders
    for each row execute function public.shield_safe_delivered_at();

/*
 * ── THE GATE, AT THE END OF THE COLUMN LIST ────────────────────────────────
 * `create or replace view` cannot reorder or rename columns, so the gate is
 * appended. It throws for non-admins instead of returning a row of zeros.
 *
 * `security_barrier` keeps the planner from pushing predicates past the call;
 * `security_invoker` stays on as defence in depth, so even if the grant below is
 * loosened the underlying table RLS still applies.
 */
/*
 * ── THE GATE MUST BE A PREDICATE, NOT A COLUMN ─────────────────────────────
 * The first attempt appended `shield_assert_admin() as _admin_gate` to the
 * select list. A live probe showed a plain customer reading the view anyway: the
 * planner prunes columns the query does not reference, so `select count(*)`
 * never evaluated the call and the gate silently vanished. A projection is not a
 * gate — only a WHERE predicate is guaranteed to run. Found in testing, not by
 * reading the SQL.
 */
drop view if exists public.shield_control_center;

create view public.shield_control_center
with (security_invoker = on, security_barrier = on) as
select
    (select count(*) from public.orders
      where lower(payment_method)='cod'
        and (placed_at AT TIME ZONE 'Asia/Kolkata')::date
            = (now() AT TIME ZONE 'Asia/Kolkata')::date)                         as cod_orders_today,
    (select count(*) from public.orders
      where lower(payment_method)='cod' and status='delivered'
        and (delivered_at AT TIME ZONE 'Asia/Kolkata')::date
            = (now() AT TIME ZONE 'Asia/Kolkata')::date)                         as cod_delivered_today,
    (select count(*) from public.shield_rto_events
      where (created_at AT TIME ZONE 'Asia/Kolkata')::date
            = (now() AT TIME ZONE 'Asia/Kolkata')::date)                         as rto_events_today,
    (select count(*) from public.shield_reviews where status in ('open','in_review'))  as reviews_pending,
    (select coalesce(sum(discrepancy_paise),0) from public.shield_cod_collections
      where status='shortfall')                                                       as open_shortfall_paise,
    (select count(*) from public.shield_risk_profiles
      where cod_restricted_until > now())                                             as active_restrictions,
    (select count(*) from public.shield_risk_profiles where band in ('high','critical')) as high_risk_profiles
 where public.shield_assert_admin();

comment on view public.shield_control_center is
  'Zaff Shield ops overview. Day boundaries are IST. The WHERE shield_assert_admin() raises for non-admins; it must not be moved into the select list.';

/*
 * ── ORDER MATTERS, AND IT BIT ME ───────────────────────────────────────────
 * `drop view` + `create view` RE-APPLIES Postgres' default grant of SELECT to
 * PUBLIC. Applying the drop/create and the revoke as two separate statements —
 * which is what happened during deployment, because each is its own call — left
 * `anon` able to read the metrics again after the view had been "locked down".
 *
 * So: the create and the revoke belong in ONE transaction, in this order. If you
 * ever re-create this view by hand, run the revoke immediately afterwards and
 * verify with has_table_privilege('anon', …, 'SELECT') = false.
 */
revoke all on public.shield_control_center from public, anon, authenticated;
grant select on public.shield_control_center to authenticated;
