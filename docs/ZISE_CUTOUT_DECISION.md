# ZISE — white-box images and the cutout pipeline: decision record

**Date:** 2026-11-26 · **Status:** Layer 0 shipped, Layers 1–2 deliberately not.

This records a decision that keeps coming back in different clothes: _make the
product photos look like a studio shot_. It is written down because the tempting
answer (call a background-removal API, store a transparent PNG) is the one that
breaks three of this project's standing rules at once.

---

## 1. The problem, stated precisely

Catalogue photography arrives on backgrounds we do not control. Open Food Facts
and manufacturer pack shots are most often **white-box JPEGs** — a product on pure
white, exported as JPEG, which means the "white" is not a single value and there
is no alpha channel to composite with. Drop one on a cream card and you get a
visible pale rectangle: the card looks like a frame around a photo instead of the
product sitting in the card.

Three ways to fix it, in order of honesty about their cost:

| Layer | Technique                                                                                  | Runs where                  | Cost         | State                        |
| ----- | ------------------------------------------------------------------------------------------ | --------------------------- | ------------ | ---------------------------- |
| **0** | Blurred copy of the same image behind, washed toward the card, plus a drawn contact shadow | Native **and** web, no deps | 0            | **shipped** (`ProductStage`) |
| **1** | `mix-blend-mode: multiply` so white becomes the card colour                                | Web only                    | 0            | **rejected** — see §3        |
| **2** | Real alpha cutout (background removal) stored as a variant                                 | Server, needs compute       | **non-zero** | **not started** — see §4     |

---

## 2. Layer 0 — what shipped, and why it is enough for now

`apps/mobile/src/shared/ui/ProductStage.tsx` uses the photograph twice: scaled and
blurred hard behind, sharp and contained in front, washed toward the card colour,
faded into the card at the bottom, with a soft ellipse drawn under the product.

Why this dissolves a white box rather than framing it: the blurred layer is the
_box's own_ colour. A white JPEG's blur is cream-white; washed toward the card and
faded at the bottom, there is no edge for the eye to find. Nothing is inferred
about the product, nothing is regenerated, and the original bytes are untouched.

Cost: one extra decode per tile, served from memory cache, +2 KB of our own code in
the entry chunk (measured by `verify-export.mjs`).

---

## 3. Layer 1 — `mix-blend-mode: multiply`: rejected

The appeal is obvious: one line of CSS and white disappears. It was rejected for
three reasons, in this order:

1. **It only exists on web.** The product is a React Native app; web is a second
   target. Shipping a treatment that works on `*.workers.dev` and not on the
   Android app the customer actually uses means two visual truths for the same
   catalogue, and the one that looks right is the one nobody buys from.
2. **Multiply is not background removal.** On a cream card it maps white → cream
   (good) and darkens every other colour by the card's tint (bad: a red label goes
   slightly brown). At small sizes it is invisible; at 264px it is a colour cast on
   the product.
3. **It composes badly with the shipped treatment.** Multiply wants a flat
   backdrop; `ProductStage` deliberately has a blurred one. Stacking them gives a
   double-darkened halo.

If a web-only marketing surface ever needs it, it belongs to that surface, not to
the shared card.

**Also corrected here:** a CSS snippet document for a `.product-img-well` class was
proposed for the live `*.workers.dev` storefront. That storefront is the **Expo
web export served by `worker/index.ts`** — a React Native Web bundle with inlined
styles, not a hand-written HTML page. There is no stylesheet to paste into, and a
CSP that already pins `style-src 'self' 'unsafe-inline'` is not the place to add
one. A CSS fix for that deployment cannot work; the fix has to be in the component,
which is where Layer 0 already is.

---

## 4. Layer 2 — real cutouts: not now, and why

A true cutout is the correct end state: one alpha WebP per asset, served instead of
the JPEG on cards, with the original always kept. It is also the most expensive
thing in this whole plan, and three standing constraints bite at once.

### 4.1 Where the cutout may be stored

- **Not Tigris.** Phase 1 has exactly two providers: R2 for public media, Supabase
  Storage for private media (`095`'s `media_assets_provider_matches_visibility`).
  Tigris is an _adapter to add when R2's limits are real_, not a third bucket for
  variants. A cutout of a public pack shot is public media → **R2**.
- **Not medical.** A prescription or KYC document never gets a cutout, never leaves
  the private bucket, and is never sent to any third-party vision service. That is
  a hard rule, not a preference.

### 4.2 Which engine

| Option                                                   | Verdict                                                                                                                 |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Self-hosted `rembg` / `birefnet` behind a URL we control | **Only acceptable engine.** Open source, no per-image charge, data stays ours. Needs a runtime we do not currently run. |
| Cloudflare Images / any managed removal                  | New paid provider → requires explicit approval, and it is _not_ free-tier-safe at catalogue scale.                      |
| `REMOVE_BG_API_KEY`-style SaaS                           | Same, plus it ships customer images to a third party. Declined.                                                         |

### 4.3 What must exist first

1. The **gateway** (`init`/`confirm`/`read`) so a variant write is authorised the
   same way an upload is — otherwise a cutout row is a second, unguarded writer
   into the media registry.
2. A **variant schema row per cutout**: `media_variants` with `kind = 'cutout'`,
   width, height, byte size, checksum, and the source asset id — so the original
   and every derivative are provably linked.
3. A **rights check** before generating: a cutout of an image we may not serve is
   effort spent on something we cannot publish.
4. An **identity guard**: a cutout must not remove the product's own label area.
   For medicine packaging, no generative/cutout edits at all — ever.
5. A **failure path that keeps the JPEG**: if removal fails, the card shows the
   original with Layer 0. A missing variant is never a blank tile.

### 4.4 Trigger conditions to revisit

Build Layer 2 when **all** of these are true:

- the gateway is live and variants are written through it;
- a self-hosted runtime exists (or the founder approves a paid one explicitly);
- a measured share of the catalogue is white-box JPEGs — i.e. someone counted, not
  guessed;
- the queue can be bounded (batch, off-peak, per-asset budget), because removal on
  every upload is exactly the "enhance everything automatically" trap.

---

## 5. What is _not_ in the repository, despite being reported as done

For the record, because a missing file that everyone believes exists is worse than
a missing file:

- `apps/mobile/src/components/ZiseImage.tsx` — **not present** on any branch. The
  only copy anywhere is inside the archived v1.1 zip (`docs/zise-audit/v1.1/…`),
  which is verbatim third-party evidence and is never deployed. Its useful ideas
  (variant widths 160/320/640/1080, warm blurhash placeholder, signed-URL path for
  private assets) are already in the plan, and its `ziseClient` dependency does not
  exist here.
- `apps/mobile/src/components/StudioProductCard.tsx` — **not present.**
- `supabase/functions/zise-bg-remove/index.ts` — **not present**, and if it were
  built as described (Tigris destination, managed removal token) it would have to
  be rewritten, not merged.
- `docs/WORKERS_DEV_WHITEBOX_FIX.md` — **not present**, and its premise is wrong
  (§3).
- `docs/ZISE_BG_REMOVAL_PIPELINE.md` — **not present**; this file replaces it.

Nothing above is a judgement on the intent — the intent is right. It is a record
of what is true, so the next person starts from the repository instead of from a
summary.

---

## 6. One card, not three

A related risk this record settles: there is exactly **one** product-image
component (`ProductStage`) and **one** product card per layout (`ProductCard`,
`CompactProductCard`, `HeroCard`). A second "studio" card next to the existing one
would split the home grid between two looks and guarantee that a fix lands in one
of them. Improvements go into the existing components; a new one needs a new
surface, not a new opinion.
