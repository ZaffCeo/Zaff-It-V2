-- ============================================================================
-- 132 · Merchant self-serve: claim the shop, put a product on the shelf
--
-- ── THE QUESTION THIS ANSWERS ───────────────────────────────────────────────
-- "ReSha ko apne products upload karne kaise dein?" Today the answer is: they
-- cannot. Three separate things block it, and only the third is a UI problem.
--
--   1. `merchants.owner_user_id` is null for every seeded shop, so nobody is a
--      merchant. `is_merchant_owner_of_store()` therefore returns false for
--      everyone but an admin, and every write policy that matters is gated on it.
--   2. `products` is **admin-only** (`products_admin_write`). A merchant can add
--      a row to `store_products` for a product that already exists, but cannot
--      create a product at all — so a shop with a new item is stuck.
--   3. There is no screen that creates a product. `MerchantInventoryScreen` edits
--      stock and prices of rows that already exist.
--
-- Opening `products` to merchants through RLS is the wrong fix, and worth saying
-- out loud: `products` is one global table shared by every shop. A merchant
-- INSERT policy could not stop Shop A editing Shop B's product name, and it could
-- not stop a duplicate of the same SKU appearing under a different id — which is
-- exactly what makes search and `get_store_catalogue` unreliable. So the write
-- goes through a SECURITY DEFINER function that does the find-or-create itself:
-- same name + same category ⇒ reuse the existing product row (two shops selling
-- Amul Taaza should share it), otherwise create one with a generated SKU.
--
-- ── CLAIMING, AND WHY IT IS NOT A LAND GRAB ─────────────────────────────────
-- `merchant_claim_account()` reads the phone **from `auth.users`**, not from a
-- request parameter. That row only exists after Supabase verified the number by
-- OTP, so typing someone else's shop phone into a form achieves nothing: the
-- caller's own verified phone has to match the merchant row. The claim is
-- one-shot (`where owner_user_id is null`), idempotent for the same user, and
-- refuses when two merchant rows share the number rather than picking one.
-- A human can still do it from the admin console; this is the self-serve path.
--
-- ── WHAT THIS FILE DOES NOT DO ──────────────────────────────────────────────
--   · Photos. `store_products.primary_image_asset_id` and
--     `attach_store_product_photo()` live in 097, which is not applied in
--     production; until the media registry is deployed the merchant can add an
--     item but not a picture. The screen says so instead of pretending.
--   · Prices after creation. `store_products_merchant_or_admin_write` already
--     allows an owner to update `selling_price_paise`, and 079/080 keep an audit
--     trail and refuse 10× swings. Nothing to add here.
--   · New categories. Admin-only by design (a category is a taxonomical decision,
--     not a shop's). A merchant who leaves the field empty lands in `Other`.
--
-- ROLLBACK
--   drop function if exists public.merchant_create_product(uuid, text, uuid, int, int, text, int, text, int);
--   drop function if exists public.merchant_my_stores();
--   drop function if exists public.merchant_claim_account();
-- ============================================================================

set timezone = 'UTC';

-- 1. Claim the shop with the account whose phone the merchant registered -------
create or replace function public.merchant_claim_account()
returns jsonb
language plpgsql
security definer
set search_path = public
/*
 * DEFINER because the write it performs is the one thing RLS cannot grant: the
 * policy on `merchants` needs `owner_user_id = auth.uid()` to already be true,
 * which is the very column being set. Every other merchant write in this schema
 * then flows from owning the row.
 *
 * The only thing the caller controls is being signed in. The phone comes from
 * `auth.users`, which is out of the caller's reach.
 */
as $$
declare
  v_uid       uuid := auth.uid();
  v_phone     text;
  v_digits    text;
  v_merchant  public.merchants%rowtype;
  v_matches   int;
  v_stores    jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using
      errcode = 'P0001',
      hint = 'Sign in with the shop phone number first.';
  end if;

  select u.phone into v_phone from auth.users u where u.id = v_uid;

  if v_phone is null or length(regexp_replace(v_phone, '\D', '', 'g')) < 10 then
    raise exception 'no_verified_phone' using
      errcode = 'P0001',
      hint = 'This account has no OTP-verified phone number.';
  end if;

  /* Last ten digits: +91 92513 61400, 919251361400 and 9251361400 are the same
     shop, and a seeded row written before E.164 normalisation must still match. */
  v_digits := right(regexp_replace(v_phone, '\D', '', 'g'), 10);

  select count(*) into v_matches
  from public.merchants m
  where right(regexp_replace(m.phone, '\D', '', 'g'), 10) = v_digits
    and m.is_active;

  if v_matches = 0 then
    raise exception 'no_merchant_for_phone' using
      errcode = 'P0001',
      hint = 'No shop is registered on this number. Ask ZAFF-IT support to add it.';
  end if;

  if v_matches > 1 then
    raise exception 'ambiguous_merchant' using
      errcode = 'P0001',
      hint = 'More than one shop uses this number — support has to pick the right one.';
  end if;

  select * into v_merchant
  from public.merchants m
  where right(regexp_replace(m.phone, '\D', '', 'g'), 10) = v_digits
    and m.is_active;

  if v_merchant.owner_user_id is not null and v_merchant.owner_user_id <> v_uid then
    raise exception 'already_claimed' using
      errcode = 'P0001',
      hint = 'This shop is already linked to another account.';
  end if;

  update public.merchants
     set owner_user_id = v_uid
   where id = v_merchant.id
     and owner_user_id is null;

  /* A customer who turns out to be a shopkeeper switches app, not accounts: the
     role is *added* to `user_roles`, never replaced, so an admin testing a claim
     does not lose the console and a rider who also owns a shop keeps both.
     `user_roles.user_id` references `profiles`, and a brand-new auth user may not
     have one yet, so the profile is created first — with the shop's name, because
     the column is NOT NULL and "Merchant" as a person's name would be a lie. */
  insert into public.profiles (id, full_name)
  values (v_uid, v_merchant.business_name)
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (v_uid, 'merchant')
  on conflict (user_id, role) do nothing;

  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'slug', s.slug) order by s.name), '[]'::jsonb)
    into v_stores
  from public.stores s
  where s.merchant_id = v_merchant.id;

  return jsonb_build_object(
    'merchant_id',   v_merchant.id,
    'business_name', v_merchant.business_name,
    'kyc_status',    v_merchant.kyc_status,
    'stores',        v_stores
  );
end;
$$;

comment on function public.merchant_claim_account() is
  'Links the signed-in account to the shop registered on its OTP-verified phone. One-shot, idempotent for the same user.';

revoke all on function public.merchant_claim_account() from public, anon;
grant execute on function public.merchant_claim_account() to authenticated;

-- 2. Which shop(s) may this account put products into? ------------------------
create or replace function public.merchant_my_stores()
returns table (id uuid, name text, slug text, merchant_name text)
language sql
stable
security definer
set search_path = public
as $$
  /* DEFINER + the owner check in the WHERE clause, because the plain `stores`
     select policy answers "is this store active" for customers too — a merchant
     reading `stores` directly sees every shop in the zone, not theirs. */
  select s.id, s.name, s.slug, m.business_name
  from public.stores s
  join public.merchants m on m.id = s.merchant_id
  where m.owner_user_id = auth.uid()
  order by s.name;
$$;

revoke all on function public.merchant_my_stores() from public, anon;
grant execute on function public.merchant_my_stores() to authenticated;

-- 3. Put a product on the shelf ----------------------------------------------
create or replace function public.merchant_create_product(
  p_store_id      uuid,
  p_name          text,
  p_mrp_paise     integer,
  p_selling_paise integer,
  p_category_id   uuid    default null,
  p_unit_label    text    default '1 piece',
  p_on_hand       integer default 0,
  p_sku           text    default null,
  p_gst_bps       integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
/*
 * The one write a merchant needs that RLS cannot express, because `products` is a
 * shared table and a policy cannot say "create it only if nobody has it yet".
 *
 * Validation is done here rather than left to the CHECK constraints so the shop
 * gets a sentence it can act on ("Price cannot be more than MRP") instead of
 * `23514: new row for relation "store_products" violates check constraint`.
 * The constraints still run afterwards — this function relaxes nothing.
 */
as $$
declare
  v_name      text := btrim(coalesce(p_name, ''));
  v_slug_base text;
  v_category  uuid := p_category_id;
  v_product   uuid;
  v_reused    boolean := false;
  v_sku       text := nullif(btrim(coalesce(p_sku, '')), '');
  v_sp        uuid;
  v_inv       uuid;
begin
  if not (public.is_merchant_owner_of_store(p_store_id) or public.is_admin()) then
    raise exception 'not_your_store' using
      errcode = '42501',
      hint = 'This account does not own that store.';
  end if;

  if length(v_name) < 2 then
    raise exception 'name_too_short' using
      errcode = 'P0001', hint = 'Product name needs at least two characters.';
  end if;
  if length(v_name) > 120 then
    raise exception 'name_too_long' using
      errcode = 'P0001', hint = 'Product name is longer than 120 characters.';
  end if;

  if p_mrp_paise is null or p_mrp_paise <= 0 then
    raise exception 'mrp_required' using
      errcode = 'P0001', hint = 'Enter the MRP in paise (₹1 = 100).';
  end if;
  if p_selling_paise is null or p_selling_paise <= 0 then
    raise exception 'price_required' using
      errcode = 'P0001', hint = 'Enter the selling price in paise.';
  end if;
  if p_selling_paise > p_mrp_paise then
    raise exception 'price_above_mrp' using
      errcode = 'P0001', hint = 'Selling price cannot be more than MRP.';
  end if;
  if coalesce(p_on_hand, 0) < 0 then
    raise exception 'negative_stock' using
      errcode = 'P0001', hint = 'Stock cannot be negative.';
  end if;
  if coalesce(p_gst_bps, 0) < 0 or coalesce(p_gst_bps, 0) > 2800 then
    raise exception 'gst_out_of_range' using
      errcode = 'P0001', hint = 'GST is in basis points: 5% = 500, 18% = 1800.';
  end if;

  /* No category given ⇒ `Other`. Created once, shared by every shop that skips
     the field, so the catalogue never gets "Other", "other" and "Misc". */
  if v_category is null then
    select id into v_category from public.categories where slug = 'uncategorised';
    if v_category is null then
      insert into public.categories (name, slug, sort_order, is_active)
      values ('Other', 'uncategorised', 999, true)
      on conflict (slug) do update set name = excluded.name
      returning id into v_category;
    end if;
  else
    if not exists (select 1 from public.categories c where c.id = v_category and c.is_active) then
      raise exception 'unknown_category' using
        errcode = 'P0001', hint = 'That category does not exist or is switched off.';
    end if;
  end if;

  /* One name, one row, per shop. The find-or-create below is keyed on
     name + category, which means a shop that types an existing name while
     pointing at a different category would get a *second* "Silk Naqab" in its
     own catalogue — two rows, different prices, and no way for the owner to see
     which one a customer bought. Caught by the replay test, not by reading. */
  if exists (
    select 1
    from public.store_products sp
    join public.products p on p.id = sp.product_id
    where sp.store_id = p_store_id
      and lower(btrim(p.name)) = lower(v_name)
  ) then
    raise exception 'name_already_on_shelf' using
      errcode = 'P0001',
      hint = 'You already sell a product with this name — change its price or stock instead.';
  end if;

  /* Find-or-create. Same name in the same category is the same thing to a
     customer, so two shops listing "Amul Taaza 500ml" share one row — which is
     what keeps search, ratings and the price comparison across shops honest. */
  select p.id into v_product
  from public.products p
  where lower(btrim(p.name)) = lower(v_name)
    and p.category_id = v_category
    and p.is_active
  limit 1;

  if v_product is not null then
    v_reused := true;
  else
    if v_sku is not null and exists (select 1 from public.products p where p.sku = v_sku) then
      raise exception 'sku_in_use' using
        errcode = 'P0001', hint = 'That SKU already belongs to another product.';
    end if;

    v_sku := coalesce(
      v_sku,
      'M-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
    );
    v_slug_base := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g'));
    v_slug_base := btrim(v_slug_base, '-');

    insert into public.products (
      category_id, sku, name, slug, unit_label, gst_bps, is_active
    )
    values (
      v_category,
      v_sku,
      v_name,
      /* Six hex characters make the slug unique without a retry loop; the name
         itself is what a customer and a search engine read. */
      coalesce(nullif(v_slug_base, ''), 'product') || '-' || substr(md5(gen_random_uuid()::text), 1, 6),
      coalesce(nullif(btrim(coalesce(p_unit_label, '')), ''), '1 piece'),
      coalesce(p_gst_bps, 0),
      true
    )
    returning id into v_product;
  end if;

  if exists (select 1 from public.store_products sp where sp.store_id = p_store_id and sp.product_id = v_product) then
    raise exception 'already_on_shelf' using
      errcode = 'P0001',
      hint = 'This product is already in your store — change its price or stock instead.';
  end if;

  insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)
  values (p_store_id, v_product, p_mrp_paise, p_selling_paise, true)
  returning id into v_sp;

  insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
  values (v_sp, p_store_id, coalesce(p_on_hand, 0), 0, greatest(2, ceil(coalesce(p_on_hand, 0) * 0.2)::int))
  returning id into v_inv;

  return jsonb_build_object(
    'product_id',       v_product,
    'store_product_id', v_sp,
    'inventory_id',     v_inv,
    'reused_product',   v_reused,
    'sku',              (select p.sku from public.products p where p.id = v_product)
  );
end;
$$;

comment on function public.merchant_create_product(uuid, text, integer, integer, uuid, text, integer, text, integer) is
  'Adds a product to a store the caller owns: find-or-create the shared product row, then the shelf row and its stock.';

revoke all on function public.merchant_create_product(uuid, text, integer, integer, uuid, text, integer, text, integer)
  from public, anon;
grant execute on function public.merchant_create_product(uuid, text, integer, integer, uuid, text, integer, text, integer)
  to authenticated;
