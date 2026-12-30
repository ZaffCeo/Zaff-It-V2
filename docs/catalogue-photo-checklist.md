# Photo checklist — 10 SKUs jinke paas photo nahi hai

Ye 10 SKU abhi `image_url = null` par hain (`260_catalogue_image_fixes.sql`).
Inke liye licensed photo nahi mila. Round 59 me in par **own unbranded art**
lag gayi hai (`261_catalogue_blank_image_art.sql`, `assets/catalogue`), taaki
category plate ki jagah saaf product image dikhe. Ye art asli stock ki photo
nahi hai — founder, ReSha ya Makrana Bakery jab **asli photo** de, tab usse
is file ko replace kar denge (same file name, `CREDITS.json` update).

Photo kaise deni hai:

1. Photo khud khinche. Internet se (Google, Amazon, Flipkart, Blinkit, brand
   website) koi copyrighted photo download na kare. Free-licence (CC0 / CC-BY)
   photo ho to credit ke saath chal sakti hai, par tabhi jab product match kare.
2. Original photo ko `incoming/catalogue-photos/` folder me `SKU-front.jpg` naam
   se rakhe. Example: `GRO-CARE-002-front.jpg`.
3. Bas ek saaf front photo chahiye. Back ya side photo optional hai
   (`-back.jpg`).

## Photo ki common rules

- **Background:** plain white ya halka cream. White wall, white bedsheet, ya
  white chart paper. (Baad me team isse 640 × 640 white plate me convert karti hai.)
- **Light:** din ka natural light ya do bulb. Flash band rakhe, taaki glare na aaye.
- **Frame:** ek photo me sirf ek SKU. Product frame ka ~80% bhare. Poora product
  dikhe — koi kinara cut na ho.
- **Saaf-safai:** product ke aas-paas haath, doosra product, price sticker, ya
  gandagi na ho. Dust (dhool) hata de. Product seedha (straight) aur front face
  se ho.
- **Label:** brand ka naam, product ka naam, aur **pack size** (jaise 125 g, 400 g,
  30 g) photo me saaf padhne layak ho.
- **Na kare:** watermark, filter, text/logo edit, screenshot, ya AI-generated
  photo. Colour asli (true colour) ho — 4K/phone camera theek hai.
- **Size/format:** JPG ya PNG. Kam se kam **1200 × 1200 px** (1600 × 1600 px
  best). Square (1:1) ya thoda portrait. File **10 MB se kam**.
- **Garment photo:** hanger par, flat lay, ya mannequin/model par — full front,
  chehra zaroori nahi. Kapda seedha ho, asli colour dikhe. Model photo ho to
  model ki permission honi chahiye.

## SKU-wise checklist

| SKU | Product (brand, unit) | Kaisi photo chahiye | Final file name (team ke liye) |
| --- | --- | --- | --- |
| `GRO-CARE-002` | Dettol Original Soap 125 g (Dettol, 125 g) | Wrapped soap pack ka **front**. "Dettol Original" aur "125 g" saaf dikhe. Galat size (75 g / 100 g) ki photo nahi. APne stock ka asli 125 g pack hi khinche. | `dettol-original-soap-125g.webp` |
| `ZAF-BREAD-001` | Makrana Bakery Milk Bread 400 g (Makrana Bakery, 400 g) | Poora **400 g bread packet** front se. Bakery ka naam aur "400 g" dikhe. Plate par rakhi slices ki photo nahi — packet hi chahiye. | `makrana-bakery-milk-bread-400g.webp` |
| `RSH-SAUF-010` | Mouth Freshener — Saunf (ReSha, 1 pack) | Woh **single pack** jo ₹10 me bikta hai. Front se, pack par ReSha / Saunf likha dikhe. | `resha-saunf-pack.webp` |
| `RSH-BURQA-001` | Black Embroidered Burqa (ReSha, 1 piece) | **Poora black burqa** front se. Embroidery (kadhai) ka design dikhe. Hanger, flat lay, ya model/mannequin. | `resha-black-embroidered-burqa.webp` |
| `RSH-ABAYA-001` | Emerald Abaya (ReSha, 1 piece) | **Poora emerald green abaya** front se. Asli green colour aur drape/sleeves dikhe. Hanger, flat lay, ya model/mannequin. | `resha-emerald-abaya.webp` |
| `RSH-NAQAB-001` | Silk Naqab (ReSha, 1 piece) | **Poora silk naqab** front se. Silk ka sheen (chamak) aur colour dikhe. Flat lay ya hanger. | `resha-silk-naqab.webp` |
| `RSH-ETHNIC-001` | Festive Ethnic Suit (ReSha, 1 suit) | **Poora suit ek frame me** — kurta, bottom, aur dupatta (agar set me hai). Flat lay ya hanger par. | `resha-festive-ethnic-suit.webp` |
| `RSH-NOOR-001` | ReSha NOOR Daily Radiance Cream (ReSha NOOR, 30 g) | Cream ka **jar ya box front** se. Label aur "30 g" padhne layak. Jar aur carton dono ho to saath me ek frame me. | `resha-noor-cream-30g.webp` |
| `RSH-SOAP-001` | Handmade Soap — Rice Water & Sandal (ReSha, 1 piece) | **Ek soap piece** jaisa bikta hai (wrapping ke saath ya bina, jo bhi asli ho). Front se; soap ka shape/texture dikhe. | `resha-handmade-soap-single.webp` |
| `RSH-SOAP-004` | Handmade Soap — Rice Water & Sandal (4 Pack) (ReSha, 4 pieces) | **Char soap pieces ek saath** (bundle jaisa bikta hai). Photo dekh kar "4 pack" saaf samajh aaye. | `resha-handmade-soap-4-pack.webp` |

## Photo kahan save karni hai

| Kya | Jagah |
| --- | --- |
| Original photo (founder/team yahan daale) | `incoming/catalogue-photos/<SKU>-front.jpg` (ya `.png`) |
| Process ki hui bundled photo | `apps/mobile/assets/catalogue/<final file name>.webp` — 640 × 640 px WebP |
| Photo ka record (licence/author) | `apps/mobile/assets/catalogue/CREDITS.json` — `source: "Founder's own photograph"`, `licence: "Own work"`, `author: "Zaff-It (founder photograph)"`, `url: ""` |
| App me kaun se SKU par lagana hai | `packArt.ts` me `require` + `packArtIndex.ts` me naya entry, phir DB me `art_source = 'cutout'` |

Team ke liye processing steps (photo aane ke baad):

1. Original ko white plate par convert kare:
   `python3 scripts/catalogue/cutout.py --mode plate --in incoming/catalogue-photos --out /tmp/plate --size 640`
   (ek-ek file ke liye `--in` me sirf us SKU ki file rakhe, ya file rename kar ke
   final name de de.)
2. Output WebP ko `apps/mobile/assets/catalogue/` me final file name se rakhe.
3. `CREDITS.json` me entry jode. `packArt.ts` / `packArtIndex.ts` me SKU add kare.
4. Test chale: `node --test apps/mobile/__tests__/pack-art-credits.test.ts`
   aur `node --test apps/mobile/__tests__/catalogue-image-quality.test.ts`.
5. `npm run build` chale (dist rebuild), phir commit.

Agar photo bundle ke bina live karni ho:

- `sku-images` bucket me `skus/<SKU>/<SKU>_600_v1.webp` upload kare (WebP, 2 MB
  se kam; sizes 300/600/1200 px).
- Naye migration me `catalogue_master.image_url` + `products.image_url` set kare,
  `image_license = 'Own work'`, `attribution = 'Zaff-It (founder photograph)'`.

Note: Dettol ek third-party brand hai. Sirf apne stock ke asli pack ki **apni
photo** chalegi — brand website ya kisi shop se photo copy na kare. Record
`CREDITS.json` me "Own work" ke roop me rahega.
