# Product images — where they come from and what is left to do

Companion note to `094_catalogue_descriptions.sql`. The migration writes copy;
pictures are in two places, and it is worth being precise about which.

## 1. Bundled art (shipped, no infrastructure needed)

A product card falls back through this chain, in `ProductCard.tsx`:

| #   | Source                | Covers                                                        | Lives in                                         |
| --- | --------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| 1   | `products.image_url`  | 5 rows (Amul ×2, Aashirvaad, Parle-G, plus any future upload) | DB                                               |
| 2   | Bundled pack shot     | Tata Salt, India Gate Rozana, Fortune Sunlite, Surf Excel     | `apps/mobile/src/features/catalogue/packArt*.ts` |
| 3   | Bundled produce photo | All 8 `Zaff Fresh` fruits, incl. Watermelon                   | `apps/mobile/src/features/fresh/freshArt*.ts`    |
| 4   | Emoji                 | everything else                                               | `pickProductArt`                                 |

Every file in steps 2 and 3 is 512×512 white-canvas WebP, the same format the
produce art already used. They are **bundled**, not hot-linked: a retailer CDN
URL rots within months and would blink on every row recycle over 4G.

With steps 2 and 3 in place, all 16 catalogue rows render a real photograph on
the card. Nothing here needs a deploy step beyond shipping the app.

## 2. Moving them to `media.zaff-it.in` (open, optional)

`image_url` staying null for those 11 rows is fine, but it is not free: the app
carries ~150 KB of extra asset weight, and a seller added through the dashboard
tomorrow gets an emoji until someone edits `packArtIndex.ts`.

When it is worth doing:

1. Upload the five files from `apps/mobile/assets/fresh/` to the R2 bucket that
   backs `media.zaff-it.in` (same origin `r2-presign-upload` already uses).
2. `update products set image_url = 'https://media.zaff-it.in/catalogue/<file>.webp'
where sku = 'ZAF-SALT-001'`, etc.
3. Delete the corresponding `PackEntry` from `packArtIndex.ts`. Nothing else
   changes — the card takes `image_url` first.

**Not done in this pass, on purpose:** the sandbox this was written in has no
route to R2, and adding an unverifiable URL is worse than a bundled file that is
known to render. A URL that 404s is an invisible failure; a bundled asset is
compile-checked.

## 3. What is deliberately _not_ here

No scraped ratings, review counts, "bestseller" badges, or offers. No pack size,
price or stock — `unit_label` and the store row own those, and Open Food Facts
disagrees with this store on several of them (see the migration header). A
catalogue that invents a 4.5★ is a catalogue nobody can trust about the salt.
