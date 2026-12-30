# Where every bundled catalogue picture came from

The files in `apps/mobile/assets/cutouts/fresh`, `assets/catalogue`,
`assets/catalogue-drinks`, `assets/fresh` (pack shots) and `assets/loose` are
derivatives. This is the provenance list, kept so that a licensing question has
an answer that does not depend on anyone's memory. Every bundled pack image is
also listed in `apps/mobile/assets/catalogue/CREDITS.json`, enforced by
`apps/mobile/__tests__/pack-art-credits.test.ts`.

## Licence classes

| Class       | Meaning                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **OFF**     | Open Food Facts contributor photo, CC-BY-SA 3.0. Needs attribution; safe to ship.                                                 |
| **Free**    | Pixabay / Unsplash content licence — free for commercial use, no attribution required.                                            |
| **Preview** | A stock library's unwatermarked preview (iStock, Dreamstime, Adobe Stock, retailer CDN). **Not licensed.** Retired 2026-12-28 — no shipped image uses this class. |
| **Own**     | The founder's own studio shots (`assets/fresh`, `assets/loose` originals) and own unbranded pack art.                            |

## Produce — `assets/cutouts/fresh` (640 px plates)

| SKU art             | Source                                    | Class   |
| ------------------- | ----------------------------------------- | ------- |
| tomato              | Wikimedia-hosted tomato on white (740 px) | Free    |
| grapes              | Pixabay green grapes on white (1440 px)   | Free    |
| orange              | Unsplash orange on white (3000 px)        | Free    |
| apple               | Pixabay apple on white (1280 px)          | Free    |
| green chilli        | Pixabay chilli peppers on white (640 px)  | Free    |
| onion (pyaz)        | Commons `File:Onion on White.JPG` — Colin, CC BY-SA 3.0 | Commons |
| potato (aalu)       | Commons `File:Potatoes.jpg` — public domain | Commons |
| cucumber (kheera)   | Commons `File:Cucumber closeup.jpg` — Thamizhpparithi Maari, CC BY-SA 3.0 | Commons |
| spinach (palak)     | Commons `File:Spinach leaves.png` — Tiia Monto, CC BY-SA 4.0 | Commons |
| coriander (dhaniya) | Commons `File:Coriander leaves.jpg` — Azaadsameer3, CC BY-SA 4.0 | Commons |
| papaya (papita)     | Commons `File:Carica papaya Fruit.jpg` — Dinkun Chen, CC BY-SA 4.0 | Commons |
| pomegranate (anar)  | Commons `File:Pomegranate on white.jpg` — Rhododendrites, CC BY-SA 4.0 | Commons |
| banana (kela)       | Commons `File:Banana (white background).jpg` — Justus Blümer, CC BY 2.0 | Commons |
| watermelon          | Commons `File:Watermelon.jpg` — USDA photo by Scott Bauer, public domain | Commons |
| guava (amrood)      | Commons `File:Guava fruit.jpg` — Amada44, CC BY 3.0 | Commons |
| the other 24 plates | `assets/fresh` originals, plated          | Own     |

On 2026-12-22 the last ten **Preview** produce plates above (onion, potato,
cucumber, spinach, coriander, papaya, pomegranate, banana, watermelon, guava)
were replaced with those Wikimedia Commons photographs. Licence, artist and
file page were read live from the Commons API (`commons_license_allowed`: CC0,
public domain, CC BY, CC BY-SA only). Each was cropped, fitted on a 640 × 640
white plate and saved as WebP; the credits above are the attribution the
CC BY / CC BY-SA licences require. Nothing on the produce shelf is a stock
preview any more.

## Packs — `assets/catalogue` and `assets/fresh` (640 px plates)

On 2026-12-28 all 26 third-party **Preview** pack shots (7 `assets/catalogue`,
15 `assets/catalogue-drinks`, 4 `assets/fresh`) were replaced. Nothing is an
unlicensed stock preview any more. Each file is recorded in
`apps/mobile/assets/catalogue/CREDITS.json`.

| SKU                        | Source                                          | Class |
| -------------------------- | ----------------------------------------------- | ----- |
| Tata Sampann Toor Dal      | Open Food Facts, barcode 8904043926216          | OFF   |
| Amul Gold 500 ml           | own unbranded pack art (AI-generated, no label) | Own   |
| Maggi 8-pack               | own unbranded pack art (AI-generated, no label) | Own   |
| Colgate Strong Teeth 200 g | own unbranded pack art (AI-generated, no label) | Own   |
| Harpic Power Plus 500 ml   | own unbranded pack art (AI-generated, no label) | Own   |
| Lay's Classic Salted       | own unbranded pack art (AI-generated, no label) | Own   |
| Madhur Sugar 5 kg          | own unbranded pack art (AI-generated, no label) | Own   |
| Tata Salt 1 kg             | own unbranded pack art (AI-generated, no label) | Own   |
| India Gate Rozana 1 kg     | own unbranded pack art (AI-generated, no label) | Own   |
| Fortune Sunlite 1 L        | own unbranded pack art (AI-generated, no label) | Own   |
| Surf Excel Easy Wash 1 kg  | own unbranded pack art (AI-generated, no label) | Own   |
| Zaff Fresh Atta pouch      | own unbranded pack art (no third-party packaging) | Own |
| Zaff Fresh Milk bottle     | own unbranded pack art (no third-party packaging) | Own |

Everything else with a picture uses `products.image_url` pointing at Open Food
Facts `.full.jpg` — **OFF** class, 30 SKUs.

## Drinks — `assets/catalogue-drinks` (640 px plates)

| SKU                  | Source                                          | Class |
| -------------------- | ----------------------------------------------- | ----- |
| Coca-Cola 750 ml     | own unbranded pack art (AI-generated, no label) | Own   |
| Pepsi 750 ml         | own unbranded pack art (AI-generated, no label) | Own   |
| Thums Up 750 ml      | own unbranded pack art (AI-generated, no label) | Own   |
| Sprite 750 ml        | own unbranded pack art (AI-generated, no label) | Own   |
| Fanta Orange 750 ml  | own unbranded pack art (AI-generated, no label) | Own   |
| Maaza Mango 600 ml   | own unbranded pack art (AI-generated, no label) | Own   |
| Sting Energy 250 ml  | own unbranded pack art (AI-generated, no label) | Own   |
| Coca-Cola Can 330 ml | own unbranded pack art (AI-generated, no label) | Own   |
| Pepsi Can 330 ml     | own unbranded pack art (AI-generated, no label) | Own   |
| Sprite Can 330 ml    | own unbranded pack art (AI-generated, no label) | Own   |
| Red Bull 250 ml      | own unbranded pack art (AI-generated, no label) | Own   |
| Real Mixed Fruit 1 L | Open Food Facts, barcode 4796008920049          | OFF   |
| Tropicana Orange 1 L | Open Food Facts, barcode 8902080013029          | OFF   |
| Bisleri 1 L          | own unbranded pack art (AI-generated, no label) | Own   |
| Kinley 1 L           | own unbranded pack art (AI-generated, no label) | Own   |

Open Food Facts photos are ODbL / CC BY-SA 3.0 and need attribution ("Open Food
Facts contributors"), recorded per file in CREDITS.json. The reason only three of
the 26 kept a real pack photo: the rest of the OFF hits were shelf or hand-held
shots, a wrong variant (Pepsi Max for Pepsi, Fortune Soya Life for Sunlite), or
had no exact-pack record at all (Colgate Strong Teeth 200 g, Lay's 52 g). An
unbranded pack shot is honest and clean; a wrong branded one is not.

## Formerly blank — ten own-art plates (migration 256, round 59)

Seven ReSha SKUs (Emerald Abaya, Black Embroidered Burqa, Festive Ethnic Suit,
Silk Naqab, two Handmade Soaps, NOOR cream), Dettol Original Soap 125 g,
Makrana Bakery Milk Bread and Mouth Freshener — Saunf had no picture at all
(`image_url = null`, category glyph). No exact-pack licensed photograph exists
for any of them: ReSha is a Makrana merchant whose photos live only inside the
store-pack mockups, Makrana Bakery is a local bakery, and Open Beauty Facts
holds Dettol only in 75 g and 100 g. A borrowed or other-brand photo would
repeat the Amul Gold defect, so each now ships **own unbranded art**
(AI-generated, no third-party packaging, no readable label) — the same class
as Colgate, Surf Excel, Lay's and the other own-art packs above. Recorded in
`CREDITS.json` as `Own work`, wired in `packArt.ts` / `packArtIndex.ts`, and
`art_source = 'cutout'` via `261_catalogue_blank_image_art.sql`.

| SKU                        | Bundled file (640 px plate)                |
| -------------------------- | ------------------------------------------ |
| `GRO-CARE-002`             | `catalogue/dettol-original-soap-125g.webp` |
| `ZAF-BREAD-001`            | `catalogue/makrana-bakery-milk-bread-400g.webp` |
| `RSH-SAUF-010`             | `catalogue/resha-saunf-pack.webp`          |
| `RSH-BURQA-001`            | `catalogue/resha-black-embroidered-burqa.webp` |
| `RSH-ABAYA-001`            | `catalogue/resha-emerald-abaya.webp`       |
| `RSH-NAQAB-001`            | `catalogue/resha-silk-naqab.webp`          |
| `RSH-ETHNIC-001`           | `catalogue/resha-festive-ethnic-suit.webp` |
| `RSH-NOOR-001`             | `catalogue/resha-noor-cream-30g.webp`      |
| `RSH-SOAP-001`             | `catalogue/resha-handmade-soap-single.webp` |
| `RSH-SOAP-004`             | `catalogue/resha-handmade-soap-4-pack.webp` |

These are illustrations of the product, not photographs of the actual stock.
When the founder or the merchant supplies a real photo, swap the file and
update its `CREDITS.json` record; the SQL marker does not change.

## Eight drinks rows with no remote photo (round 60)

Eight `catalogue_master` rows still carried `art_source = 'photo'` with
`image_url = null` in December 2026. Migration 170 seeded them that way. No new
remote URL is needed: each row already has a 640 px bundled plate in
`assets/catalogue-drinks`, and `packMatch()` (`packArtIndex.ts`) matches the live
product name to that plate (checked 2026-12-29). `thumbPlan()` therefore draws
the bundled plate while `image_url` stays null.

`260_catalogue_image_fixes.sql` sets `art_source = 'cutout'` for all eight (the
same marker it uses for the other bundled rows). That migration is still
pending on production. No separate migration is needed for these rows.

| SKU              | Live name                    | Bundled file                                   | Art     |
| ---------------- | ---------------------------- | ---------------------------------------------- | ------- |
| `BEV-COKE-750`   | Coca-Cola 750 ml             | `catalogue-drinks/coca-cola-750ml.webp`        | Own     |
| `BEV-PEPSI-750`  | Pepsi 750 ml                 | `catalogue-drinks/pepsi-750ml.webp`            | Own     |
| `BEV-SPRITE-750` | Sprite 750 ml                | `catalogue-drinks/sprite-750ml.webp`           | Own     |
| `BEV-FANTA-750`  | Fanta Orange 750 ml          | `catalogue-drinks/fanta-750ml.webp`            | Own     |
| `BEV-MAAZA-600`  | Maaza Mango 600 ml           | `catalogue-drinks/maaza-600ml.webp`            | Own     |
| `BEV-BISLERI-1L` | Bisleri Mineral Water 1 L    | `catalogue-drinks/bisleri-1l.webp`             | Own     |
| `BEV-KINLEY-1L`  | Kinley Drinking Water 1 L    | `catalogue-drinks/kinley-1l.webp`              | Own     |
| `BEV-STING-250`  | Sting Energy 250 ml          | `catalogue-drinks/sting-250ml.webp`            | Own     |

Real Open Food Facts photos exist for seven of them (barcodes 8901764012273,
8902080104055, 8901764032271, 8901764022272, 8901764092206, 8906017290040,
8901764082405), but all are hand-held or shelf shots, so 255 does not use them.
The exact-barcode OFF photo for Sting (8902080000227) is also a hand-held shot.
The Sting plate was an OFF can photo from barcode 8902080495023 while the SKU is
the 250 ml PET bottle, so it is now own unbranded bottle art (CREDITS.json).

## Campa — 13 SKUs, 150 ml → 2 L (round 57)

Every barcode in the ladder is Campa's own (8904132…), and every photo is the one
Open Food Facts holds against that barcode — the same source the app already
consults for search misses. Licence **CC-BY-SA**, attribution "Open Food Facts
contributors", and no cropping or recolouring: the file is served from OFF's CDN,
not copied into the bundle.

| SKU                        | barcode       | photo revision |
| -------------------------- | ------------- | -------------- |
| Jeera Up 150 ml            | 8904132976962 | 4              |
| Cola 185 ml                | 8904132953413 | 3              |
| Cola 200 ml                | 8904132975392 | 3              |
| Lemon 200 ml               | 8904132949768 | 3              |
| Cola 500 ml                | 8904132975408 | 14             |
| Lemon 500 ml               | 8904132948198 | 14             |
| Cricket Electrolyte 500 ml | 8904132950788 | 3              |
| Cola 600 ml                | 8904132944671 | 3              |
| Cola 1 L                   | 8904132949751 | 3              |
| Lemon 1 L                  | 8904132949775 | 3              |
| Cola 2 L                   | 8904132992313 | 5              |
| Energy 250 ml              | 8904132972056 | 3              |
| Energy 330 ml              | 8904132974111 | 3              |

The revision column is the part that bites: `front_en.<n>.full.jpg` is a different
file per product, and the first cut of this shelf hardcoded `n = 3`, which 404s on
the 2 L (revision 5) and both 500 ml bottles (14). All thirteen URLs were then
fetched through `pg_net` and answered `200 image/jpeg`; the revision each one
needs is recorded above and in `171_campa_ladder.sql`.

**No 100 ml Campa exists.** 150 ml Jeera Up is the smallest pack in the brand's
range on Open Food Facts, and nothing was invented to fill the gap.


## Second-tier API sources (2026-12-19)

| Class | Source | Licence | Where used |
| --- | --- | --- | --- |
| **OFF** | `search.openfoodfacts.org` (Search-a-licious) name search, `.full.jpg` | ODbL / CC BY-SA | branded rows with no barcode or a barcode miss; brand + name + pack must agree |
| **OBF / OPF** | `world.openbeautyfacts.org` and `world.openproductsfacts.org` `/api/v2/search` | ODbL / CC BY-SA | personal care and household branded rows |
| **Commons** | Wikimedia Commons API, 1000 px thumb | per file: CC0, public domain, CC BY, CC BY-SA | fresh produce and generic/local brands only; artist + licence recorded in `source_attribution.json` |

Retailer, marketplace and search-engine images remain refused. See
`scripts/sku_pipeline/public_image_search.py` and the section "Second-tier
sources" in `docs/MASTER_CATALOGUE.md`.
