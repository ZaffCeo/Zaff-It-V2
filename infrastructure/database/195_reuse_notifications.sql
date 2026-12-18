-- 195 — ReUse notifications: a message and an offer are events, not rows.
--
-- 194 gave ReUse a conversation. A conversation nobody is told about is a conversation
-- one person has with themselves: the seller never learns the buyer asked, and the buyer
-- never learns the seller answered. This migration turns the two moments that matter into
-- rows in `public.notifications`, which the app already reads (`NotificationCenterScreen`)
-- and which the existing push dispatcher already scans.
--
-- What it adds:
--
--   * three kinds on the CHECK constraint — `reuse_chat`, `reuse_offer`, `reuse_deal` —
--     because the constraint is what stops a typo becoming a kind nothing renders;
--   * a trigger on `reuse_chat_messages` that notifies the *other* party of the thread,
--     never the sender;
--   * a trigger on `reuse_offers` that notifies the seller, with the amount in `data`;
--   * a tiny text function so the body is in the recipient's language rather than English
--     on a Marwari screen (the same mistake `190_order_notifications.sql` fixed for orders).
--
-- What it deliberately does not do:
--
--   * it does not push. `push_dispatched_at` stays null, so a row waits for the dispatcher
--     that already exists. Quiet hours (22:00–07:00 IST) are the dispatcher's decision, not
--     a reason to drop the in-app row: the customer still wants to see it in the morning;
--   * it never notifies the actor. A sender is not told about their own message — the same
--     rule as `190`, and the reason the `new.sender_id <> v_to` guard exists;
--   * it cannot fail the message. Every trigger body is wrapped: a notification is
--     reporting, and reporting must never be able to break the thing it reports on.

-- ── the kinds ────────────────────────────────────────────────────────────────

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('order', 'promo', 'system', 'zaffy', 'wallet',
                  'reuse_chat', 'reuse_offer', 'reuse_deal'));

-- ── the body, in the reader's language ───────────────────────────────────────

create or replace function public.reuse_notification_body(
  p_event text,
  p_lang text,
  p_amount_paise integer
)
returns text
language sql
immutable
as $$
  select case
    when p_event = 'offer' then
      case
        when p_lang in ('hi', 'mwr') then '₹' || (p_amount_paise / 100)::text || ' का ऑफर आया'
        when p_lang = 'hi-Latn' then '₹' || (p_amount_paise / 100)::text || ' ka offer aaya'
        else 'An offer of ₹' || (p_amount_paise / 100)::text
      end
    when p_event = 'reserve' then
      case
        when p_lang in ('hi', 'mwr') then 'पूरी कीमत पर रोक रखने की गुज़ारिश'
        when p_lang = 'hi-Latn' then 'Poori keemat par rok rakhne ki guzarish'
        else 'Asked to hold it at the asking price'
      end
    when p_event = 'released' then
      case
        when p_lang in ('hi', 'mwr') then 'सौदा पूरा — चीज़ आपकी'
        when p_lang = 'hi-Latn' then 'Sauda poora — cheez aapki'
        else 'Deal done'
      end
    else null
  end;
$$;

revoke all on function public.reuse_notification_body(text, text, integer)
  from public, anon, authenticated;

-- ── a message notifies the other side ────────────────────────────────────────

create or replace function public.reuse_notify_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_buyer uuid;
  v_seller uuid;
  v_to uuid;
  v_listing_title text;
  v_lang text;
begin
  if new.thread_id is null then
    return new;
  end if;

  select th.buyer_id, th.seller_id, l.title
    into v_buyer, v_seller, v_listing_title
  from public.reuse_threads th
  join public.reuse_listings l on l.id = th.listing_id
  where th.id = new.thread_id;

  if v_buyer is null then
    return new;
  end if;

  /* The recipient is whoever did not write it. */
  v_to := case when new.sender_id = v_buyer then v_seller else v_buyer end;
  if v_to is null or v_to = new.sender_id then
    return new;
  end if;

  select p.preferred_language into v_lang from public.profiles p where p.id = v_to;

  insert into public.notifications (user_id, kind, title, body, data)
  values (
    v_to,
    'reuse_chat',
    coalesce(v_listing_title, 'Zaff ReUse'),
    left(new.body, 140),
    jsonb_build_object(
      'screen', 'ReUseChat',
      'thread_id', new.thread_id,
      'message_id', new.id
    )
  );

  return new;
exception
  when others then
    raise warning 'reuse_notify_message failed for message %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.reuse_notify_message() from public, anon, authenticated;

drop trigger if exists reuse_notify_message_on_insert on public.reuse_chat_messages;
create trigger reuse_notify_message_on_insert
  after insert on public.reuse_chat_messages
  for each row execute function public.reuse_notify_message();

-- ── an offer notifies the seller ─────────────────────────────────────────────

create or replace function public.reuse_notify_offer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller uuid;
  v_title text;
  v_lang text;
  v_event text;
begin
  select l.seller_id, l.title into v_seller, v_title
  from public.reuse_listings l
  where l.id = new.listing_id;

  if v_seller is null or v_seller = new.buyer_id then
    return new;
  end if;

  select p.preferred_language into v_lang from public.profiles p where p.id = v_seller;
  v_event := case when new.kind = 'reserve' then 'reserve' else 'offer' end;

  insert into public.notifications (user_id, kind, title, body, data)
  values (
    v_seller,
    'reuse_offer',
    coalesce(v_title, 'Zaff ReUse'),
    public.reuse_notification_body(v_event, v_lang, new.amount_paise),
    jsonb_build_object(
      'screen', 'ReUse',
      'listing_id', new.listing_id,
      'offer_id', new.id,
      'amount_paise', new.amount_paise,
      'kind', new.kind
    )
  );

  return new;
exception
  when others then
    raise warning 'reuse_notify_offer failed for offer %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.reuse_notify_offer() from public, anon, authenticated;

drop trigger if exists reuse_notify_offer_on_insert on public.reuse_offers;
create trigger reuse_notify_offer_on_insert
  after insert on public.reuse_offers
  for each row execute function public.reuse_notify_offer();
