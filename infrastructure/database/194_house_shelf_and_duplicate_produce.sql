-- 194 — the house shelf has no subscription, and a shelf does not sell Brinjal twice
--
-- Two decisions, both taken because a seed file could not tell the difference
-- between the platform's own shop and a merchant's shop.
--
-- ── 1. The house shop is not on a plan ─────────────────────────────────────
--
-- `137_seller_plans_trial.sql` caps a shop at its subscription's SKU limit, and a
-- shop with no subscription at `seller_free_sku_limit()` (30). That is a *billing*
-- rule: it exists so a merchant on the free tier cannot list the whole catalogue
-- for nothing.
--
-- `zaff-fresh-godown` is not a merchant. `135_demo_sellers_out.sql` made it the
-- house shopfront (`stores.is_house`), the platform's own dark store, and it will
-- never have a subscription or an invoice. Capping our own shelf at thirty items
-- because a billing table has no row for us is a category error, and it is the
-- reason `163_seed_catalog_grocery.sql` (35 SKUs) has never applied: the trigger
-- refuses the thirteenth listing into a shop that already had eighteen.
--
-- This is deliberately NOT what 169 refused to do. 169 was offered "lift the
-- BillingGuard for the platform's own storefronts" as a trick to stuff a *paid
-- partner* shop past its cap, and said no, correctly. Here the shop has no plan to
-- bend: the exemption is keyed on `store_is_house()`, which is true for exactly
-- one shop, and false forever for every merchant.
--
-- The body below is the same one `137_seller_plans_trial.sql` now carries. It is
-- repeated here because the deployed database has already run 137 with the old
-- body and will never run it again — a fresh build gets it at 137, an existing one
-- gets it here. `seller-sku-limit-house.test.ts` compares the two texts.
--
-- ROLLBACK
--   -- restore the 137 body of seller_sku_limit() (the plan lookup and
--   -- `seller_free_sku_limit()` default), then expect 163 to need the cap-aware
--   -- distribution 169 uses before it can apply again.
--
-- ── 2. A shelf does not sell the same Brinjal at two prices ───────────────
--
-- `183_master_catalogue_expansion.sql` added fifteen "Local Farm" rows to Fruits &
-- Veggies. Every one of them already exists on that shelf, with Hindi names and
-- listings, from `099_fruits_veg_expansion.sql` and `018_zaff_fresh_godown.sql`:
--
--     183: zafcat-local-farm-brinjal-baingan-500-g   'Brinjal Baingan'   500 g
--     099: zaff-fresh-brinjal-500g                   'Zaff Fresh Brinjal (Baingan)'  500 g
--
-- So the customer sees two Brinjals, at two prices, in one category — the exact
-- thing the catalogue rules exist to prevent ("a second SKU for the same packet
-- would have shown the customer the same product twice", 163's own header). They
-- were never listed in any shop either, which is why
-- `fresh_produce_shelf.sql` F4 counts them as "listed but not buyable".
--
-- The duplicate rows go. Only rows nothing references are removed: a product a
-- shop lists, stocks or has sold is not a duplicate to delete quietly, it is a
-- merge, and merges are not a migration's business.

set timezone = 'UTC';

-- ── 1. the house shop is not a subscriber ───────────────────────────────────

create or replace function public.seller_sku_limit(p_store_id UUID)
returns INTEGER
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan public.seller_subscriptions%rowtype;
  v_limit INTEGER;
begin
  if public.store_is_house(p_store_id) then
    return 1000000;   -- the house shelf: unbilled, so uncapped
  end if;

  select * into v_plan from public.seller_plan_now(p_store_id);
  if not found or v_plan.id is null then
    return public.seller_free_sku_limit();
  end if;

  select p.sku_limit into v_limit from public.subscription_plans p where p.key = v_plan.plan_key;
  return coalesce(v_limit, 1000000);   -- NULL on Elite = effectively unlimited
end;
$$;

comment on function public.seller_sku_limit(uuid) is
  'SKU allowance for a shop: the house shop is unbilled and unlimited, a merchant is capped by its plan (137).';

revoke all on function public.seller_sku_limit(uuid) from public, anon, authenticated;
grant execute on function public.seller_sku_limit(uuid) to service_role;

-- ── 2. the duplicate produce rows ───────────────────────────────────────────

do $mig$
declare
  v_dupes constant text[] := array[
    'zafcat-local-farm-onion-pyaz-1-kg',
    'zafcat-local-farm-potato-aloo-1-kg',
    'zafcat-local-farm-tomato-tamatar-500-g',
    'zafcat-local-farm-green-chilli-hari-mirch-100-g',
    'zafcat-local-farm-coriander-dhaniya-100-g',
    'zafcat-local-farm-ginger-adrak-250-g',
    'zafcat-local-farm-garlic-lehsun-250-g',
    'zafcat-local-farm-banana-kela-1-dozen',
    'zafcat-local-farm-apple-shimla-1-kg',
    'zafcat-local-farm-lemon-nimbu-4-pc',
    'zafcat-local-farm-cucumber-kheera-500-g',
    'zafcat-local-farm-spinach-palak-250-g',
    'zafcat-local-farm-cauliflower-gobhi-1-pc',
    'zafcat-local-farm-carrot-gajar-500-g',
    'zafcat-local-farm-brinjal-baingan-500-g'
  ];
  v_deleted integer;
  v_kept    integer;
begin
  with targets as (
    select p.id
      from public.products p
     where p.slug = any (v_dupes)
       -- nothing a customer has touched: no listing, no stock, no order line
       and not exists (select 1 from public.store_products sp where sp.product_id = p.id)
       and not exists (select 1 from public.order_items oi where oi.product_id = p.id)
  )
  delete from public.products p
   using targets t
   where p.id = t.id;

  get diagnostics v_deleted = row_count;

  select count(*) into v_kept from public.products p where p.slug = any (v_dupes);

  raise notice '194: removed % duplicate produce row(s); % left because something references them',
    v_deleted, v_kept;
end
$mig$;
