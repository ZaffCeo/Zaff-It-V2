-- 191_notification_enrich_legacy.sql
--
-- The seven lifecycle stages (accepted → delivered) are written by
-- order-lifecycle/index.ts with `data: { order_number, status }` — no order id. So the
-- in-app list can show the sentence but a tap cannot land on the order, and nothing can
-- group two notifications that belong to the same delivery.
--
-- The fix belongs in the edge function, but that function is deployed separately and its
-- next deployment is not this migration. So this closes the functional gap at the only
-- layer both writers share: the row itself.
--
-- A BEFORE INSERT trigger enriches a legacy row in place — it adds order_id, the event
-- name our own notifications use, and the screen to open — and applies the same quiet
-- hours the newer trigger applies. It also refuses a row that would duplicate an existing
-- (order, event): the unique index from 190 covers every order row that carries an event,
-- so without this guard the second writer's insert would throw, be swallowed by the edge
-- function's try/catch, and vanish.
--
-- This is a compatibility shim and it says so: once order-lifecycle stops writing prose
-- and lets the trigger do the talking, this file can be dropped and nothing else changes.

begin;

create or replace function public.trg_notification_enrich()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_event text;
  v_quiet boolean;
begin
  -- Only the legacy shape: an order row that names a status and no order.
  if new.kind <> 'order'
     or new.data is null
     or not (new.data ? 'status')
     or (new.data ? 'order_id') then
    return new;
  end if;

  v_event := new.data ->> 'status';

  select o.id into v_order_id
  from public.orders o
  where o.order_number = new.data ->> 'order_number'
  limit 1;

  if v_order_id is null then
    return new;
  end if;

  -- A row for this order and event already exists: drop this one rather than let the
  -- unique index reject it (a rejected insert is swallowed upstream and looks like
  -- nothing happened).
  if exists (
    select 1 from public.notifications n
    where n.kind = 'order'
      and n.user_id = new.user_id
      and n.data ->> 'order_id' = v_order_id::text
      and n.data ->> 'event' = v_event
  ) then
    return null;
  end if;

  v_quiet := (now() at time zone 'Asia/Kolkata')::time >= time '22:00'
          or (now() at time zone 'Asia/Kolkata')::time < time '07:00';

  new.data := new.data
    || jsonb_build_object('order_id', v_order_id, 'event', v_event, 'screen', 'OrdersTab');

  if new.push_dispatched_at is null and v_quiet and v_event <> 'refunded' then
    new.push_dispatched_at := now();
  end if;

  return new;
end;
$$;

comment on function public.trg_notification_enrich() is
  'Compatibility shim: gives the legacy order-lifecycle notifications an order id, an event name and a screen, applies quiet hours, and drops a row that would duplicate one already written. Removable once the edge function stops writing notifications itself.';

drop trigger if exists trg_notification_enrich on public.notifications;
create trigger trg_notification_enrich
  before insert on public.notifications
  for each row
  execute function public.trg_notification_enrich();

revoke all on function public.trg_notification_enrich() from public, anon, authenticated;

commit;
