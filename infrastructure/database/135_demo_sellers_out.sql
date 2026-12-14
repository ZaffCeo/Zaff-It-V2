-- ============================================================================
-- 135 · One real seller, one house shop: the demo sellers leave the storefront
--
-- ── THE PROBLEM THE FOUNDER NAMED ───────────────────────────────────────────
-- The app showed five storefronts. Four of them were seed data — Makrana Super
-- Kirana, Marwar Fresh Mart (twice, one of them a godown) and a QA test shop —
-- and nobody has onboarded on this platform yet. A customer opening the app
-- would have read "5 verified partners in Makrana", which is not true, and the
-- one real shop (ReSha Fashion) was lost in the middle of it.
--
-- But deleting the seed data empties the shelf, and an empty shelf proves
-- nothing either. So the split is:
--
--   · **The products stay.** The grocery/produce catalogue is ours — it is the
--     platform's own dark store. It moves into one house shopfront, `ZAFF-IT
--     Fresh`, which is not a partner and says so.
--   · **The sellers go.** Every store that is not ReSha and not the house is
--     marked `is_demo`, deactivated and removed from every customer surface.
--   · **History survives.** The three old orders on those shops keep their shop
--     name, because a customer's past order must not be edited by a catalogue
--     decision — the RLS policy below lets a customer read a store they have
--     ordered from, even after it is closed.
--
-- ── WHAT "THE PRODUCTS STAY" MEANS EXACTLY ─────────────────────────────────
-- Each product sold by a demo shop is upserted into the house shop at the
-- cheaper of the prices, and its stock is summed, because those shelves were
-- always one inventory wearing four names. The copy is idempotent, so re-running
-- this migration is safe.
--
-- The demo rows themselves are **retired, not deleted**: `order_items` points at
-- them by foreign key, so deleting a row would either fail or (worse) take a
-- past order's line with it. They become `is_available = false` on a store that
-- is inactive — unreachable from every customer path, but still the row a three-
-- week-old order refers to.
--
-- ROLLBACK (data, not just schema — read both halves)
--   -- code
--   drop policy if exists stores_read_ordered_history on public.stores;
--   -- restore the 002 policy body, then:
--   drop function if exists public.store_is_house(uuid);
--   alter table public.stores   drop column if exists is_demo, drop column if exists is_house;
--   alter table public.merchants drop column if exists is_demo, drop column if exists is_house;
--   -- data: the demo store rows are intact (inactive, products retired). Re-activate
--   -- them and re-insert their catalogue from migrations 004/018/099 if a demo
--   -- town is ever wanted again. The house shop keeps the merged catalogue:
--   -- splitting it back into fake shops is not something this file can undo,
--   -- and should not be — that is the point of the migration.
-- ============================================================================

set timezone = 'UTC';

-- 1. Honest flags ------------------------------------------------------------
alter table public.merchants
  add column if not exists is_demo  BOOLEAN NOT NULL DEFAULT false,
  add column if not exists is_house BOOLEAN NOT NULL DEFAULT false;

alter table public.stores
  add column if not exists is_demo  BOOLEAN NOT NULL DEFAULT false,
  add column if not exists is_house BOOLEAN NOT NULL DEFAULT false;

comment on column public.stores.is_demo is
  'Seed/demo shopfront. Never shown to a customer and never counted as a partner. Kept for order history.';
comment on column public.stores.is_house is
  'The platform''s own storefront. Its products are legible to customers; it is not a "verified partner" and must not be counted as one.';

create index if not exists idx_stores_live on public.stores (is_active, is_demo, is_house);

create or replace function public.store_is_house(p_store_id UUID)
returns BOOLEAN
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select s.is_house from public.stores s where s.id = p_store_id), false);
$$;

revoke all on function public.store_is_house(uuid) from public, anon, authenticated;

-- 2. The house shopfront -----------------------------------------------------
-- The godown already is the house catalogue (own supply, `dark_store`), so it
-- becomes the house shop instead of a fifth row. It gets its **own** merchant
-- row rather than inheriting one: the seed's merchants are the demos being
-- removed, and a house shop that silently renames "Marwar Fresh Mart" would
-- leave that name in invoices, payouts and audit rows.
insert into public.merchants (
  id, owner_user_id, business_name, legal_name, phone, kyc_status,
  commission_bps, is_active, is_house, is_demo
) values (
  '13500000-0000-4000-8000-000000000001', null, 'ZAFF-IT Store', null,
  '+919999900000', 'verified', null, true, true, false
)
on conflict (id) do update
  set business_name = 'ZAFF-IT Store',
      is_house      = true,
      is_demo       = false,
      is_active     = true,
      updated_at    = now();

do $$
declare
  v_store UUID;
begin
  select s.id into v_store from public.stores s where s.slug = 'zaff-fresh-godown';

  if v_store is null then
    raise exception '135: house store zaff-fresh-godown not found — apply 018 first';
  end if;

  update public.stores
  set name             = 'ZAFF-IT Fresh',
      merchant_id      = '13500000-0000-4000-8000-000000000001',
      phone            = '+919999900000',
      is_house         = true,
      is_demo          = false,
      is_active        = true,
      is_open          = true,
      fulfillment_type = 'dark_store',
      updated_at       = now()
  where id = v_store;
end $$;

-- 3. Everything that is not ReSha and not the house is a demo shop ------------
update public.stores s
set is_demo = true,
    is_active = false,
    is_open = false,
    updated_at = now()
from public.merchants m
where m.id = s.merchant_id
  and s.is_house = false
  and m.phone <> '+919251361400';   -- ReSha's OTP-verified line, migration 130

update public.merchants m
set is_demo = true,
    is_active = false,
    updated_at = now()
where m.is_house = false
  and m.phone <> '+919251361400';

-- 4. Move the demo catalogues into the house shop ----------------------------
-- Idempotent: the same product upserts to the cheaper price, and stock adds to
-- whatever the house shelf already holds. Demo rows are deleted only after the
-- copy exists, in the same transaction.
do $$
declare
  r          RECORD;
  v_house    UUID;
  v_target   UUID;
  v_stock    INTEGER;
  v_reserved INTEGER;
begin
  select s.id into v_house from public.stores s where s.is_house limit 1;
  if v_house is null then
    raise exception '135: no house store — section 2 did not run';
  end if;

  for r in
    select sp.*
    from public.store_products sp
    join public.stores s on s.id = sp.store_id
    where s.is_demo = true
    order by sp.product_id, sp.selling_price_paise
  loop
    insert into public.store_products (
      store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available
    ) values (
      v_house, r.product_id, r.mrp_paise, r.selling_price_paise, r.max_qty_per_order, r.is_available
    )
    on conflict (store_id, product_id) do update
      set selling_price_paise = least(public.store_products.selling_price_paise, excluded.selling_price_paise),
          mrp_paise           = greatest(public.store_products.mrp_paise, excluded.mrp_paise),
          max_qty_per_order   = greatest(public.store_products.max_qty_per_order, excluded.max_qty_per_order),
          is_available        = public.store_products.is_available or excluded.is_available,
          updated_at          = now()
    returning id into v_target;

    /* Stock is added once, which is also what makes a second run a no-op: after
       the first pass every demo row is retired (`is_available = false`), so there
       is nothing left to carry over. */
    select coalesce(sum(i.on_hand_qty), 0), coalesce(max(i.reserved_qty), 0)
    into v_stock, v_reserved
    from public.inventory i
    where i.store_product_id = r.id and r.is_available = true;

    if v_stock > 0 then
      insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
      values (v_target, v_house, v_stock, least(v_reserved, v_stock))
      on conflict (store_product_id) do update
        set on_hand_qty = public.inventory.on_hand_qty + excluded.on_hand_qty,
            updated_at  = now();
    end if;
  end loop;

  /* Retire, never delete: `order_items.store_product_id` references these rows,
     and a past order's line is not ours to erase. The store is inactive, so the
     rows are invisible; `is_available = false` makes that true even if someone
     reopens a demo shop by hand. */
  update public.store_products sp
  set is_available = false,
      updated_at = now()
  from public.stores s
  where s.id = sp.store_id and s.is_demo = true;
end $$;

-- 5. History keeps its shop name --------------------------------------------
-- A customer can read a store they have actually ordered from, even after it is
-- closed. Without this, every past order on a demo shop would render as the
-- screen's fallback name — editing a customer's own history to suit a
-- catalogue decision.
create index if not exists idx_orders_store_customer
  on public.orders (store_id, customer_id);

drop policy if exists stores_read_active_or_owner on public.stores;
create policy stores_read_active_or_owner on public.stores
  for select to anon, authenticated
  using (
    is_active = true
    or public.is_merchant_owner_of_store(id)
    or public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.store_id = stores.id and o.customer_id = auth.uid()
    )
  );

-- 6. The partner count must be a count of partners ---------------------------
-- "N verified partners in Makrana" is the customer's first impression of the
-- platform. It counts real shops, not the house store and not demo rows.
create or replace function public.count_verified_partners(p_city TEXT DEFAULT 'Makrana')
returns INTEGER
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.stores s
  where s.is_active = true
    and s.is_house = false
    and s.is_demo = false
    and (p_city is null or s.city = p_city);
$$;

revoke all on function public.count_verified_partners(text) from public, anon;
grant execute on function public.count_verified_partners(text) to anon, authenticated;

comment on function public.count_verified_partners(text) is
  'Live storefronts that are actually someone else''s shop. Excludes demo rows and the house store, so the home rail can never claim more partners than exist.'; 

-- 7. ReSha stays exactly as it was ------------------------------------------
-- Asserted rather than assumed: if a future seed renames the phone, this file
-- must fail loudly instead of quietly deactivating the only real seller.
do $$
begin
  if not exists (
    select 1 from public.stores s
    join public.merchants m on m.id = s.merchant_id
    where s.slug = 'resha-fashion'
      and s.is_active = true
      and s.is_demo = false
      and s.is_house = false
      and m.phone = '+919251361400'
  ) then
    raise exception '135: ReSha Fashion is missing or was marked demo — refusing to finish';
  end if;
end $$;
