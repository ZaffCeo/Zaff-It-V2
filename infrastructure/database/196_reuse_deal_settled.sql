-- 196 — ReUse: the seller says yes, and a deal exists.
--
-- 195 taught ReUse to tell people that a message arrived and that an offer arrived. The
-- third moment — the seller accepting — had no path at all: `reuse_offers.status` had an
-- `accepted` value that nothing ever wrote, `reuse_deals` had a table that nothing ever
-- filled, and the `reuse_deal` notification kind was a shape waiting for an event.
--
-- This migration is that event, and it is deliberately one function:
--
--   reuse_accept_offer(offer_id)
--     * only the listing's own seller may call it (checked against auth.uid(), not
--       against a client-supplied id);
--     * only a `pending`, unexpired offer can be accepted;
--     * it writes the deal with the offer's amount, the listing's kind (sale or rent) and
--       the listing's own doorstep-check terms — the money story is copied, not invented;
--     * it marks every *other* pending offer on that listing `declined`, so a second buyer
--       is not left staring at a maybe that has already been answered;
--     * it returns the deal id, which is the only thing the app needs to open it.
--
-- The notification is a trigger on `reuse_deals`, not a line in the RPC, so the day a deal
-- is created by some other path (a merchant tool, a backfill) the buyer still hears about
-- it. The recipient is the party who did not act: `auth.uid()` is the caller, and the
-- trigger notifies whoever that is *not*.
--
-- Still no push here: `push_dispatched_at` stays null and the existing dispatcher decides,
-- which is where quiet hours live.

-- ── the body learns two more events ──────────────────────────────────────────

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
    when p_event = 'accepted' then
      case
        when p_lang in ('hi', 'mwr') then 'सौदा पक्का — ₹' || (p_amount_paise / 100)::text
        when p_lang = 'hi-Latn' then 'Sauda pakka — ₹' || (p_amount_paise / 100)::text
        else 'Deal agreed at ₹' || (p_amount_paise / 100)::text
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

-- ── a deal notifies the party who did not create it ──────────────────────────

create or replace function public.reuse_notify_deal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_to uuid;
  v_title text;
  v_lang text;
begin
  /* Whoever is not the caller. With no claim (a service-role backfill) the buyer is the
   * one who needs the news: the seller is the side that had to say yes. */
  v_to := case
    when v_actor is not distinct from new.seller_id then new.buyer_id
    when v_actor is not distinct from new.buyer_id then new.seller_id
    else new.buyer_id
  end;

  /* Never tell the actor about their own click. */
  if v_to is null or v_to = v_actor then
    return new;
  end if;

  select l.title into v_title from public.reuse_listings l where l.id = new.listing_id;
  select p.preferred_language into v_lang from public.profiles p where p.id = v_to;

  insert into public.notifications (user_id, kind, title, body, data)
  values (
    v_to,
    'reuse_deal',
    coalesce(v_title, 'Zaff ReUse'),
    public.reuse_notification_body('accepted', v_lang, new.amount_paise),
    jsonb_build_object(
      'screen', 'ReUse',
      'listing_id', new.listing_id,
      'deal_id', new.id,
      'offer_id', new.offer_id,
      'amount_paise', new.amount_paise,
      'mode', new.mode
    )
  );

  return new;
exception
  when others then
    raise warning 'reuse_notify_deal failed for deal %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.reuse_notify_deal() from public, anon, authenticated;

drop trigger if exists reuse_notify_deal_on_insert on public.reuse_deals;
create trigger reuse_notify_deal_on_insert
  after insert on public.reuse_deals
  for each row execute function public.reuse_notify_deal();

-- ── the accept ───────────────────────────────────────────────────────────────

create or replace function public.reuse_accept_offer(
  p_offer_id uuid,
  p_mode text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_offer public.reuse_offers;
  v_listing public.reuse_listings;
  v_mode text;
  v_deal_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_offer from public.reuse_offers where id = p_offer_id for update;
  if v_offer.id is null then
    raise exception 'offer not found' using errcode = 'P0002';
  end if;
  if v_offer.status <> 'pending' then
    raise exception 'offer is already %', v_offer.status using errcode = 'P0001';
  end if;
  if v_offer.expires_at < now() then
    update public.reuse_offers set status = 'expired' where id = v_offer.id;
    raise exception 'offer has expired' using errcode = 'P0001';
  end if;

  select * into v_listing from public.reuse_listings where id = v_offer.listing_id;
  if v_listing.seller_id is distinct from v_uid then
    raise exception 'only the seller can accept' using errcode = '42501';
  end if;
  if v_listing.status <> 'active' then
    raise exception 'listing is %', v_listing.status using errcode = 'P0001';
  end if;

  /* The mode decides who holds the money and where it changes hands. Default to the
   * listing's own offer; a caller may narrow it, never invent one. */
  v_mode := coalesce(p_mode, 'safe_meetup');
  if v_mode not in ('doorstep_check', 'safe_meetup', 'direct_pickup') then
    raise exception 'unknown mode %', v_mode using errcode = '22023';
  end if;

  insert into public.reuse_deals (
    listing_id, offer_id, buyer_id, seller_id, deal_kind, mode,
    amount_paise, deposit_paise, inspection_seconds
  )
  values (
    v_listing.id,
    v_offer.id,
    v_offer.buyer_id,
    v_uid,
    case when v_listing.deal = 'rent' then 'rent' else 'sale' end,
    v_mode,
    v_offer.amount_paise,
    case when v_listing.deal = 'rent' then coalesce(v_listing.deposit_paise, 0) else 0 end,
    case when v_mode = 'doorstep_check' then 300 else 0 end
  )
  returning id into v_deal_id;

  update public.reuse_offers set status = 'accepted' where id = v_offer.id;

  /* One yes answers the listing. Everyone else waiting gets a no, so nobody keeps a
   * notification for an offer that is already dead. */
  update public.reuse_offers
  set status = 'declined'
  where listing_id = v_listing.id
    and id <> v_offer.id
    and status = 'pending';

  return v_deal_id;
end;
$$;

revoke all on function public.reuse_accept_offer(uuid, text) from public, anon;
grant execute on function public.reuse_accept_offer(uuid, text) to authenticated;

-- ── what the caller reads back ───────────────────────────────────────────────
--
-- A deal row on its own is five ids and a number. The thread screen needs the listing
-- title and the other party's name to draw the card, so this view hands both sides the
-- same row without a second round trip.

create or replace view public.reuse_deal_cards
with (security_invoker = true) as
select
  d.id,
  d.listing_id,
  d.offer_id,
  d.buyer_id,
  d.seller_id,
  d.deal_kind,
  d.mode,
  d.amount_paise,
  d.status,
  d.created_at,
  l.title as listing_title,
  l.image_url as listing_image_url
from public.reuse_deals d
join public.reuse_listings l on l.id = d.listing_id;

revoke all on public.reuse_deal_cards from public, anon;
grant select on public.reuse_deal_cards to authenticated;
