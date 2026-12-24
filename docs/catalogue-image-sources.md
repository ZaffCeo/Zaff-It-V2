# Where every bundled catalogue picture came from

The files in `apps/mobile/assets/cutouts/fresh`, `assets/catalogue` and
`assets/loose` are derivatives. This is the provenance list, kept so that a
licensing question has an answer that does not depend on anyone's memory.

## Licence classes

| Class       | Meaning                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **OFF**     | Open Food Facts contributor photo, CC-BY-SA 3.0. Needs attribution; safe to ship.                                                 |
| **Free**    | Pixabay / Unsplash content licence — free for commercial use, no attribution required.                                            |
| **Preview** | A stock library's unwatermarked preview (iStock, Dreamstime, Adobe Stock, retailer CDN). **Not licensed.** Replace before launch. |
| **Own**     | The founder's own studio shots (`assets/fresh`, `assets/loose` originals).                                                        |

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

## Packs — `assets/catalogue` (640 px plates)

| SKU                        | Source                           | Class   |
| -------------------------- | -------------------------------- | ------- |
| Tata Sampann Toor Dal      | thaneshop product page (1020 px) | Preview |
| Amul Gold 500 ml           | retail-marketplace product page             | Preview |
| Maggi 8-pack               | dookan product page              | Preview |
| Colgate Strong Teeth 200 g | sastasundar product page         | Preview |
| Harpic Power Plus 500 ml   | indiamart product page (1000 px) | Preview |
| Lay's Classic Salted       | tradeindia product page          | Preview |
| Madhur Sugar 5 kg          | marketplace product page         | Preview |

Everything else with a picture uses `products.image_url` pointing at Open Food
Facts `.full.jpg` — **OFF** class, 30 SKUs.

## Drinks — `assets/catalogue-drinks` (640 px plates, round 55)

| SKU                  | Source                                   | Class   |
| -------------------- | ---------------------------------------- | ------- |
| Coca-Cola 750 ml     | indiamart product page                   | Preview |
| Pepsi 750 ml         | nxtby product page                       | Preview |
| Thums Up 750 ml      | hipermart product page                   | Preview |
| Sprite 750 ml        | tradeindia product page                  | Preview |
| Fanta Orange 750 ml  | baskethunt product page                  | Preview |
| Maaza Mango 600 ml   | starquik product page (1000 px)          | Preview |
| Sting Energy 250 ml  | indiamart product page (900 px)          | Preview |
| Coca-Cola Can 330 ml | amazon pack shot                         | Preview |
| Pepsi Can 330 ml     | nicepng cutout (grey page, plated)       | Preview |
| Sprite Can 330 ml    | liquorltd product page                   | Preview |
| Red Bull 250 ml      | austriansupermarket product page         | Preview |
| Real Mixed Fruit 1 L | aapkabazar product page (900 px)         | Preview |
| Tropicana Orange 1 L | pinterest-original carton shot (2365 px) | Preview |
| Bisleri 1 L          | amazon pack shot (1500 px)               | Preview |
| Kinley 1 L           | tradeindia product page                  | Preview |

Retailer and marketplace pack shots are the same class as the rest of the shelf:
recognisable, accurate, and **not licensed**. They are the category the pilot can
least do without, so they are recorded rather than hidden.

## What is deliberately blank

Seven ReSha own-brand SKUs (Emerald Abaya, Black Embroidered Burqa, Festive
Ethnic Suit, Silk Naqab, two Handmade Soaps, NOOR cream), Makrana Bakery Milk
Bread and Mouth Freshener — Saunf. No honest picture exists for these yet; a
matched stock photo would repeat the Amul Gold defect. They draw a category
plate until the founder photographs them.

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
