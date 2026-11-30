-- 062e: SOS handover round-3 (CR round-2, PR #76)
--
-- Applies as ONE unit after 062b + 062c + 062d (see docs/database-migrations.md
-- wave-log ordering note — custody writes require the widened 062d CHECK).
--
--   M-duty: no persisted duty state existed — allocator could hand a released
--     task to an OFFLINE rider. Adds rider_duty_state + rider_set_duty (rider
--     app toggle persists here) and filters BOTH allocator passes to on-duty
--     riders. No eligible on-duty rider ⇒ honest in-pool outcome.
--   M-busy: allocator busy-set now counts accepted/arrived_store too (same
--     active set the SOS lookup uses), so an idle rider outranks a busy one.
--   M-custody-hold: riders physically holding goods (picked_up/arrived_customer)
--     are excluded from BOTH allocator passes — no new tasks while holding
--     custody. Paper tasks (assigned/accepted/arrived_store) still fall back
--     to last-resort ranking.
--   M-authz: rider_trigger_sos + rider_set_duty require an active rider role
--     (has_role('rider')) — an authenticated customer can no longer mint
--     urgent SOS tickets (CWE-862).
--   M-custody-report: SOS now reports EVERY custody task the rider holds, not
--     just the newest active one (ticket + response custody_task_ids).

-- 1. rider duty persistence ----------------------------------------------------
create table if not exists public.rider_duty_state (
    rider_id uuid primary key references public.profiles(id) on delete cascade,
    is_on_duty boolean not null default false,
    updated_at timestamptz not null default now()
);

alter table public.rider_duty_state enable row level security;

drop policy if exists rider_duty_state_select_own on public.rider_duty_state;
create policy rider_duty_state_select_own on public.rider_duty_state
    for select to authenticated
    using (rider_id = auth.uid() or public.is_admin());

drop policy if exists rider_duty_state_update_own on public.rider_duty_state;
create policy rider_duty_state_update_own on public.rider_duty_state
    for update to authenticated
    using (rider_id = auth.uid())
    with check (rider_id = auth.uid());

create or replace function public.rider_set_duty(p_on_duty boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_user_id uuid := auth.uid();
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;
    if not public.has_role('rider') then
        raise exception 'Rider role required';
    end if;

    insert into public.rider_duty_state (rider_id, is_on_duty, updated_at)
    values (v_user_id, coalesce(p_on_duty, false), now())
    on conflict (rider_id) do update
        set is_on_duty = excluded.is_on_duty,
            updated_at = now();

    return jsonb_build_object('is_on_duty', coalesce(p_on_duty, false));
end;
$function$;

revoke all on function public.rider_set_duty(boolean) from public, anon;
grant execute on function public.rider_set_duty(boolean) to authenticated;

-- 2. auto_assign_delivery_task v4 — duty + custody + busy fixes ----------------
create or replace function public.auto_assign_delivery_task(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
  v_task public.delivery_tasks%ROWTYPE;
  v_rider uuid;
begin
  select * into v_task from public.delivery_tasks where id = p_task_id for update;
  if not found then
    raise exception 'delivery task % not found', p_task_id;
  end if;
  if v_task.status <> 'unassigned' or v_task.rider_id is not null then
    return jsonb_build_object('assigned', false, 'reason', 'already_assigned');
  end if;

  -- primary: on-duty rider, no SOS exclusion for this task, holding NOTHING
  -- active (paper tasks + custody goods both count as busy)
  select ur.user_id into v_rider
  from public.user_roles ur
  where ur.role = 'rider' and ur.is_active
    and not public.rider_has_overdue_cod(ur.user_id)
    and exists (
      select 1 from public.rider_duty_state ds
      where ds.rider_id = ur.user_id and ds.is_on_duty
    )
    and not exists (
      select 1 from public.rider_sos_events e
      where e.delivery_task_id = v_task.id
        and e.rider_id = ur.user_id
        and e.handover_outcome = 'released_to_pool'
    )
    and not exists (
      select 1 from public.delivery_tasks dt
      where dt.rider_id = ur.user_id
        and dt.status in ('assigned', 'accepted', 'arrived_store', 'picked_up', 'arrived_customer')
    )
  order by (
    select max(rl.recorded_at) from public.rider_locations rl
    where rl.rider_id = ur.user_id and rl.recorded_at >= now() - interval '30 minutes'
  ) desc nulls last
  limit 1;

  -- fallback (last resort): on-duty, custody-free (never load someone already
  -- holding goods), SOS-excluded riders skipped; paper-task holders still
  -- eligible but ranked by active-task count
  if v_rider is null then
    select ur.user_id into v_rider
    from public.user_roles ur
    where ur.role = 'rider' and ur.is_active
      and not public.rider_has_overdue_cod(ur.user_id)
      and exists (
        select 1 from public.rider_duty_state ds
        where ds.rider_id = ur.user_id and ds.is_on_duty
      )
      and not exists (
        select 1 from public.rider_sos_events e
        where e.delivery_task_id = v_task.id
          and e.rider_id = ur.user_id
          and e.handover_outcome = 'released_to_pool'
      )
      and not exists (
        select 1 from public.delivery_tasks dt
        where dt.rider_id = ur.user_id
          and dt.status in ('picked_up', 'arrived_customer')
      )
    order by (
      select count(*) from public.delivery_tasks dt
      where dt.rider_id = ur.user_id
        and dt.status in ('assigned', 'accepted', 'arrived_store', 'picked_up', 'arrived_customer')
    ) asc,
    (
      select max(rl.recorded_at) from public.rider_locations rl
      where rl.rider_id = ur.user_id
    ) desc nulls last
    limit 1;
  end if;

  if v_rider is null then
    return jsonb_build_object('assigned', false, 'reason', 'no_riders_available');
  end if;

  update public.delivery_tasks
  set rider_id = v_rider,
      status = 'assigned',
      assigned_at = now(),
      updated_at = now()
  where id = v_task.id;

  update public.orders
  set status = 'rider_assigned'
  where id = v_task.order_id and status = 'ready_for_pickup';

  perform public.record_audit_log(
    null,
    'system',
    'delivery.auto_assign',
    'delivery_tasks',
    v_task.id,
    jsonb_build_object('rider_id', v_task.rider_id, 'status', v_task.status),
    jsonb_build_object('rider_id', v_rider, 'status', 'assigned'),
    jsonb_build_object('order_id', v_task.order_id)
  );

  return jsonb_build_object('assigned', true, 'rider_id', v_rider, 'task_id', v_task.id);
end;
$function$;

-- 3. rider_trigger_sos v3 — rider-role guard + custody across ALL tasks --------
create or replace function public.rider_trigger_sos(
    p_online boolean default false,
    p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_user_id uuid := auth.uid();
    v_task record;
    v_task_found boolean := false;
    v_pre_pickup boolean := false;
    v_custody_task_ids uuid[] := array[]::uuid[];
    v_order_id uuid;
    v_order_number text;
    v_ticket_id uuid;
    v_ticket_number text;
    v_outcome text;
    v_desc text;
    v_auto jsonb;
    v_backup_assigned boolean := false;
    v_backup_rider uuid;
    v_released_task_id uuid;
    v_custody_retained boolean := false;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;
    -- 062e authz: only riders can mint SOS tickets (customers were able to
    -- create urgent RIDER SOS ALERTs through this definer path — CWE-862)
    if not public.has_role('rider') then
        raise exception 'Rider role required';
    end if;

    -- every task where the rider physically holds goods
    select coalesce(array_agg(id), array[]::uuid[]) into v_custody_task_ids
      from public.delivery_tasks
      where rider_id = v_user_id
        and status in ('picked_up', 'arrived_customer');

    -- lock the rider's newest active task, if any; capture FOUND immediately
    select id, order_id, status
      into v_task
      from public.delivery_tasks
      where rider_id = v_user_id
        and status in ('assigned', 'accepted', 'arrived_store', 'picked_up', 'arrived_customer')
      order by created_at desc
      limit 1
      for update;
    v_task_found := found;
    if v_task_found then
        v_order_id := v_task.order_id;
        v_pre_pickup := v_task.status in ('assigned', 'accepted', 'arrived_store');
    end if;

    v_custody_retained := (v_task_found and not v_pre_pickup)
        or cardinality(v_custody_task_ids) > 0;

    v_ticket_number := 'TKT-SOS-'
        || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    v_desc := 'RIDER SOS ALERT fired at '
        || to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') || ' UTC'
        || '. Online: ' || case when coalesce(p_online, false) then 'yes' else 'no' end
        || case
             when v_task_found and v_pre_pickup then
               '. Active task ' || v_task.id::text || ' (status ' || v_task.status
               || ') released to backup pool; backup rider auto-assignment attempted.'
             when v_task_found then
               '. Active task ' || v_task.id::text || ' (status ' || v_task.status
               || ') has goods in rider custody — NOT released; control room must arrange custody transfer.'
             else '. No active delivery task at SOS time.' end
        || case when cardinality(v_custody_task_ids) > 0 then
               ' . Goods in rider custody: ' || cardinality(v_custody_task_ids)
               || ' task(s): ' || array_to_string(v_custody_task_ids::text[], ', ')
           else '' end
        || coalesce('. Note: ' || left(p_note, 400), '');

    insert into public.support_tickets
        (ticket_number, user_id, order_id, category, subject, description, priority, status)
    values
        (v_ticket_number, v_user_id, v_order_id, 'sos', 'RIDER SOS ALERT', v_desc, 'urgent', 'open')
    returning id into v_ticket_id;

    if v_task_found and v_pre_pickup then
        update public.delivery_tasks
           set rider_id = null,
               status = 'unassigned',
               assigned_at = null,
               picked_up_at = null,
               handover_count = handover_count + 1,
               last_handover_at = now(),
               handover_reason = 'rider_sos',
               updated_at = now()
         where id = v_task.id;

        update public.orders
           set status = 'ready_for_pickup',
               updated_at = now()
         where id = v_task.order_id
           and status in ('rider_assigned', 'picked_up', 'out_for_delivery');

        update public.rider_locations
           set delivery_task_id = null
         where delivery_task_id = v_task.id;

        v_released_task_id := v_task.id;
        v_outcome := 'released_to_pool';
    elsif v_task_found then
        v_outcome := 'custody_with_rider';
    else
        v_outcome := 'none_active';
    end if;

    -- insert the SOS event BEFORE backup assignment: auto_assign v4 excludes
    -- the SOS rider via this row (event-after-assign would hide it)
    insert into public.rider_sos_events
        (rider_id, delivery_task_id, order_id, online, note, handover_outcome, ticket_id)
    values
        (v_user_id,
         case when v_task_found then v_task.id end,
         v_order_id,
         coalesce(p_online, false),
         left(p_note, 400),
         v_outcome,
         v_ticket_id);

    if v_outcome = 'released_to_pool' then
        v_auto := public.auto_assign_delivery_task(v_released_task_id);
        v_backup_assigned := coalesce((v_auto ->> 'assigned')::boolean, false);
        if v_backup_assigned then
            v_backup_rider := (v_auto ->> 'rider_id')::uuid;
        end if;
    end if;

    if v_order_id is not null then
        select order_number into v_order_number
          from public.orders
         where id = v_order_id;
    end if;

    return jsonb_build_object(
        'ticket_number', v_ticket_number,
        'active_task_released', v_task_found and v_pre_pickup,
        'custody_retained', v_custody_retained,
        'released_task_id', v_released_task_id,
        'custody_task_ids', to_jsonb(v_custody_task_ids),
        'order_number', v_order_number,
        'backup_assigned', v_backup_assigned,
        'backup_rider_id', v_backup_rider,
        'handover_outcome', v_outcome
    );
end;
$function$;

revoke all on function public.rider_trigger_sos(boolean, text) from public, anon;
grant execute on function public.rider_trigger_sos(boolean, text) to authenticated;
