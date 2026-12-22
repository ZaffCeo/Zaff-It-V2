-- 199_rider_arrival_notification.sql
--
-- Why this file exists: `notify-sweep` now routes pushes into three Android
-- channels, and one of them — `rider_arrived` — has no sender. The app creates the
-- channel, the server knows the route, and nothing ever raises the event, so the
-- loudest channel in the app is unreachable.
--
-- The event was already in the data model: `delivery_tasks.status` has carried
-- `arrived_customer` since 001, and the rider app sets it. What was missing is the
-- sentence, and the row that carries it.
--
-- What already covers arrival, and why it is not enough:
--   * `order-lifecycle` pushes `out_for_delivery` — "Rider jaldi hi pahunchega",
--     hardcoded Hinglish, no order id. That is the approach, not the doorbell.
--   * `190` owns `placed` / `cancelled` / `refunded` on `orders`. Arrival is not an
--     order status; it is a task status.
-- So this trigger owns exactly one event that nothing else writes, which is the
-- only way to add a push without a double buzz.
--
-- Rules, each one there for a reason:
--   * **It cannot fail the handover.** A rider tapping "arrived" must not get an
--     error because a notification insert went wrong; the exception is downgraded
--     to a warning, exactly as 190 does.
--   * **Once per order, ever.** A rider re-tapping, a status rewrite, a retried
--     update — all of it must produce one chime. `notifications_order_event_once_idx`
--     (190) is unique on (user, data->>'order_id', data->>'event') for kind
--     'order', so the insert is `on conflict do nothing` and the index is the
--     guarantee, not the code path.
--   * **Quiet hours do not apply here, on purpose.** 190 silences 22:00–07:00 IST
--     except money news. A rider standing at the gate at 22:30 is not a marketing
--     ping: the order cannot be handed over without the customer, and the customer
--     chose the slot. This is the one push that is *about the next thirty seconds*.
--   * **The sentence is composed server-side, in the customer's language**, for the
--     same reason 190 does it: an English push to a Hindi customer is the failure
--     the app spends its whole dictionary avoiding.
--   * The route is `screen: 'OrderTracking'` so a tap lands on the live order
--     rather than the top of the hub.

begin;

-- ---------------------------------------------------------------------------
-- 1. The sentence, in three languages
-- ---------------------------------------------------------------------------

create or replace function public.rider_arrival_text(
  p_lang text,
  p_order_number text
)
returns table (title text, body text)
language sql
immutable
as $$
  select
    case
      when p_lang = 'hi' then 'राइडर आपके गेट पर है'
      when p_lang = 'hinglish' then 'Rider aapke gate par hai'
      else 'Rider is at your gate'
    end as title,
    case
      when p_lang = 'hi' then
        'ऑर्डर ' || coalesce(p_order_number, '') || ' पहुँच गया — अब ले लीजिए।'
      when p_lang = 'hinglish' then
        'Order ' || coalesce(p_order_number, '') || ' pahunch gaya — ab le lijiye.'
      else
        'Order ' || coalesce(p_order_number, '') || ' is at your door — please collect it now.'
    end as body;
$$;

comment on function public.rider_arrival_text(text, text) is
  'Push copy for "the rider is at your gate", in the customer''s own language. Kept in SQL because the row is written server-side, where the app''s dictionary is not available. Deliberately says the three things the customer needs: it is here, which order, do it now — the handover needs them in the next minute, not a paragraph.';

-- ---------------------------------------------------------------------------
-- 2. arrived_customer → one notification, once
-- ---------------------------------------------------------------------------

create or replace function public.trg_rider_arrival_notification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_number text;
  v_customer uuid;
  v_lang text;
  v_title text;
  v_body text;
begin
  /* Only the arrival transition. A task that was already here (a re-tap, a
   * retried update) is not a second arrival. */
  if new.status <> 'arrived_customer'
     or (tg_op = 'UPDATE' and old.status is not distinct from new.status) then
    return new;
  end if;

  select o.order_number, o.customer_id
    into v_order_number, v_customer
  from public.orders o
  where o.id = new.order_id;

  /* A task whose order has vanished (cascade in flight) has nobody to tell. */
  if v_customer is null then
    return new;
  end if;

  select p.preferred_language into v_lang
  from public.profiles p
  where p.id = v_customer;

  select t.title, t.body into v_title, v_body
  from public.rider_arrival_text(v_lang, v_order_number) t;

  insert into public.notifications (user_id, kind, title, body, data)
  values (
    v_customer,
    'order',
    v_title,
    v_body,
    jsonb_build_object(
      'event', 'rider_arrived',
      'order_id', new.order_id,
      'order_number', v_order_number,
      'task_id', new.id,
      'screen', 'OrderTracking'
    )
  )
  on conflict do nothing;

  return new;
exception
  when others then
    -- Reporting must never break the thing it reports on: the rider's tap stands
    -- and the miss is visible in the logs.
    raise warning 'trg_rider_arrival_notification failed for task %: %', new.id, sqlerrm;
    return new;
end;
$$;

comment on function public.trg_rider_arrival_notification() is
  'Turns delivery_tasks.status = arrived_customer into the one push whose whole value is being heard. Deduped by notifications_order_event_once_idx; never silenced by quiet hours; failure downgraded to a warning so a rider''s handover can never be blocked by a notification.';

drop trigger if exists trg_rider_arrival_notification on public.delivery_tasks;
create trigger trg_rider_arrival_notification
  after insert or update of status on public.delivery_tasks
  for each row
  execute function public.trg_rider_arrival_notification();

-- ---------------------------------------------------------------------------
-- 3. Grants — the trigger calls it, nobody else
-- ---------------------------------------------------------------------------

revoke all on function public.trg_rider_arrival_notification() from public, anon, authenticated;
revoke all on function public.rider_arrival_text(text, text) from public, anon, authenticated;
grant execute on function public.rider_arrival_text(text, text) to service_role;

commit;

-- ---------------------------------------------------------------------------
-- Rollback
-- ---------------------------------------------------------------------------
--   begin;
--     drop trigger if exists trg_rider_arrival_notification on public.delivery_tasks;
--     drop function if exists public.trg_rider_arrival_notification();
--     drop function if exists public.rider_arrival_text(text, text);
--   commit;
