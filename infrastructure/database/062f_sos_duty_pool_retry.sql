-- 062f: SOS handover round-4 (CR round-3, PR #76) — released-task retry
--
-- Gap: when auto_assign returns no_riders_available the task stays unassigned
-- forever — nothing re-runs allocation when an eligible rider later comes on
-- duty (escalation sweep only widens/asks, never assigns). A rider going
-- on-duty is exactly the moment the unassigned pool becomes servicable.
--
-- rider_set_duty v2: after a duty-on upsert, drain the eligible unassigned
-- pool through auto_assign_delivery_task v4 — which already enforces the
-- on-duty filter, custody-holder exclusion, per-task SOS-rider exclusion and
-- busy guards. Loop terminates when the allocator can no longer assign (all
-- riders busy or pool empty).
--
-- Pool eligibility EXCLUDES tasks pending a customer decision (W5 escalation
-- level 2: customer_choice_required = true unless the customer already chose
-- 'wait' to keep waiting). Level 0/1 tasks (nobody asked the customer yet)
-- retry immediately.
--
-- Screen-side (same wave): duty write chain (serialized toggles) + stored
-- duty state loaded on mount (missing row = Offline, matching the allocator).

create or replace function public.rider_set_duty(p_on_duty boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_user_id uuid := auth.uid();
    v_task_id uuid;
    v_auto jsonb;
    v_assigned integer := 0;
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

    -- duty-on: give the fresh on-duty pool a pass over unassigned tasks
    if coalesce(p_on_duty, false) then
        loop
            select id into v_task_id
              from public.delivery_tasks
              where status = 'unassigned'
                and rider_id is null
                and (customer_choice_required is not true or customer_choice = 'wait')
              order by created_at asc
              limit 1;
            exit when v_task_id is null;

            v_auto := public.auto_assign_delivery_task(v_task_id);
            exit when not coalesce((v_auto ->> 'assigned')::boolean, false);
            v_assigned := v_assigned + 1;
        end loop;
    end if;

    return jsonb_build_object('is_on_duty', coalesce(p_on_duty, false), 'assigned_from_pool', v_assigned);
end;
$function$;

revoke all on function public.rider_set_duty(boolean) from public, anon;
grant execute on function public.rider_set_duty(boolean) to authenticated;
