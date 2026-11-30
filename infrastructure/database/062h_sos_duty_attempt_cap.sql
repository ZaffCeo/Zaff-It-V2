-- 062h: SOS handover round-6 (CR round-5, PR #76) — attempt cap
--
-- 062g bounded only SUCCESSFUL assignments (v_assigned >= 25). When allocation
-- keeps failing (riders hold goods etc.), the loop still walked the entire
-- pool — a large backlog made the duty toggle expensive or timed it out,
-- rolling back the duty change itself.
--
-- rider_set_duty v4: attempt limit alongside the success limit (50 attempts);
-- continuation after an unsuccessful attempt kept (062g semantics unchanged).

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
    v_attempts integer := 0;
    v_attempted uuid[] := array[]::uuid[];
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

    -- duty-on: bounded pass — attempt cap AND success cap
    if coalesce(p_on_duty, false) then
        loop
            exit when v_assigned >= 25 or v_attempts >= 50;

            select id into v_task_id
              from public.delivery_tasks
              where status = 'unassigned'
                and rider_id is null
                and (customer_choice_required is not true or customer_choice = 'wait')
                and not (id = any(v_attempted))
              order by created_at asc
              limit 1;
            exit when v_task_id is null;

            v_attempted := array_append(v_attempted, v_task_id);
            v_attempts := v_attempts + 1;
            v_auto := public.auto_assign_delivery_task(v_task_id);
            if coalesce((v_auto ->> 'assigned')::boolean, false) then
                v_assigned := v_assigned + 1;
            end if;
        end loop;
    end if;

    return jsonb_build_object('is_on_duty', coalesce(p_on_duty, false), 'assigned_from_pool', v_assigned);
end;
$function$;

revoke all on function public.rider_set_duty(boolean) from public, anon;
grant execute on function public.rider_set_duty(boolean) to authenticated;
