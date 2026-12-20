-- 200_address_handover_preference.sql
--
-- Why this file exists: the address book has been collecting a delivery note that
-- nothing could store. `AddressBookScreen` writes `delivery_instructions` into
-- *local state* and patches it back onto the row it just inserted, because
-- `public.addresses` has no such column — the field exists in the screen, in the
-- `SavedAddress` type, and in `checkout-create-order`'s zod schema, and nowhere
-- else. Close the app and the note is gone; place the order and the rider never
-- sees it. A customer typing "don't ring the bell, my mother is asleep" is typing
-- into a void.
--
-- So this migration gives the intent two real homes:
--
--   * `addresses.handover_preference` — a choice, not prose: hand it to me, leave
--     it at the gate, or call me. Free text cannot be acted on by a rider under
--     time pressure, and it cannot be checked against the OTP flow; a value out of
--     three can.
--   * `addresses.delivery_instructions` — the note itself, unchanged in meaning,
--     now stored, and capped at 300 characters (the cap the checkout schema
--     already claimed).
--
-- The order keeps its promise with a snapshot: `orders.delivery_address_snapshot`
-- already freezes the address at placement, so a trigger appends both fields to
-- that JSON. That is what the rider reads — what was agreed when the order was
-- placed — not what the address says today after an edit.
--
-- `hand_to_me` is the default on purpose: it is the only preference whose failure
-- mode is "the customer is asked", and every existing address already means it.
--
-- This does NOT weaken the handover. OTP still closes the order for every
-- preference: "leave at the gate" is a place to put the parcel, not a way to skip
-- proof. A chip that bypassed the OTP would hand every rider a way to close a
-- delivery nobody received.

begin;

-- ---------------------------------------------------------------------------
-- 1. The two fields the app has been pretending exist
-- ---------------------------------------------------------------------------

alter table public.addresses
  add column if not exists handover_preference text not null default 'hand_to_me';

alter table public.addresses
  add column if not exists delivery_instructions text;

alter table public.addresses
  drop constraint if exists addresses_handover_preference_ck;
alter table public.addresses
  add constraint addresses_handover_preference_ck
  check (handover_preference in ('hand_to_me', 'leave_at_gate', 'call_on_arrival'));

alter table public.addresses
  drop constraint if exists addresses_delivery_instructions_len_ck;
alter table public.addresses
  add constraint addresses_delivery_instructions_len_ck
  check (delivery_instructions is null or length(delivery_instructions) between 1 and 300);

comment on column public.addresses.handover_preference is
  'How the customer wants the parcel handed over: hand_to_me (default), leave_at_gate, call_on_arrival. A choice, not prose — a rider can act on three values and cannot act on a paragraph. Never bypasses the handover OTP.';
comment on column public.addresses.delivery_instructions is
  'Free-text note for the rider ("gate ke paas cycle hai"), max 300 chars. Snapshotted into orders.delivery_address_snapshot at placement; never sent to a merchant.';

-- ---------------------------------------------------------------------------
-- 2. Freeze both into the order's address snapshot
-- ---------------------------------------------------------------------------

create or replace function public.trg_order_handover_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_preference text;
  v_note text;
begin
  if new.delivery_address_id is null then
    return new;
  end if;

  select a.handover_preference, a.delivery_instructions
    into v_preference, v_note
  from public.addresses a
  where a.id = new.delivery_address_id;

  -- An address deleted between the quote and the insert leaves the snapshot as
  -- the caller built it; there is nothing to add and nothing to fail.
  if v_preference is null then
    return new;
  end if;

  new.delivery_address_snapshot :=
    coalesce(new.delivery_address_snapshot, '{}'::jsonb)
    || jsonb_build_object('handover_preference', v_preference)
    || case
         when v_note is null then '{}'::jsonb
         else jsonb_build_object('delivery_instructions', v_note)
       end;

  return new;
end;
$$;

comment on function public.trg_order_handover_snapshot() is
  'Appends the address''s handover preference and note to orders.delivery_address_snapshot. The snapshot is what the rider reads: what was agreed at placement, not what the address says after a later edit.';

drop trigger if exists trg_order_handover_snapshot on public.orders;
create trigger trg_order_handover_snapshot
  before insert on public.orders
  for each row
  execute function public.trg_order_handover_snapshot();

-- ---------------------------------------------------------------------------
-- 3. Grants — the trigger calls it, nobody else
-- ---------------------------------------------------------------------------

revoke all on function public.trg_order_handover_snapshot() from public, anon, authenticated;

commit;

-- ---------------------------------------------------------------------------
-- Rollback
-- ---------------------------------------------------------------------------
--   begin;
--     drop trigger if exists trg_order_handover_snapshot on public.orders;
--     drop function if exists public.trg_order_handover_snapshot();
--     alter table public.addresses
--       drop constraint if exists addresses_handover_preference_ck,
--       drop constraint if exists addresses_delivery_instructions_len_ck,
--       drop column if exists handover_preference,
--       drop column if exists delivery_instructions;
--   commit;
