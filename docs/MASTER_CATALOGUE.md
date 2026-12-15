# Master catalogue

`public.catalogue_master` is the single row-per-SKU definition of what the
platform sells. `public.apply_master_catalogue(store, categories)` pushes a slice
of it into `products` + `store_products` + `inventory`. Both live in
`infrastructure/database/169_master_catalogue.sql`.

## Where the catalogue stands (prod, round 51)

| Category                 | SKUs | Lines in stock | Stock range |
| ------------------------ | ---- | -------------- | ----------- |
| Atta, Rice & Dal         | 6    | 9              | 24–76       |
| Dairy & Breakfast        | 8    | 11             | 24–140      |
| Edible Oils & Masala     | 8    | 11             | 24–116      |
| Fruits & Veggies         | 15   | 15             | 24–120      |
| Household & Cleaning     | 6    | 7              | 24–44       |
| Mouth Freshener & Supari | 3    | 3              | 20–40       |
| Snacks & Biscuits        | 8    | 9              | 24–120      |
| Abayas                   | 1    | 1              | 12          |
| Burqa                    | 1    | 1              | 12          |
| Ethnic Wear              | 1    | 1              | 12          |
| Naqab                    | 1    | 1              | 12          |
| Skincare & Home          | 3    | 3              | 12–30       |

61 SKUs, 12 categories, **no line at zero**. Every category is stocked in at
least one store in the Makrana zone; the storefront aggregates offers across
stores, so a customer sees the category wherever it is held.

## The pilot sells from the master catalogue, not from shops

There is no seller shelf yet. For the pilot **ZAFF-IT is the seller of record**,
so the home feed reads `catalogue_master` through `get_master_catalogue()` — one
call, every active SKU, no per-store merge and no 30-SKU ceiling. The store-driven
path (`get_store_catalogue()`, merged across shops, best offer per product) is
still in the loader behind `source: 'store'`, because that is the model once
sellers list their own stock; the screen asks for `'master'` today.

That switch is what makes 200 sellers possible in a month: they pick from the same
rows, so a Britannia Good Day card shows one photograph for every seller.

### Growing the catalogue from Open Food Facts

`scripts/catalogue/ingest-catalog.mjs` takes a curated CSV. `_off_candidates`
(see `174_off_ingest_filter.sql`) takes the crowd-sourced dump and **filters it
instead of copying it** — a row survives only if:

- the barcode is a real GTIN (8–14 digits);
- the photo is a `front_en` front-of-pack (a `front_fr` image is the French pack);
- the name says more than the brand (`BRITANNIA` alone is a contributor typo);
- the brand on the row matches the brand that was searched (otherwise
  `Britannia Digestive` arrives branded `Al Sallan Food Industries`);
- the pack size parses to grams or millilitres.

198 rows survived the filter across 57 brands on two passes; 97 SKUs were
already curated, so the catalogue went from 97 to **295 active SKUs** across 20
categories — 62 masala, 46 dairy and breakfast, 41 snacks, 36 atta/rice/dal, 23
tea and coffee, and the drinks aisle from round 56.

Every imported row is `price_source = 'estimate'`: the price is derived from pack
size and category at a rate per gram, because Open Food Facts has no prices at all.
`price_source = 'list'` is the column that means "a real price list". A CSV import
from a distributor flips them; until then no estimated price may be quoted.

## Drinks and the Campa ladder (rounds 55–56)

Four drink categories — `cold-drinks`, `beverage-cans`, `juices`,
`packaged-water` — hold 28 SKUs, every one of them listed in a real shop. The
Campa ladder runs **150 ml → 2 L** (Jeera Up, Cola 185/200/500/600 ml, 1 L, 2 L,
Lemon 200/500 ml and 1 L, Cricket 500 ml, Energy 250/330 ml), each row carrying
the barcode and photograph Open Food Facts holds for that pack. Open Food Facts
has no 100 ml Campa pack; 150 ml Jeera Up is the smallest that exists.

**Every real shop is now at 30/30 — the free-tier ceiling.** Marwar 16 drinks,
Makrana 10, ZAFF-IT Fresh 2. Anything further needs a bigger plan (Growth ₹399/mo
= 150 SKUs), or a listing dropped.

## The four shelves that exist but are not listed

`tea-coffee`, `chocolates`, `poha-sooji` and `personal-care` have eight SKUs in
`products` + `catalogue_master` and **zero listings**, because there is no slot
left to list them in. They are priced, described and categorised — one
`store_products` insert away when a shop upgrades.

## Why the catalogue is not copied into every store

`plan_sku_limit` caps a store with no paid plan at **30 SKUs**. The three grocery
stores list 14–28 lines each today. Fanning the full 51-SKU grocery catalogue
into each of them fails — and lifting the cap for the platform's own stores would
be bending a subscription rule so a seed script runs quietly. The distribution
stays inside the cap; `apply_master_catalogue()` reports how many SKUs a store
would hold before you call it.

## Pictures

Three sources, and the order matters — a bundled picture always beats a remote one:

| Source                | What it is                                              | Where it lives                      |
| --------------------- | ------------------------------------------------------- | ----------------------------------- |
| bundled pack shot     | a branded pack photographed on white                    | `apps/mobile/assets/catalogue/`     |
| bundled produce plate | fruit and veg, backdrop normalised to white             | `apps/mobile/assets/cutouts/fresh/` |
| bundled loose plate   | kirana staples in bowls                                 | `apps/mobile/assets/cutouts/loose/` |
| `products.image_url`  | the seller's / Open Food Facts photo                    | remote, `.full.jpg`                 |
| `art_source = 'none'` | nothing verified — a category plate, never a wrong pack | —                                   |

### Why the produce library is plated, not matted

Round 53 cut every fruit and vegetable out of its backdrop. The mattes were
technically transparent and visually wrong: the sources were 512 px and 4–53 KB,
so products looked crushed, and a silhouette floating on a cream card reads as a
sticker. Round 54 replaced the library with **plates** — the backdrop is
normalised to pure white and the frame is faded into the card, no matte — at
640 px from sources of 600–3000 px. `cutout.py --mode plate` does this; the
`cut` mode is still there for graphics that genuinely need alpha.

### Licensing, stated plainly

Open Food Facts photographs are contributed under CC-BY-SA and are fine to use
with attribution; every packaged SKU that resolves to one now points at
`.full.jpg` rather than a 200/400 px thumbnail. The produce plates come from
stock libraries — some free (Pixabay, Unsplash), some previews of paid images.
**They must be replaced with licensed or own photography before launch.** The
watermarked ones were rejected on sight during this pass; a paid licence or one
studio day removes the whole question.

The seven ReSha own-brand SKUs (abaya, burqa, ethnic suit, naqab, soaps, NOOR
cream) and Makrana Bakery bread have no picture at all, by choice: a stock abaya
under "Emerald Abaya" is the same defect as Amul Gold showing Amul Masti Dahi.
They need the founder's own photographs.

## Regenerating the cutouts

```bash
python3 scripts/catalogue/cutout.py --mode plate \
  --in apps/mobile/assets/fresh --out apps/mobile/assets/cutouts/fresh --size 640
python3 scripts/catalogue/cutout.py --mode plate \
  --in apps/mobile/assets/loose --out apps/mobile/assets/cutouts/loose
```

The originals stay in the tree — they are the source of truth and the pipeline is
re-runnable. `apps/mobile/__tests__/catalogue-image-quality.test.ts` is the
ratchet: no bundled picture may drop below 512 px, and the produce library must
stay opaque plates rather than drifting back to mattes.
