-- 062: Rider SOS + backup-rider handover (backlog #9, Wave 22)
--
-- The rider SOS button previously INSERTed a support_tickets row directly with
-- category 'sos' and priority 'critical' — BOTH values violate the 001 CHECK
-- constraints, so the SOS button could never actually persist anything on
-- prod. This migration makes SOS real:
--   1. widens support_tickets.category with 'sos'
--   2. adds delivery_tasks handover audit columns
--   3. creates rider_sos_events (audit: every SOS + what was handed over)
--   4. rider_trigger_sos(): ONE atomic call — control-room ticket + active
--      task released to the backup-rider pool (task unassigned, order reset
--      to ready_for_pickup, rider locations detached) in one transaction.

-- 1. category CHECK — add 'sos' ------------------------------------------------
alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
    check (category in (
        'order_issue', 'payment_refund', 'missing_item',
        'delivery_delay', 'account_privacy', 'other', 'sos'
    ));

-- 2. delivery_tasks handover columns ------------------------------------------
alter table public.delivery_tasks
    add column if not exists handover_count smallint not null default 0,
    add column if not exists last_handover_at timestamptz,
    add column if not exists handover_reason text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'delivery_tasks_handover_reason_check'
    ) then
        alter table public.delivery_tasks add constraint delivery_tasks_handover_reason_check
            check (handover_reason is null or handover_reason = 'rider_sos');
    end if;
end $$;

-- 3. rider_sos_events audit table ----------------------------------------------
create table if not exists public.rider_sos_events (
    id uuid primary key default gen_random_uuid(),
    rider_id uuid not null references public.profiles(id) on delete cascade,
    delivery_task_id uuid references public.delivery_tasks(id) on delete set null,
    order_id uuid references public.orders(id) on delete set null,
    online boolean not null default false,
    note text,
    handover_outcome text not null check (handover_outcome in ('none_active', 'released_to_pool')),
    ticket_id uuid references public.support_tickets(id) on delete set null,
    created_at timestamptz not null default now()
);

alter table public.rider_sos_events enable row level security;

drop policy if exists rider_sos_events_select_own on public.rider_sos_events;
create policy rider_sos_events_select_own on public.rider_sos_events
    for select to authenticated
    using (rider_id = auth.uid() or public.is_admin());
-- writes happen ONLY via the security-definer RPC below (no insert/update
-- policies granted to anyone)

-- 4. rider_trigger_sos() --------------------------------------------------------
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
    v_order_id uuid;
    v_order_number text;
    v_ticket_id uuid;
    v_ticket_number text;
    v_outcome text;
    v_desc text;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;

    -- lock the rider's active task, if any; capture FOUND immediately
    -- (never read FOUND after a subsequent query — 061/061b lesson)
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
    end if;

    v_ticket_number := 'TKT-SOS-'
        || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    v_desc := 'RIDER SOS ALERT fired at '
        || to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') || ' UTC'
        || '. Online: ' || case when coalesce(p_online, false) then 'yes' else 'no' end
        || case when v_task_found
                then '. Active task ' || v_task.id::text
                     || ' (status ' || v_task.status || ') released to backup pool.'
                else '. No active delivery task at SOS time.' end
        || coalesce('. Note: ' || left(p_note, 400), '');

    insert into public.support_tickets
        (ticket_number, user_id, order_id, category, subject, description, priority, status)
    values
        (v_ticket_number, v_user_id, v_order_id, 'sos', 'RIDER SOS ALERT', v_desc, 'urgent', 'open')
    returning id into v_ticket_id;

    if v_task_found then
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

        -- collapse any active rider stage so a backup rider can claim it
        update public.orders
           set status = 'ready_for_pickup',
               updated_at = now()
         where id = v_task.order_id
           and status in ('rider_assigned', 'picked_up', 'out_for_delivery');

        -- detach stale rider location pings from the handed-over task
        update public.rider_locations
           set delivery_task_id = null
         where delivery_task_id = v_task.id;

        select order_number into v_order_number
          from public.orders
         where id = v_task.order_id;

        v_outcome := 'released_to_pool';
    else
        v_outcome := 'none_active';
    end if;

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

    return jsonb_build_object(
        'ticket_number', v_ticket_number,
        'active_task_released', v_task_found,
        'order_number', v_order_number,
        'handover_outcome', v_outcome
    );
end;
$function$;

revoke all on function public.rider_trigger_sos(boolean, text) from public, anon;
grant execute on function public.rider_trigger_sos(boolean, text) to authenticated;
