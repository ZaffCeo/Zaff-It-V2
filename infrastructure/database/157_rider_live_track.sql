-- ===========================================================================
-- ZAFF-IT Migration 157: Rider live position — one row, two RPCs
-- ---------------------------------------------------------------------------
-- The customer already sees the order move through its states. What they cannot
-- see is the rider, because nothing ever wrote a position: `rider_locations`
-- (001) has RLS and indexes and *no writer anywhere in the app*. Dispatch even
-- ranks riders by "freshest ping in that table" (011 `auto_assign_delivery_task`),
-- so the missing writer is why the least-recently-seen rider can win a job.
--
-- This migration adds the missing half, shaped for cost rather than for detail.
--
-- ## Why a second table instead of writing `rider_locations`
--
-- `rider_locations` is append-only history: one row per ping. A rider pinging
-- every 15 s for a 12-hour shift writes 2 880 rows a day, and a map screen that
-- re-reads history to find "the latest" pays an index scan for a single point.
-- `rider_live_position` is keyed by `rider_id`, so the live read is one primary
-- key hit and the table's size is however many riders exist — it does not grow
-- with time. History still gets a row, just every two minutes, which is enough
-- for SOS forensics and dispatch freshness.
--
-- ## What the client pays
--
-- The customer's tracking screen calls `get_order_rider_track(order_id)` on a
-- timer and gets everything it needs to draw the map in one small JSON response:
-- rider dot, store, drop point, order and task status. No PostgREST joins, no
-- realtime socket, no second and third request. See
-- `docs/RIDER_TRACKING_COST.md` for the arithmetic.
--
-- ## Throttling is server-side, on purpose
--
-- A client-side timer is a suggestion: a modified APK can call the RPC in a loop
-- and turn a phone into a write amplifier. So the 15 s / 25 m rule lives here.
-- Inside the window a *stationary* rider is skipped; a rider who has actually
-- moved 25 m is written even inside the window, because that is a different road
-- and not GPS jitter.
--
-- Reversal:
--   drop function if exists public.get_order_rider_track(uuid);
--   drop function if exists public.rider_report_location(uuid,double precision,double precision,real,real,real);
--   drop table if exists public.rider_live_position;
-- ===========================================================================

-- 1. The live row ------------------------------------------------------------

create table if not exists public.rider_live_position (
    rider_id uuid primary key references public.profiles(id) on delete cascade,
    task_id uuid references public.delivery_tasks(id) on delete set null,
    lat double precision not null check (lat between -90 and 90),
    lng double precision not null check (lng between -180 and 180),
    heading real check (heading is null or (heading >= 0 and heading < 360)),
    speed_mps real check (speed_mps is null or (speed_mps >= 0 and speed_mps <= 90)),
    accuracy_meters real check (accuracy_meters is null or accuracy_meters >= 0),
    recorded_at timestamptz not null default now(),
    -- When the last *history* row was appended. Kept on the live row so the
    -- 120 s decision is a column read, not a scan of the append-only table.
    history_at timestamptz not null default now()
);

comment on table public.rider_live_position is
    'One row per rider: latest known position. Written only by rider_report_location(); history lives in rider_locations.';

create index if not exists idx_rider_live_position_task
    on public.rider_live_position (task_id)
    where task_id is not null;

alter table public.rider_live_position enable row level security;

-- Same audience as the history table: the rider, an admin, or the customer whose
-- order this task belongs to. Merchants are deliberately not here — a shopkeeper
-- has no reason to follow a rider, and every extra reader is a privacy decision.
create policy rider_live_position_select_scoped on public.rider_live_position
    for select to authenticated
    using (
        rider_id = (select auth.uid())
        or public.is_admin()
        or exists (
            select 1
            from public.delivery_tasks dt
            join public.orders o on o.id = dt.order_id
            where dt.id = rider_live_position.task_id
              and o.customer_id = (select auth.uid())
              and o.status in ('rider_assigned', 'picked_up', 'out_for_delivery', 'delivered')
        )
    );

-- No insert/update/delete policy: the table is written by the security-definer
-- RPC below and by nothing else. A client that tries `upsert` gets RLS, not a
-- row — which is what test-sql-rider-track.mjs proves.

-- 2. The writer --------------------------------------------------------------

create or replace function public.rider_report_location(
    p_task_id uuid,
    p_lat double precision,
    p_lng double precision,
    p_heading real default null,
    p_speed_mps real default null,
    p_accuracy_meters real default null
) returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    v_task public.delivery_tasks%rowtype;
    v_live public.rider_live_position%rowtype;
    v_now timestamptz := clock_timestamp();
    v_moved double precision := null;
    v_history boolean := false;
begin
    if auth.uid() is null then
        raise exception 'authentication required';
    end if;

    -- A rider's own phone writes a rider's own position. `has_role` reads
    -- user_roles, not the JWT claim, so a stale token cannot write a ping.
    if not public.has_role('rider') then
        raise exception 'rider role required';
    end if;

    if p_lat is null or p_lng is null
       or p_lat < -90 or p_lat > 90
       or p_lng < -180 or p_lng > 180
       or (p_lat = 0 and p_lng = 0) then
        -- `0,0` is the Gulf of Guinea: the classic "no fix" default, not a place
        -- in Makrana. Rejecting it here keeps the customer's map from jumping.
        raise exception 'invalid coordinates';
    end if;

    select * into v_task from public.delivery_tasks where id = p_task_id;
    if not found then
        raise exception 'delivery task % not found', p_task_id;
    end if;
    if v_task.rider_id is distinct from auth.uid() then
        raise exception 'not your delivery task';
    end if;
    if v_task.status in ('unassigned', 'delivered', 'failed', 'cancelled') then
        -- Nothing is moving, so nothing needs to be written. The app stops
        -- watching on this answer; the server refuses on its own either way.
        return jsonb_build_object('ok', false, 'reason', 'task_closed');
    end if;

    select * into v_live from public.rider_live_position where rider_id = auth.uid();

    if v_live.rider_id is not null then
        -- Haversine in metres. Small enough to be exact here and cheaper than
        -- pulling PostGIS into the project for one distance.
        v_moved := 6371000 * 2 * asin(least(1.0, sqrt(
            power(sin(radians(p_lat - v_live.lat) / 2), 2)
            + cos(radians(v_live.lat)) * cos(radians(p_lat))
              * power(sin(radians(p_lng - v_live.lng) / 2), 2)
        )));

        if v_live.recorded_at > v_now - interval '15 seconds' and v_moved < 25 then
            return jsonb_build_object(
                'ok', true,
                'skipped', 'throttled',
                'moved_meters', round(v_moved::numeric, 1)
            );
        end if;
        v_history := v_live.history_at < v_now - interval '120 seconds';
    else
        v_history := true;
    end if;

    insert into public.rider_live_position
        (rider_id, task_id, lat, lng, heading, speed_mps, accuracy_meters, recorded_at, history_at)
    values
        (auth.uid(), p_task_id, p_lat, p_lng, p_heading, p_speed_mps, p_accuracy_meters,
         v_now, case when v_history then v_now else v_live.history_at end)
    on conflict (rider_id) do update set
        task_id = excluded.task_id,
        lat = excluded.lat,
        lng = excluded.lng,
        heading = excluded.heading,
        speed_mps = excluded.speed_mps,
        accuracy_meters = excluded.accuracy_meters,
        recorded_at = excluded.recorded_at,
        history_at = excluded.history_at;

    if v_history then
        insert into public.rider_locations
            (rider_id, delivery_task_id, lat, lng, heading, speed_mps, accuracy_meters, recorded_at)
        values
            (auth.uid(), p_task_id, p_lat, p_lng, p_heading, p_speed_mps, p_accuracy_meters, v_now);
    end if;

    return jsonb_build_object(
        'ok', true,
        'history', v_history,
        'moved_meters', coalesce(round(v_moved::numeric, 1), 0)
    );
end;
$$;

comment on function public.rider_report_location(uuid, double precision, double precision, real, real, real) is
    'Rider writes own live position; server throttles to 15 s / 25 m and appends history at most every 120 s.';

-- 3. The reader --------------------------------------------------------------

create or replace function public.get_order_rider_track(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    v_order public.orders%rowtype;
    v_task public.delivery_tasks%rowtype;
    v_live public.rider_live_position%rowtype;
    v_store public.stores%rowtype;
    v_addr public.addresses%rowtype;
    v_name text;
    v_drop_lat double precision;
    v_drop_lng double precision;
begin
    if auth.uid() is null then
        raise exception 'authentication required';
    end if;

    select * into v_order from public.orders where id = p_order_id;

    /*
     * Not found and not yours answer the same way — `null`. A customer must not
     * be able to use this endpoint to discover which order ids exist by watching
     * the error change shape.
     */
    if not found then
        return null;
    end if;
    if not (v_order.customer_id = auth.uid() or public.is_admin()) then
        return null;
    end if;

    select * into v_task
    from public.delivery_tasks
    where order_id = p_order_id
    order by created_at desc
    limit 1;

    select * into v_store from public.stores where id = v_order.store_id;

    /*
     * The drop point comes from the order's own snapshot first: an address the
     * customer later edits or deletes must not move a delivery that already left.
     */
    v_drop_lat := nullif(v_order.delivery_address_snapshot ->> 'lat', '')::double precision;
    v_drop_lng := nullif(v_order.delivery_address_snapshot ->> 'lng', '')::double precision;
    if (v_drop_lat is null or v_drop_lng is null) and v_order.delivery_address_id is not null then
        select * into v_addr from public.addresses where id = v_order.delivery_address_id;
        v_drop_lat := v_addr.lat;
        v_drop_lng := v_addr.lng;
    end if;

    if v_task.id is not null and v_task.rider_id is not null then
        select * into v_live
        from public.rider_live_position
        where rider_id = v_task.rider_id and task_id = v_task.id;
        select full_name into v_name from public.profiles where id = v_task.rider_id;
    end if;

    return jsonb_build_object(
        'order_id', p_order_id,
        'order_status', v_order.status,
        'task_status', v_task.status,
        'store', jsonb_build_object('lat', v_store.lat, 'lng', v_store.lng),
        'drop', case
            when v_drop_lat is null or v_drop_lng is null then null
            else jsonb_build_object('lat', v_drop_lat, 'lng', v_drop_lng)
        end,
        'rider', case
            when v_live.rider_id is null then null
            else jsonb_build_object(
                'lat', v_live.lat,
                'lng', v_live.lng,
                'heading', v_live.heading,
                'recorded_at', v_live.recorded_at,
                'age_seconds', greatest(0, extract(epoch from (now() - v_live.recorded_at)))::int,
                'name', v_name
            )
        end
    );
end;
$$;

comment on function public.get_order_rider_track(uuid) is
    'Customer-scoped tracking payload: rider dot, store, drop point, statuses. One call draws the whole map.';

-- 4. Surface ----------------------------------------------------------------

/*
 * Both RPCs are for signed-in people only. `anon` reaching either one would be a
 * position leak (writer) or an order-existence oracle (reader), and the project's
 * own rule is that a new endpoint starts closed and is opened with a reason.
 */
revoke all on function public.rider_report_location(uuid, double precision, double precision, real, real, real) from public, anon;
revoke all on function public.get_order_rider_track(uuid) from public, anon;
grant execute on function public.rider_report_location(uuid, double precision, double precision, real, real, real) to authenticated;
grant execute on function public.get_order_rider_track(uuid) to authenticated;

-- The history table keeps its own policy (002) — nothing to change there: the
-- definer function writes as its owner, which is why the append works even
-- though `authenticated` has no insert policy on `rider_locations`.

/*
 * The grants Supabase's DEFAULT PRIVILEGES hand every new public table.
 *
 * `create table` in a migration leaves the last known position of a rider, written by the app and read by ops writable by `anon` over
 * PostgREST until something revokes it. The rule has been in the checker since
 * 070 and this file shipped without it; found by `check-grant-hygiene` on
 * 2026-11-26, when five tables were world-writable in production.
 */
revoke all on public.rider_live_position from public, anon, authenticated;

/* Deny-all is deliberate: these rows are reached through a function or the
 * service role, never by a customer client. RLS on with no policy is the
 * lock; the revoke above is the second one. */
alter table public.rider_live_position enable row level security;
revoke all on public.rider_live_position from public, anon, authenticated;

