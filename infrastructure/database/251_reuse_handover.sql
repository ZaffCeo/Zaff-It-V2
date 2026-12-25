-- ============================================================================
-- 251 — ReUse: the handover PIN actually exists, and a deal can finish.
--
-- WHAT WAS MISSING
-- ----------------
-- 179 shipped `reuse_handshakes` and `reuse_verify_handshake`, and 196 shipped
-- `reuse_accept_offer`, which creates the deal. Nothing ever created a handshake row,
-- so `reuse_verify_handshake` always answered `no_pin`, and nothing ever moved a deal
-- off its default status. A buyer and seller could agree a price and then the app had
-- no next step at all: the strip said "Deal agreed" for ever.
--
-- This migration adds the missing half:
--
--   * `reuse_handshake_issue(deal_id)` — the **buyer** asks for a fresh 4-digit PIN.
--     The PIN is generated here, stored only as salted SHA-256, and returned in the
--     response once — it is never written in clear and cannot be read back later.
--     Asking again rotates the PIN (and clears the attempt counter), so a buyer who
--     closed the app is not locked out of their own handover.
--   * `reuse_verify_handshake(deal_id, pin)` — now closes the loop: when the buyer
--     and the seller have both entered the right PIN, the deal moves to `released`
--     and both sides hear about it through `notifications` (kind `reuse_deal`, body
--     from 196's `reuse_notification_body('released', …)`).
--
-- WHAT "released" MEANS HERE
-- --------------------------
-- No money moves in ReUse (customer copy already says "Pay at handover — nothing is
-- charged in the app yet"). `released` means **handover confirmed on both sides**,
-- not a payment captured. When a real hold exists (Razorpay), this is the moment it
-- would capture — the state name is kept because the schema is public.
--
-- SECURITY
-- --------
-- Both functions are `security definer` with `auth.uid()` checks inside: only the
-- deal's buyer may issue a PIN, only the two parties may verify, five wrong tries
-- lock the PIN for ten minutes (179's rule), and `reuse_handshakes` stays unreadable
-- by every client role.
-- ============================================================================

create or replace function public.reuse_handshake_issue(p_deal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.reuse_deals;
  v_pin text;
  v_salt text;
  v_rnd integer;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  select * into d from public.reuse_deals where id = p_deal_id for update;
  if d.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  /* The PIN belongs to the buyer: they read it aloud at the handover. */
  if d.buyer_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_yours');
  end if;
  if d.status <> 'held' then
    return jsonb_build_object('ok', false, 'reason', 'not_open');
  end if;

  /* 0000–9999 from real random bytes, zero-padded so "0042" is still four digits. */
  v_rnd := (
    get_byte(gen_random_bytes(1), 0)::integer
    + get_byte(gen_random_bytes(1), 0)::integer * 256
  ) % 10000;
  v_pin := lpad(v_rnd::text, 4, '0');
  v_salt := encode(gen_random_bytes(16), 'hex');

  insert into public.reuse_handshakes (deal_id, pin_hash, salt)
  values (d.id, encode(digest(v_salt || v_pin, 'sha256'), 'hex'), v_salt)
  on conflict (deal_id) do update
    set pin_hash = excluded.pin_hash,
        salt = excluded.salt,
        attempts = 0,
        locked_until = null;

  return jsonb_build_object('ok', true, 'pin', v_pin);
end;
$$;

revoke all on function public.reuse_handshake_issue(uuid) from public, anon, authenticated;
grant execute on function public.reuse_handshake_issue(uuid) to authenticated;

create or replace function public.reuse_verify_handshake(p_deal_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  h public.reuse_handshakes;
  d public.reuse_deals;
  computed text;
  i_am_buyer boolean;
  v_both boolean;
  v_lang text;
  v_title text;
begin
  select * into d from public.reuse_deals where id = p_deal_id;
  if d.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  i_am_buyer := d.buyer_id = auth.uid();
  if not i_am_buyer and d.seller_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_yours');
  end if;

  /* A malformed PIN is not a guess: refuse it without spending one of the five. */
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;

  select * into h from public.reuse_handshakes where deal_id = p_deal_id;
  if h.deal_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_pin');
  end if;
  if h.locked_until is not null and h.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;

  computed := encode(digest(h.salt || p_pin, 'sha256'), 'hex');
  if computed <> h.pin_hash then
    update public.reuse_handshakes
    set attempts = attempts + 1,
        /* Five wrong guesses locks the PIN for ten minutes: a 4-digit secret is
         * 10,000 guesses, which is a minute of scripting without this. */
        locked_until = case when attempts + 1 >= 5 then now() + interval '10 minutes' else null end
    where deal_id = p_deal_id;
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;

  update public.reuse_handshakes
  set confirmed_by_buyer = confirmed_by_buyer or i_am_buyer,
      confirmed_by_seller = confirmed_by_seller or not i_am_buyer,
      attempts = 0,
      locked_until = null
  where deal_id = p_deal_id;

  select * into h from public.reuse_handshakes where deal_id = p_deal_id;
  v_both := h.confirmed_by_buyer and h.confirmed_by_seller;

  if v_both and d.status = 'held' then
    update public.reuse_deals
    set status = 'released', updated_at = now()
    where id = p_deal_id and status = 'held';

    /* Notifications are nice, never load-bearing: a failed insert must not undo a
     * handover the two people already confirmed. */
    begin
      select l.title into v_title from public.reuse_listings l where l.id = d.listing_id;

      select p.preferred_language into v_lang from public.profiles p where p.id = d.buyer_id;
      insert into public.notifications (user_id, kind, title, body, data)
      values (
        d.buyer_id,
        'reuse_deal',
        coalesce(v_title, 'Zaff ReUse'),
        public.reuse_notification_body('released', v_lang, d.amount_paise),
        jsonb_build_object(
          'screen', 'ReUse',
          'listing_id', d.listing_id,
          'deal_id', d.id,
          'amount_paise', d.amount_paise,
          'status', 'released'
        )
      );

      select p.preferred_language into v_lang from public.profiles p where p.id = d.seller_id;
      insert into public.notifications (user_id, kind, title, body, data)
      values (
        d.seller_id,
        'reuse_deal',
        coalesce(v_title, 'Zaff ReUse'),
        public.reuse_notification_body('released', v_lang, d.amount_paise),
        jsonb_build_object(
          'screen', 'ReUse',
          'listing_id', d.listing_id,
          'deal_id', d.id,
          'amount_paise', d.amount_paise,
          'status', 'released'
        )
      );
    exception
      when others then
        raise warning 'reuse handshake notification failed for deal %: %', p_deal_id, sqlerrm;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'both_confirmed', v_both,
    'released', v_both
  );
end;
$$;

/* EXECUTE goes to PUBLIC by default in Postgres, so revoking from `anon` alone leaves
 * the grant alive for every role. Revoke from PUBLIC first, then grant the one caller. */
revoke all on function public.reuse_verify_handshake(uuid, text) from public, anon;
grant execute on function public.reuse_verify_handshake(uuid, text) to authenticated;

comment on function public.reuse_handshake_issue(uuid) is
  'Buyer-only: generate (or rotate) the 4-digit handover PIN and return it once. Only a salted hash is stored.';
comment on function public.reuse_verify_handshake(uuid, text) is
  'Either party enters the handover PIN; when both have entered it the deal moves to released and both are notified.';
