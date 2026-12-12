# Product naming and localization

The architecture the brief asks for, the part that exists today, and the part that
does not. Written after reading `products` (`infrastructure/database/001`), the
catalogue loader, and every screen that prints a product name.

## Today

`public.products` is: `id, category_id, sku, barcode, name, slug, brand,
description, unit_label, image_url, gst_bps, is_veg, is_active, timestamps`.
There is **one** display name. The app prints it verbatim wherever it appears —
home rails, catalogue, search results, product sheet, cart, orders, invoice.

That is honest and consistent, and it is why a Hindi customer sees
"Shimla Apple" under a Hindi heading.

## Target

| Field           | Meaning                                                     | Status      |
| --------------- | ----------------------------------------------------------- | ----------- |
| `id`            | stable UUID; the only thing relationships use               | exists      |
| `name`          | canonical English name                                      | exists      |
| `name_hi`       | Hindi                                                       | **not yet** |
| `name_hinglish` | Hinglish (Latin script)                                     | **not yet** |
| `name_marwari`  | Marwari, founder-reviewable                                 | **not yet** |
| `brand`         | provenance; never translated                                | exists      |
| `slug`          | URL identity; never translated, never regenerated on rename | exists      |

Resolution order, applied in exactly one place:

1. the selected language's column, when non-empty;
2. the canonical `name`;
3. never `null`, never empty — a card with a blank title is a bug, not a
   fallback.

## Why this was not shipped in the same pass

Populating 287 products × 3 languages is **unverified AI translation** of a
customer-facing catalogue, and the brief itself forbids publishing unverified
translations. The honest sequence is:

1. add nullable columns (no defaults, no backfill) and the resolver;
2. add the admin fields with a "translation needed" state;
3. have the founder (or a Marwari speaker from Makrana) approve a first batch —
   fruits and vegetables, the highest-visibility shelf;
4. turn the resolver on for that batch, measure, continue.

Until step 3, the resolver returns the canonical name and nothing changes on
screen. That is why shipping the columns alone would have been busywork.

## Marwari, specifically

The brief's example set is used as-is where it is natural Makrana/Jodhpur usage
(अमरूद, अंगूर, केळो, टमाटर, आलू). "द्राक्ष" for grapes is Sanskritised and would
read as unfamiliar in a Makrana shop; **अंगूर** is the word customers use. This is
recorded here so the decision is reviewable rather than buried in a commit.

## Search

Once the columns exist, search matches all four names plus the existing aliases
(`product_aliases`, already used by the catalogue for local names). Results print
in the selected language. No product is duplicated per language — the ID stays the
key.
