-- 062c: SOS handover — event-before-assignment ordering fix (follows 062b)
-- DEPLOYMENT ORDER: 062b -> 062c -> 062d -> 062e as ONE unit (see 062b header).
-- 062b called auto_assign_delivery_task BEFORE inserting the rider_sos_events
-- row, so the v3 SOS-rider exclusion could not see this invocation's own
-- event and could hand the released task right back to the SOS rider.
-- Order is now: release -> rider_sos_events insert -> auto_assign.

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
        -- custody honesty (062b M3): goods already with the rider → never
        -- release; only pre-pickup tasks (goods still at the store) do.
        v_pre_pickup := v_task.status in ('assigned', 'accepted', 'arrived_store');
    end if;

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

        -- collapse any active rider stage so the backup assignment can claim it
        update public.orders
           set status = 'ready_for_pickup',
               updated_at = now()
         where id = v_task.order_id
           and status in ('rider_assigned', 'picked_up', 'out_for_delivery');

        -- detach stale rider location pings from the handed-over task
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

    -- insert the SOS event BEFORE backup assignment: auto_assign v3 excludes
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
        -- 062b M2: assign a backup rider in THIS transaction (allocator v3
        -- excludes the SOS rider for this task via the event row above)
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
        'custody_retained', v_task_found and not v_pre_pickup,
        'released_task_id', v_released_task_id,
        'order_number', v_order_number,
        'backup_assigned', v_backup_assigned,
        'backup_rider_id', v_backup_rider,
        'handover_outcome', v_outcome
    );
end;
$function$;

revoke all on function public.rider_trigger_sos(boolean, text) from public, anon;
grant execute on function public.rider_trigger_sos(boolean, text) to authenticated;
