-- 259_rider_laundry_tasks.sql
-- Riders move laundry: claim a pickup, mark it picked up, mark it delivered.
--
-- Until now the only hands on a laundry order were the customer's (cancel
-- before pickup) and an admin's (`set_laundry_status`, 036). `laundry_orders`
-- has carried a rider_id since 033, but no rider could read the row (RLS is
-- own-or-admin), claim it, or move it — the column was decoration and every
-- pickup depended on an admin tapping through the ops queue.
--
-- The rider's legs are exactly two of the admin's straight line:
--   pending_pickup → picked_up        (the collection)
--   out_for_delivery → delivered      (the drop-back)
-- `picked_up → in_wash` and `in_wash → out_for_delivery` stay with the shop /
-- admin. The admin path is untouched and remains supreme: set_laundry_status
-- can still move any order to any of its four states at any time.
--
-- The claim pool is every unassigned pending_pickup order. Riders are not
-- zone-partitioned in this data model (has_role('rider') is the whole gate,
-- matching 211's horse-sense check), and Makrana is one zone in practice;
-- the conditional UPDATE below makes two riders claiming one order a clean
-- TASK_UNAVAILABLE for the loser instead of a double assignment.
--
-- Guard: scripts/test-sql-rider-laundry.mjs.

create or replace function public.list_laundry_tasks()
returns table (
  order_id uuid,
  status text,
  is_mine boolean,
  pickup_slot text,
  item_count integer,
  price_paise integer,
  notes text,
  recipient_name text,
  phone text,
  line1 text,
  landmark text,
  city text,
  pincode text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_role('rider') then
    raise exception 'Rider role required' using errcode = 'insufficient_privilege';
  end if;

  return query
  select lo.id,
         lo.status,
         lo.rider_id is not distinct from v_uid,
         lo.pickup_slot,
         lo.item_count,
         lo.price_paise,
         lo.notes,
         a.recipient_name,
         a.phone,
         a.line1,
         a.landmark,
         a.city,
         a.pincode,
         lo.created_at
    from public.laundry_orders lo
    left join public.addresses a on a.id = lo.address_id
   where (lo.rider_id = v_uid
          and lo.status in ('pending_pickup', 'picked_up', 'out_for_delivery'))
      or (lo.rider_id is null and lo.status = 'pending_pickup')
   order by (lo.rider_id is not distinct from v_uid) desc, lo.created_at asc;
end;
$$;

comment on function public.list_laundry_tasks() is
  'Rider laundry board: my assigned open tasks plus the unassigned pickup pool, with pickup address/phone. Rider role required.';

create or replace function public.claim_laundry_task(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_rows integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_role('rider') then
    raise exception 'Rider role required' using errcode = 'insufficient_privilege';
  end if;

  -- One conditional UPDATE is the whole race guard: exactly one rider's
  -- statement can match "unassigned and waiting".
  update public.laundry_orders
     set rider_id = v_uid, updated_at = now()
   where id = p_order_id
     and rider_id is null
     and status = 'pending_pickup';
  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    raise exception 'TASK_UNAVAILABLE' using errcode = 'object_not_in_prerequisite_state';
  end if;

  perform public.record_audit_log(
    v_uid, 'rider', 'laundry_task_claimed', 'laundry_orders', p_order_id,
    null, jsonb_build_object('rider_id', v_uid)
  );
  return jsonb_build_object('ok', true, 'order_id', p_order_id);
end;
$$;

comment on function public.claim_laundry_task(uuid) is
  'Rider self-assigns an unassigned pending_pickup laundry order. Loser of a claim race gets TASK_UNAVAILABLE.';

create or replace function public.rider_set_laundry_status(p_order_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.laundry_orders%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_role('rider') then
    raise exception 'Rider role required' using errcode = 'insufficient_privilege';
  end if;

  select * into v_row from public.laundry_orders where id = p_order_id for update;
  if not found or v_row.rider_id is distinct from v_uid then
    raise exception 'Task is not available to you' using errcode = 'insufficient_privilege';
  end if;

  if not (
    (v_row.status = 'pending_pickup' and p_status = 'picked_up')
    or (v_row.status = 'out_for_delivery' and p_status = 'delivered')
  ) then
    raise exception 'invalid_transition: % -> %', v_row.status, p_status
      using errcode = 'object_not_in_prerequisite_state';
  end if;

  update public.laundry_orders
     set status = p_status, updated_at = now()
   where id = p_order_id;

  perform public.record_audit_log(
    v_uid, 'rider', 'laundry_status_set', 'laundry_orders', p_order_id,
    jsonb_build_object('status', v_row.status),
    jsonb_build_object('status', p_status)
  );
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

comment on function public.rider_set_laundry_status(uuid, text) is
  'Assignee rider moves their laundry legs only: pending_pickup->picked_up, out_for_delivery->delivered. Admin set_laundry_status remains supreme.';

revoke all on function public.list_laundry_tasks() from public, anon;
revoke all on function public.claim_laundry_task(uuid) from public, anon;
revoke all on function public.rider_set_laundry_status(uuid, text) from public, anon;
grant execute on function public.list_laundry_tasks() to authenticated, service_role;
grant execute on function public.claim_laundry_task(uuid) to authenticated, service_role;
grant execute on function public.rider_set_laundry_status(uuid, text) to authenticated, service_role;
