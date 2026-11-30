-- 063e: atomic dispatch-pair claiming (CR round-3, PR #81)
--
-- claim_dispatch_pairs: conditional per-pair claim used by notify-sweep v5
-- BEFORE any provider call. Acquires a pair only when
--   - there is no 'accepted' checkpoint for it (never flips accepted back),
--   - there is no fresh 'in_flight' lease (<2 min) owned by another sweep,
--   - a stale 'in_flight' lease (≥2 min, crashed sweep) is reclaimable.
-- Returns only the pairs actually acquired — messages are built exclusively
-- from that list, closing the two-sweep overlap window the 10s debounce
-- cannot close.
-- Execute: service_role only (CR round-2 pattern — no client RPC surface).

create or replace function public.claim_dispatch_pairs(p_pairs jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_pair jsonb;
    v_notification_id uuid;
    v_token text;
    v_acquired jsonb := '[]'::jsonb;
begin
    if p_pairs is null or jsonb_typeof(p_pairs) <> 'array' then
        return '[]'::jsonb;
    end if;

    for v_pair in select * from jsonb_array_elements(p_pairs)
    loop
        v_notification_id := (v_pair ->> 'notification_id')::uuid;
        v_token := v_pair ->> 'expo_push_token';
        continue when v_notification_id is null or v_token is null;

        insert into public.notification_dispatches
            (notification_id, expo_push_token, status, dispatched_at)
        values
            (v_notification_id, v_token, 'in_flight', now())
        on conflict (notification_id, expo_push_token) do update
            set status = 'in_flight',
                dispatched_at = now()
            where notification_dispatches.status = 'in_flight'
              and notification_dispatches.dispatched_at
                    < now() - interval '2 minutes';

        -- FOUND: insert happened, or a stale in_flight lease was reclaimed.
        -- Accepted checkpoints and fresh leases fail the WHERE → untouched.
        if found then
            v_acquired := v_acquired || jsonb_build_object(
                'notification_id', v_notification_id,
                'expo_push_token', v_token
            );
        end if;
    end loop;

    return v_acquired;
end;
$$;

revoke all on function public.claim_dispatch_pairs(jsonb) from public, anon, authenticated;
grant execute on function public.claim_dispatch_pairs(jsonb) to service_role;
