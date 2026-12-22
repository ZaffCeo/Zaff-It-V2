-- 170_beverages.sql — cold drinks, cans, juices, water
--
-- Four categories the kirana shelf was missing entirely. The interesting part is
-- not the SKUs, it is where they land: `plan_sku_limit` caps a store with no paid
-- plan at 30 SKUs (see 169), and every store in the pilot is on the free tier.
-- So this migration does not "seed every store" — it fills the free slots that
-- already exist, largest store first, and records what it could not place.
--
-- Run it twice and the second run is a no-op: every insert is guarded on the
-- natural key, and the slot arithmetic is recomputed from the live table.

-- ── categories ────────────────────────────────────────────────────────────────
-- Everything below runs in one transaction, because the staging tables are
-- declared `on commit drop`: outside a transaction block each bare CREATE commits
-- on its own and drops the table immediately, so the very next `insert into` the
-- staging table failed with `relation ... does not exist`.
begin;
insert into public.categories (name, slug, sort_order, is_active)
values
  ('Cold Drinks', 'cold-drinks', 130, true),
  ('Cans & Energy', 'beverage-cans', 131, true),
  ('Juices', 'juices', 132, true),
  ('Packaged Water', 'packaged-water', 133, true)
on conflict (slug) do update
  set name = excluded.name,
      sort_order = excluded.sort_order,
      is_active = true,
      updated_at = now();

-- ── the SKUs ──────────────────────────────────────────────────────────────────
create temporary table _bev (
  sku text primary key,
  category_slug text not null,
  name text not null,
  brand text not null,
  unit_label text not null,
  mrp_paise int not null,
  selling_price_paise int not null,
  description text not null
) on commit drop;

insert into _bev values
  ('BEV-COKE-750', 'cold-drinks', 'Coca-Cola 750 ml', 'Coca-Cola', '750 ml', 4500, 4000, 'Chilled original-taste cola in a 750 ml PET bottle. Serve cold.'),
  ('BEV-PEPSI-750', 'cold-drinks', 'Pepsi 750 ml', 'Pepsi', '750 ml', 4500, 4000, 'Chilled cola in a 750 ml PET bottle. Serve cold.'),
  ('BEV-THUMS-750', 'cold-drinks', 'Thums Up 750 ml', 'Thums Up', '750 ml', 4500, 4000, 'Strong masala cola in a 750 ml PET bottle. Serve cold.'),
  ('BEV-SPRITE-750', 'cold-drinks', 'Sprite 750 ml', 'Sprite', '750 ml', 4500, 4000, 'Lemon-lime clear drink in a 750 ml PET bottle. Serve cold.'),
  ('BEV-FANTA-750', 'cold-drinks', 'Fanta Orange 750 ml', 'Fanta', '750 ml', 4500, 4000, 'Orange-flavoured fizzy drink in a 750 ml PET bottle. Serve cold.'),
  ('BEV-MAAZA-600', 'cold-drinks', 'Maaza Mango 600 ml', 'Maaza', '600 ml', 5500, 5000, 'Mango fruit drink, ready to serve, 600 ml bottle.'),
  ('BEV-STING-250', 'cold-drinks', 'Sting Energy 250 ml', 'Sting', '250 ml', 2500, 2000, 'Caffeinated energy drink, 250 ml bottle.'),
  ('BEV-COKE-CAN', 'beverage-cans', 'Coca-Cola Can 330 ml', 'Coca-Cola', '330 ml can', 4000, 3500, 'Single-serve cola can, best ice cold.'),
  ('BEV-PEPSI-CAN', 'beverage-cans', 'Pepsi Can 330 ml', 'Pepsi', '330 ml can', 4000, 3500, 'Single-serve cola can, best ice cold.'),
  ('BEV-SPRITE-CAN', 'beverage-cans', 'Sprite Can 330 ml', 'Sprite', '330 ml can', 4000, 3500, 'Single-serve lemon-lime can, best ice cold.'),
  ('BEV-REDBULL-250', 'beverage-cans', 'Red Bull Energy Drink 250 ml', 'Red Bull', '250 ml can', 12500, 11500, 'Caffeinated energy drink can.'),
  ('BEV-REAL-1L', 'juices', 'Real Mixed Fruit Juice 1 L', 'Real', '1 L', 12000, 10500, 'Fruit juice blend, no added preservatives. Shake before serving.'),
  ('BEV-TROPICANA-1L', 'juices', 'Tropicana Orange Juice 1 L', 'Tropicana', '1 L', 13000, 11500, '100% orange juice, chilled.'),
  ('BEV-BISLERI-1L', 'packaged-water', 'Bisleri Mineral Water 1 L', 'Bisleri', '1 L', 2000, 1800, 'Packaged drinking water with added minerals.'),
  ('BEV-KINLEY-1L', 'packaged-water', 'Kinley Drinking Water 1 L', 'Kinley', '1 L', 2000, 1800, 'Packaged drinking water. Serve chilled.');

-- products: global rows, one per SKU. `image_url` stays null — the picture is
-- bundled (`assets/catalogue-drinks/`), and the app prefers a bundled plate to a
-- remote one for the same reason it does everywhere else: it never 404s.
insert into public.products (category_id, sku, name, slug, brand, description, unit_label, gst_bps, is_veg, is_active, source_system)
select c.id,
       b.sku,
       b.name,
       lower(regexp_replace(b.sku, '[^A-Za-z0-9]+', '-', 'g')),
       b.brand,
       b.description,
       b.unit_label,
       1800,
       true,
       true,
       'platform'
from _bev b
join public.categories c on c.slug = b.category_slug
on conflict (sku) do update
  set name = excluded.name,
      brand = excluded.brand,
      description = excluded.description,
      unit_label = excluded.unit_label,
      category_id = excluded.category_id,
      is_active = true,
      updated_at = now();

-- the master catalogue holds the same rows, which is what the admin surface reads
insert into public.catalogue_master (sku, name, category_slug, brand, unit_label, mrp_paise, selling_price_paise, is_veg, image_url, art_source, stock_default, is_active)
select b.sku, b.name, b.category_slug, b.brand, b.unit_label, b.mrp_paise, b.selling_price_paise, true, null, 'photo', 24, true
from _bev b
on conflict (sku) do update
  set name = excluded.name,
      category_slug = excluded.category_slug,
      brand = excluded.brand,
      unit_label = excluded.unit_label,
      mrp_paise = excluded.mrp_paise,
      selling_price_paise = excluded.selling_price_paise,
      art_source = excluded.art_source,
      is_active = true,
      updated_at = now();

-- ── place them, without breaking the plan cap ─────────────────────────────────
--
-- Free slots are computed from the live table, not assumed: a store that sold a
-- listing since the last run has one more slot than this file was written with.
-- Ranked largest-first so the catalogue reaches the most customers per slot.
do $$
declare
  placed int := 0;
  skipped int := 0;
  rec record;
  target record;
begin
  for rec in select * from _bev order by sku
  loop
    select s.id,
           s.name,
           30 - (select count(*) from public.store_products sp where sp.store_id = s.id) as free
      into target
     from public.stores s
    where 30 - (select count(*) from public.store_products sp where sp.store_id = s.id) > 0
      and not exists (
        select 1 from public.store_products sp
          join public.products p on p.id = sp.product_id
         where sp.store_id = s.id and p.sku = rec.sku
      )
    order by free desc, s.name
    limit 1;

    if target.id is null then
      skipped := skipped + 1;
      continue;
    end if;

    insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)
    select target.id, p.id, rec.mrp_paise, rec.selling_price_paise, true
      from public.products p where p.sku = rec.sku
    on conflict do nothing;

    -- `store_id` is denormalised onto inventory and NOT NULL, so it is written
    -- here rather than left to a trigger. `available_to_sell` is a generated
    -- column (on_hand minus reserved) and must not be inserted.
    insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
    select sp.id, target.id, 24, 0
      from public.store_products sp
      join public.products p on p.id = sp.product_id
     where p.sku = rec.sku and sp.store_id = target.id
    on conflict do nothing;

    placed := placed + 1;
  end loop;

  raise notice 'beverages: % placed, % left unplaced', placed, skipped;
end $$;

commit;
