# Screen breakage — what was broken, what was fixed, and how it was proved

**Date:** 2026-11-26 · **Build under test:** `expo export --platform web` of this branch,
opened at 390×844 @2x against a fixture PostgREST stand-in. **Bots:** 100 sessions,
14 journey templates, fresh browser context each.

This round is the one the founder asked for by name: _look at every screen, fix what
is broken or does not work, test with 100 bots, collect their findings, improve._
Everything below was seen on a screenshot or a DOM probe of the exported build —
nothing is reported from reading source alone.

---

## 1. The bug that mattered: every product page said "Out of stock"

**What was seen.** `/product/…5601` rendered `Out of stock` with no basket button,
while the home rail for the _same_ product printed `₹45` and an `ADD` chip. The
fixture row it received had `is_available: true`, `inventory.available_to_sell: 120`
and a store with a `service_zone_id`.

**Cause.** `ProductDetailScreen` filtered offers with

```ts
if (store.service_zone_id && store.service_zone_id !== customerZoneId) return;
```

`stores.service_zone_id` is a **uuid**. `customerZoneId` is `zone.id`, which is a
display key — `zone_makrana_central` by default, or a zone code such as `MKN-CENTRAL`
from `zoneForPoint`. `ServicesScreen` already notes the field is "a display key …
not a DB uuid". The two values could never be equal, so **every** shop was dropped
from **every** product page: no offers, therefore no stock, therefore no way to buy.
The home rail never ran that filter, which is why the two disagreed.

**Fix.** `src/screens/customer/discovery/shopCity.ts` — the comparison is now the
field both sides really have, `stores.city`, and unknown is permissive (a first-run
customer with no address must still be able to look at a banana). Checkout still
re-validates serviceability against `service_zones` server-side; this was a shelf
filter, not a promise. Four unit tests pin the rule
(`__tests__/pdp-shop-city.test.ts`), including the exact slug-vs-uuid pair that used
to fail.

**Proof.** `/tmp/shots/51-pdp-stock.png`: the same page now shows the product,
`₹45`, the pack-size chip and an enabled **Add to Basket**.

---

## 2. Screens reviewed, and the six defects found

| #   | Screen                             | Defect (as seen)                                                                                                                                                             | Fix                                                                                                                                |
| --- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Product detail                     | "Out of stock" on every product; no basket button                                                                                                                            | §1 above                                                                                                                           |
| 2   | Cart & checkout (empty and filled) | Title jammed against the top with the ✕ dropped onto the line _below_ it, leaving a dead band above the empty state                                                          | `cart/styles.ts` — header had no `flexDirection`, so its two children stacked. Now a row: title takes the space, ✕ sits at the end |
| 3   | Shop by Category                   | Labels truncated mid-word: "Fresh Fruits & …", "ReSha Modest …"                                                                                                              | `CategoryGrid.tsx` — 3 lines instead of 2, chevron threshold 104 → 170; `categoryGridStyles.ts` footer `minHeight` 44 → 58         |
| 4   | Home → "View catalogue"            | Tapping a store's CTA typed the store's **name** into the product search, which matches no product, so the button emptied the page it promised to fill (still no navigation) | `HomeHeader.tsx` — opens `StoreDetail` (registered all along). Verified: `21-store-detail.png`                                     |
| 5   | ReUse → Sell sheet                 | The name field was invisible: `WARM.canvas` fill on a `WARM.canvas` sheet, only a sand hairline between them. The sheet read as if it opened on its category chips           | `reuseStyles.ts` — field fill is `WARM.surface` (white) on the cream sheet                                                         |
| 6   | ReUse → Sell sheet                 | "Lowest offer you will take" used `6000` as its example while the price field said `1200` — an example that contradicts its own hint ("offers below it cannot be sent")      | Price placeholder `e.g. 1200`; floor `e.g. 900` in all four locales                                                                |

Plus one cross-screen nit: on web, every focused text field drew Chrome's 2px black
focus rectangle _inside_ the rounded field. `AuroraSearchField` had worked around it
per field; nothing else had. `src/core/web/focusRing.ts` installs one stylesheet at
boot that swaps it for a soft brand glow — a focus cue for keyboard users, no
rectangle. (`50-search-focus.png`.)

Two hi-Latn keys were quietly English (`pdFactGrade`, `reuseCat_furniture`,
`reuseTitle`) — now allow-listed with reasons, and `reuseCat_electronics` actually
translated. `i18n-parity.test.ts` is green (10/10).

---

## 3. What was retracted

An earlier note in this round claimed the sell sheet had **no name field**. A DOM
probe showed the `<input>` present at 358×38 with the right placeholder; the harness
had scrolled the sheet 500px before the shot, and the field's cream-on-cream fill
made it invisible at rest. The field was always there — the contrast was the defect
(#5), and the "missing field" reading was wrong. Photographs beat source reading;
DOM probes beat photographs.

---

## 4. The 100 bots

Two runs. Run 4 (`/tmp/bots-run4.log`) used the harness's old route guesses; run 5
re-ran after the sweep proved the web export is **path-routed** (`/shop`, `/search`,
`/reuse`, `/product/<id>` — a `#/shop` hash silently renders home), so run 5 is the
first one whose journeys actually landed on shop, search, PDP, ReUse and the sheet.

```
=== 100 bots · 100 clean · 0 blank screens

top page errors:            (none)
top console errors:         (none)
top http errors:            (none)
top request failures:       (none)
missed taps:                (none)

by journey (bots with at least one problem):
  home-scroll 0/8   pdp 0/8   category-tile 0/7   shop-all 0/7   search 0/7
  explore 0/7   basket 0/7   orders 0/7   reuse-hub 0/7   reuse-rent 0/7
  reuse-sell 0/7   reuse-item 0/7   pdp-deep 0/7   home-then-cart 0/7
```

Run 4 wanted ~12.5 min at `--concurrency 1`; higher concurrency stalls this 2-core
box, and a stalled run is worse than a slow one. The one recurring miss in run 4
(`7× Sell +`) disappeared in run 5 once the reuse journey tapped the sale control's
own label; it was an exact-text match in the harness, not a dead control.

**Run 6** (the shipped build, PR #339) ran the same 100 sessions and finished:
100 bots, 0 page errors, 0 console errors, 0 HTTP errors, 0 missed taps, 0 blank
screens, 0 problems on all 14 journeys — but the summary line reads **"0 clean"**,
and the reason is worth keeping. The export for that run was made without
`EXPO_PUBLIC_ASSET_CDN_URL`, so the bundle baked in the production media host and
every ReUse photo requested `https://media.zaff-it.in/reuse/rl-N/1.jpg`, which this
sandbox cannot resolve (`net::ERR_NAME_NOT_RESOLVED`, 605 hits across 100 sessions).
That is a **build-environment artefact of the harness**, not an app defect: the same
100 journeys on the build that had the variable set (run 5) had an empty request-
failure bucket. The harness counts a failed image request as a problem, which is the
right default — a screenshot with five broken photos is a problem — but it means the
run's "clean" number is only comparable between runs built the same way.

---

## 5. Still open (found, not fixed — and why)

1. **The ReUse sell flow cannot attach a photo.** `reuse_listings.image_paths` takes
   up to 3 and the cards render them, but the sheet has no picker and no upload.
   `expo-image-picker` is already a dependency (ZaffMeds uses it); what is missing is
   a bucket, an upload call and the paths in the insert. Half-building it would put
   local `file://` URIs in a shared table — worse than the gap.
2. **"View catalogue" has no distance.** The ReUse hub shows the _area_
   (Station Road) but not the kilometres, though the hub's own header promises
   "Within 3 km". The data is there (`latitude`/`longitude`); the card does not
   compute it.
3. **Filter and sort rails are cut off at the right edge** on search, ReUse and the
   store page. They scroll horizontally, which is correct, but nothing signals it.
4. **Product photography is stock with a watermark** (`dreamstime` is legible on the
   banana photo). Whatever the CDN ends up serving, a watermarked image cannot ship.
5. **No address yet ⇒ "Out of stock" is still the copy** if a store's row genuinely
   has no stock. With §1 fixed the honest empty state is now reachable; a
   zone-unknown variant ("Add your address to check delivery") is the next step.

Carried from the round-74 audit and untouched here: P0–P7 in
`docs/AUDIT_2026-12-16_WHAT_IS_LEFT.md`.

---

## 6. Gates

| Gate                                            | Result                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit -p apps/mobile/tsconfig.json` | clean                                                                                                   |
| `node --test apps/mobile/__tests__/*.test.ts`   | 10 failures, down from 11 on `main` (i18n-parity fixed; the rest are the pre-existing db/grant/BND set) |
| `npm run test:component -w @zaff-it/mobile`     | 2 failures, same two as `main` (`product-card-stage.rntl.test.tsx`)                                     |

New coverage: `__tests__/pdp-shop-city.test.ts` (4 tests, one per rule including the
slug-vs-uuid pair).

---

## 7. Placeholder and demo art — so every feature reads at a glance

Following the sweep, the founder's instruction was to use placeholder and demo
images so every feature can be understood without a photograph behind it. Three
changes, all on the same principle: **a tile with no photograph must still say what
the thing is, and must look like a placeholder, not like a broken image.**

1. **Search result thumbnails were genuinely broken.** `SearchResultCard` did
   `source={{ uri: pickProductArt(row.name) }}` — handing an emoji to the image
   loader as a URL. Every photo-less result was an empty grey square. It now uses
   `ProductThumb`, whose chain is: seller photo → bundled catalogue art (pack shot,
   loose art, produce plate) → emoji on a brand-tinted tile. "Amul Taaza Toned Milk"
   now shows the milk-glass art instead of nothing.
2. **One thumbnail component instead of four conventions.** `ProductThumb`
   (`features/catalogue/components/ProductThumb.tsx`) and its pure decision
   (`features/catalogue/thumbPlan.ts`) are now used by search results, the reorder
   rail (which showed a grey outline bag), and the product grid. `ProductCard` keeps
   its inline chain — it also owns the wishlist/heart and the cart stepper, so
   swapping the picture out is a separate job — but it makes the same three-step
   choice.
3. **ReUse listings get a demo tile.** The sell flow cannot attach a photo yet
   (§5), so every listing posted from the app arrives without one. An empty frame
   with a thin outline icon read as a missing image; a large category glyph
   (🛋️ furniture, 📱 electronics, 🚲 cycles…) on a soft brand-tinted square reads
   as "this is what the thing is". It is deliberately _not_ a stock photograph of a
   sofa the seller never uploaded.

Plus a small fix in the glyph table itself: "Amul Butter" rendered 🛒 — the same
glyph as "Grocery" — because `PRODUCT_ART` was written for a kirana that sells rice
and milk. Butter, cheese, chocolate, honey, toothpaste, sugar and dal now have their
own glyphs, and chocolate is checked before the table so "Cadbury Dairy Milk" is a
bar and not a glass of milk. Covered by
`__tests__/product-art-produce.test.ts` and `__tests__/product-thumb-plan.test.ts`.
