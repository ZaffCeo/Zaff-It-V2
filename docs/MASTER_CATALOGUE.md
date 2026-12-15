# Master catalogue

`public.catalogue_master` is the single row-per-SKU definition of what the
platform sells. `public.apply_master_catalogue(store, categories)` pushes a slice
of it into `products` + `store_products` + `inventory`. Both live in
`infrastructure/database/169_master_catalogue.sql`.

## Where the catalogue stands (prod, round 51)

| Category | SKUs | Lines in stock | Stock range |
|---|---|---|---|
| Atta, Rice & Dal | 6 | 9 | 24–76 |
| Dairy & Breakfast | 8 | 11 | 24–140 |
| Edible Oils & Masala | 8 | 11 | 24–116 |
| Fruits & Veggies | 15 | 15 | 24–120 |
| Household & Cleaning | 6 | 7 | 24–44 |
| Mouth Freshener & Supari | 3 | 3 | 20–40 |
| Snacks & Biscuits | 8 | 9 | 24–120 |
| Abayas | 1 | 1 | 12 |
| Burqa | 1 | 1 | 12 |
| Ethnic Wear | 1 | 1 | 12 |
| Naqab | 1 | 1 | 12 |
| Skincare & Home | 3 | 3 | 12–30 |

61 SKUs, 12 categories, **no line at zero**. Every category is stocked in at
least one store in the Makrana zone; the storefront aggregates offers across
stores, so a customer sees the category wherever it is held.

## Why the catalogue is not copied into every store

`plan_sku_limit` caps a store with no paid plan at **30 SKUs**. The three grocery
stores list 14–28 lines each today. Fanning the full 51-SKU grocery catalogue
into each of them fails — and lifting the cap for the platform's own stores would
be bending a subscription rule so a seed script runs quietly. The distribution
stays inside the cap; `apply_master_catalogue()` reports how many SKUs a store
would hold before you call it.

## Pictures: the `art_source` rule

| Value | Meaning | Where it comes from |
|---|---|---|
| `cutout` | produce, background removed | `apps/mobile/assets/cutouts/` via `catalogueArtFor(name)` |
| `photo` | packaged goods, **name-verified** against Open Food Facts | `products.image_url` |
| `none` | nothing verified | the app draws a category plate |

Round 51 cleared seven images that failed verification — Amul Gold (was showing
Amul Masti Dahi), Tata Sampann Toor Dal (was showing Tata Salt), the Maggi 8-pack
(was showing a single 70 g pack), Madhur Sugar, Harpic, Colgate and Lays (each
carried a barcode that is not the Indian SKU). A wrong pack photo under the right
name is worse than no photo: it is a promise about what arrives.

## Regenerating the cutouts

```bash
python3 scripts/catalogue/cutout.py \
  --in apps/mobile/assets/fresh --out apps/mobile/assets/cutouts/fresh
python3 scripts/catalogue/cutout.py \
  --in apps/mobile/assets/loose --out apps/mobile/assets/cutouts/loose
```

The originals stay in the tree — they are the source of truth and the pipeline is
re-runnable. `apps/mobile/__tests__/cutout-library.test.ts` fails if a cutout
loses its alpha channel or if an art index points back at an un-matted original.
