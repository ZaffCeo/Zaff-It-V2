-- 190_order_notifications.sql
--
-- Why this file exists: every piece of the notification pipeline was already
-- built — device_tokens, public.notifications, the insert trigger that kicks
-- notify-sweep, claims, leases, receipts, prune — and nothing ever wrote a row
-- into public.notifications. The pipeline worked perfectly and never ran.
--
-- So this migration is deliberately small: one trigger on public.orders that
-- turns a status change into an in-app notification (which the existing trigger
-- then pushes). No new queue table: public.notifications IS the outbox, and
-- duplicating it would have meant two senders, two ids, two sets of bugs.
--
-- SCOPE, narrowed after reading order-lifecycle/index.ts: that function already
-- writes a notification for seven lifecycle stages (accepted → delivered) with
-- hardcoded Hinglish copy and no order id. Two writers on the same stages is a
-- double buzz, so this trigger owns ONLY the three stages nobody covered —
-- `placed`, `cancelled`, `refunded` — and every stage it does not own is left
-- exactly as it was. Those seven Hinglish stages are a known follow-up: they are
-- single-language and carry no order id, so a tap cannot deep-link.
--
-- Rules, each one there for a reason:
--   * the order write can never fail because of this. The function is called
--     AFTER the row change, and an exception inside it is caught and downgraded
--     to a warning — a customer's paid order must not roll back because a
--     notification insert went wrong;
--   * one notification per (order, event): a retry or a double status write
--     must not buzz twice — enforced by a unique index, not by hope;
--   * the sentence is written in the customer's own language here, from
--     profiles.preferred_language, because push text is composed server-side and
--     an English push to a Marwari customer is the same failure as an English
--     screen;
--   * quiet hours 22:00–07:00 IST silence everything except `refunded`, which
--     stays loud on purpose: it is about the customer's money. Silenced events
--     are still written to the in-app feed, they just carry push_dispatched_at
--     so the sweep skips them.

begin;

-- ---------------------------------------------------------------------------
-- 1. The sentence, in three languages
-- ---------------------------------------------------------------------------

create or replace function public.order_notification_text(
  p_event text,
  p_lang text,
  p_amount_paise integer,
  p_order_number text
)
returns table (title text, body text)
language sql
immutable
as $$
  with money as (
    select case
      when p_amount_paise is null then ''
      else '₹' || (p_amount_paise / 100)::text
    end as amount
  ),
  phrase as (
    select
      coalesce(nullif(p_lang, ''), 'en') as lang,
      amount
    from money
  )
  select
    case p_event
      when 'placed' then
        case phrase.lang
          when 'hi' then 'ऑर्डर कन्फर्म'
          when 'hinglish' then 'Order confirm'
          else 'Order confirmed'
        end
      when 'picked_up' then
        case phrase.lang
          when 'hi' then 'ऑर्डर रास्ते में'
          when 'hinglish' then 'Order raaste me'
          else 'On the way'
        end
      when 'delivered' then
        case phrase.lang
          when 'hi' then 'डिलीवर हो गया'
          when 'hinglish' then 'Deliver ho gaya'
          else 'Delivered'
        end
      when 'refunded' then
        case phrase.lang
          when 'hi' then 'पैसा वापस शुरू'
          when 'hinglish' then 'Paisa wapas shuru'
          else 'Refund started'
        end
      when 'cancelled' then
        case phrase.lang
          when 'hi' then 'ऑर्डर रद्द'
          when 'hinglish' then 'Order cancel'
          else 'Order cancelled'
        end
      else 'Zaff-It'
    end,
    case p_event
      when 'placed' then
        phrase.amount || case phrase.lang
          when 'hi' then ' · 25–30 मिनट में पहुंचेगा'
          when 'hinglish' then ' · 25–30 min me pahunchega'
          else ' · arrives in 25–30 min'
        end
      when 'picked_up' then
        phrase.amount || case phrase.lang
          when 'hi' then ' · 25–30 मिनट में पहुंचेगा'
          when 'hinglish' then ' · 25–30 min me pahunchega'
          else ' · arrives in 25–30 min'
        end
      when 'delivered' then
        case phrase.lang
          when 'hi' then 'ऑर्डर #' || coalesce(p_order_number, '') || ' पहुंच गया'
          when 'hinglish' then 'Order #' || coalesce(p_order_number, '') || ' pahunch gaya'
          else 'Order #' || coalesce(p_order_number, '') || ' reached you'
        end
      when 'refunded' then
        phrase.amount || case phrase.lang
          when 'hi' then ' · 3–5 दिन में वापस'
          when 'hinglish' then ' · 3–5 din me wapas'
          else ' · back in 3–5 days'
        end
      when 'cancelled' then
        case phrase.lang
          when 'hi' then 'पैसा नहीं कटा'
          when 'hinglish' then 'Paisa nahi kata'
          else 'No money taken'
        end
      else ''
    end
  from phrase;
$$;

comment on function public.order_notification_text(text, text, integer, text) is
  'Push/in-app copy for an order event, in the customer''s preferred language (en/hi/hinglish). Kept in SQL because the row is written server-side, where the app''s dictionary is not available.';

-- ---------------------------------------------------------------------------
-- 2. One notification per (order, event), whatever happens upstream
-- ---------------------------------------------------------------------------

create unique index if not exists notifications_order_event_once_idx
  on public.notifications (user_id, (data ->> 'order_id'), (data ->> 'event'))
  where kind = 'order';

comment on index public.notifications_order_event_once_idx is
  'One push per order event. A retried status write or a replayed webhook must not buzz the customer twice.';

-- ---------------------------------------------------------------------------
-- 3. The trigger
-- ---------------------------------------------------------------------------

create or replace function public.trg_order_notification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event text;
  v_lang text;
  v_amount integer;
  v_title text;
  v_body text;
  v_quiet boolean;
  v_dispatch_at timestamptz;
begin
  -- status → event. Only transitions a customer can act on; 'accepted' and
  -- 'preparing' are inside the promise already made ("25–30 min") and pushing
  -- them would be noise that teaches the customer to ignore the next one.
  v_event := case new.status
    when 'placed' then 'placed'
    when 'cancelled' then 'cancelled'
    when 'refunded' then 'refunded'
    else null
  end;

  if v_event is null then
    return new;
  end if;

  -- an UPDATE that did not move the status is not an event
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return new;
  end if;

  select p.preferred_language into v_lang
  from public.profiles p
  where p.id = new.customer_id;

  select t.title, t.body into v_title, v_body
  from public.order_notification_text(v_event, v_lang, new.total_paise, new.order_number) t;

  -- 22:00–07:00 IST: everything except money news waits for the in-app feed
  v_quiet := (now() at time zone 'Asia/Kolkata')::time >= time '22:00'
          or (now() at time zone 'Asia/Kolkata')::time < time '07:00';

  v_dispatch_at := case
    when v_quiet and v_event <> 'refunded' then now()
    else null
  end;

  insert into public.notifications (user_id, kind, title, body, data, push_dispatched_at)
  values (
    new.customer_id,
    'order',
    v_title,
    v_body,
    jsonb_build_object(
      'event', v_event,
      'order_id', new.id,
      'order_number', new.order_number,
      'amount_paise', new.total_paise,
      'screen', 'OrdersTab'
    ),
    v_dispatch_at
  )
  on conflict do nothing;

  return new;
exception
  when others then
    -- A notification is reporting, and reporting must never be able to fail
    -- the thing it reports on. The order stands; the miss is visible in logs.
    raise warning 'trg_order_notification failed for order % event %: %', new.id, v_event, sqlerrm;
    return new;
end;
$$;

comment on function public.trg_order_notification() is
  'Turns an order status change into an in-app notification (which the existing notifications trigger then pushes). Failure is downgraded to a warning: a paid order must not roll back because a notification insert failed.';

drop trigger if exists trg_order_notification on public.orders;
create trigger trg_order_notification
  after insert or update of status on public.orders
  for each row
  execute function public.trg_order_notification();

-- ---------------------------------------------------------------------------
-- 4. Grants — the function writes notifications, so only the trigger calls it
-- ---------------------------------------------------------------------------

revoke all on function public.trg_order_notification() from public, anon, authenticated;
revoke all on function public.order_notification_text(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.order_notification_text(text, text, integer, text) to service_role;

commit;
