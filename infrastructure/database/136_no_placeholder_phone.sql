-- ============================================================================
-- 136 · No invented phone numbers — and Zaff Fresh becomes a seller we register
--
-- ── WHAT THE FOUNDER SAID ──────────────────────────────────────────────────
-- "Koi number nahi daalo — zaff fresh jo ki apna fruits ka kaam hai, usko bhi
--  ham as a seller operate karenge after registration."
--
-- Two instructions, and both are about not pretending:
--
--   1. **No number.** Migration 135 gave the house shop `+919999900000` so the
--      NOT NULL column would be satisfied. That is a fake phone number attached
--      to a real business — the exact kind of placeholder that later gets dialled
--      by a rider or printed on an invoice. It goes, and the columns allow it to
--      go.
--   2. **Zaff Fresh is not a permanent exception.** It is our own fruits
--      business, and it will be operated on this platform as a seller, by us,
--      once we have registered. So `is_house` stops meaning "never a seller" and
--      starts meaning **"ours, not yet registered"**: not a partner, not in the
--      stores-near-you rail, no phone. `claim_house_store()` is the handoff —
--      it attaches the shop to an admin's own verified account, brings the phone
--      with it, flips `is_house` off, and from that moment the shop is an
--      ordinary seller with the ordinary rules (5% commission included: the
--      ledger must not need a special case for a shop we happen to own).
--
-- ── WHY PHONE BECOMES NULLABLE, NOT EMPTY ──────────────────────────────────
-- An empty string passes every `NOT NULL` check and fails every `tel:` link,
-- every rider call button and every regex. NULL means "we have not registered
-- this number yet", and the UI already renders it as `—` / `phone missing`. The
-- self-serve claim (`merchant_claim_account`, 132) matches on the phone, so it
-- cannot claim this shop until the number exists — which is exactly right: the
-- number comes from registering, not from typing one in.
--
-- ROLLBACK
--   drop function if exists public.claim_house_store(text);
--   update public.merchants set phone = '+919829000102' where id = '13500000-0000-4000-8000-000000000001';
--   update public.stores    set phone = '+919829000102' where slug = 'zaff-fresh-godown';
--   -- then restore NOT NULL, after proving no other row is null:
--   alter table public.merchants alter column phone set not null;
--   alter table public.stores    alter column phone set not null;
-- ============================================================================

set timezone = 'UTC';

-- 1. A number we do not have is NULL, not a placeholder ------------------------
alter table public.merchants alter column phone drop not null;
alter table public.stores    alter column phone drop not null;

comment on column public.merchants.phone is
  'OTP-verified shop line. NULL = not registered yet (the platform''s own shop before onboarding). Never a placeholder number.';
comment on column public.stores.phone is
  'Line the rider calls. NULL = not registered yet. Never a placeholder number.';

update public.merchants
set phone = null,
    updated_at = now()
where is_house = true
   or phone = '+919999900000';

update public.stores
set phone = null,
    updated_at = now()
where is_house = true
   or phone = '+919999900000';

-- 2. `is_house` now means "ours, not yet registered" -------------------------
comment on column public.stores.is_house is
  'Run by the platform and not yet registered as a seller. Not a partner, not in the stores rail, no phone. claim_house_store() flips this off and the shop becomes an ordinary seller.';
comment on column public.merchants.is_house is
  'Same meaning as stores.is_house: our own business before it is registered on the platform.';

-- 3. The registration handoff -------------------------------------------------
create or replace function public.claim_house_store(p_store_slug TEXT DEFAULT 'zaff-fresh-godown')
returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user    UUID := auth.uid();
  v_phone   TEXT;
  v_store   public.stores%rowtype;
  v_merchant UUID;
begin
  /* Admin-only on purpose. A shop with no phone cannot be claimed by phone
     matching, so the alternative would be "first person to ask" — which is how
     a platform loses its own storefront. The founder's account is the admin. */
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select u.phone into v_phone from auth.users u where u.id = v_user;
  if v_phone is null or length(trim(v_phone)) = 0 then
    raise exception 'no_verified_phone: sign in with the shop number first';
  end if;

  select * into v_store from public.stores s where s.slug = p_store_slug for update;
  if not found then
    raise exception 'no_store_for_slug: %', p_store_slug;
  end if;
  if v_store.is_house = false then
    raise exception 'not_a_house_store: % is already a seller shop', p_store_slug;
  end if;

  v_merchant := v_store.merchant_id;

  /* One line, one shop. The self-serve claim (132) refuses when two merchants
     share a number, so registering our own shop must not create that state. */
  if exists (
    select 1 from public.merchants m
    where m.phone = v_phone and m.id <> v_merchant
  ) then
    raise exception 'phone_taken: % already belongs to another shop', v_phone;
  end if;

  update public.merchants
  set phone = v_phone,
      owner_user_id = v_user,
      is_house = false,
      is_active = true,
      kyc_status = 'verified',
      updated_at = now()
  where id = v_merchant;

  update public.stores
  set phone = v_phone,
      is_house = false,
      is_active = true,
      updated_at = now()
  where id = v_store.id;

  perform public.record_audit_log(
    v_user, 'admin', 'house_store_claimed', 'stores', v_store.id,
    jsonb_build_object('is_house', true, 'phone', null),
    jsonb_build_object('is_house', false, 'phone', v_phone, 'merchant_id', v_merchant)
  );

  return jsonb_build_object(
    'ok', true,
    'store_id', v_store.id,
    'store_slug', v_store.slug,
    'merchant_id', v_merchant,
    'phone', v_phone
  );
end;
$$;

revoke all on function public.claim_house_store(text) from public, anon;
grant execute on function public.claim_house_store(text) to authenticated;

comment on function public.claim_house_store(text) is
  'Registers the platform''s own shop as a seller: attaches it to the admin''s verified account, takes that phone, flips is_house off. One shot, audited.';

-- 4. Assertions ---------------------------------------------------------------
do $$
declare
  v_bad INTEGER;
begin
  /* No placeholder survives anywhere — not in a merchant, not in a store. The
     specific number is banned, and so is any all-same-digit dialler test. */
  select count(*) into v_bad
  from public.merchants
  where phone is not null
    and (phone = '+919999900000' or phone ~ '^\+91(.)\1{9}$');

  select v_bad + count(*) into v_bad
  from public.stores
  where phone is not null
    and (phone = '+919999900000' or phone ~ '^\+91(.)\1{9}$');

  if v_bad > 0 then
    raise exception '136: % placeholder phone number(s) still in the database', v_bad;
  end if;

  /* And the shop we are about to operate ourselves is still ours and still
     reachable — a migration that hides the founder's own catalogue is a bug. */
  if not exists (
    select 1 from public.stores
    where slug = 'zaff-fresh-godown' and is_active = true and is_demo = false
  ) then
    raise exception '136: the house shop is missing or inactive';
  end if;
end $$;
