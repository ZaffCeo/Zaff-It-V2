# Warm Minimalist — what changed, and what it costs

The customer app was saffron on peach. It is now **leaf green on alabaster**: a
bone page (`#F1EEEA`), white cards, one green that means _action_, one terracotta
that means _offer_, and a muted gold kept for the brand mark.

Nothing else in the app moved. Consoles, riders, admin keep the dock they had.

## The five decisions

1. **One palette entry, not fifty-four files.** `packages/shared/src/palette.ts`
   has a `leaf` preset and `ACTIVE_PALETTE_ID = 'leaf'`. Every surface in the app
   derives from it — page, cards, borders, brand fills, chips, states, dark ramps
   — and `kesari` stays in the registry for a one-line rollback.
2. **The brief's green is not shippable as written, so it is split in two.**
   Measured with `packages/shared/src/color.ts`:
   _white on `#609E31` = 3.26:1_ and _`#31310F` on `#609E31` = 4.08:1_ — both
   under AA. So the **fill** is `#4C7F27` (white 4.80:1) and `#609E31` survives
   as `WARM.leaf` for tints, dots, borders and icons where no text sits on it.
3. **The ink is pinned, and measured.** `PaletteSpec.ink = '#31310F'` gives the
   olive-charcoal the design asks for; the engine still measures it (11.52:1 on
   the page) and would have darkened a pin that failed.
4. **Success is no longer the brand's green.** The leaf sits at hue 134.6° in
   OKLCH; the old success `#0C831F` at 144.3°, a 9.6° gap that made "Delivered"
   read as a CTA. Success is now `#0F7C4A` (156.2°, white 5.25:1). The leaf and
   the state green are distinguishable at a glance, which is the point.
5. **The dock is a white pill with a dark button.** Plate `#FFFFFF`, hairline
   `rgba(199,179,162,0.35)`, active tab a `#4C7F27` capsule with white glyph,
   basket badge leaf-green, and the centre ZAFF button a
   `#31310F → #4A6B22` gradient inside a 2dp gold ring with the mark in gold.
   The consoles keep the gold disc (`ZaffDisc` grew a `tone` prop).

## Where the roles live

`packages/shared/src/warm.ts` — `WARM` (canvas, surface, ink, muted, faint, cta,
leaf, sand, sandTint, sandBorder, offer, gold, shadow), plus `CARD_SHADOW`,
`PILL_SHADOW`, `CARD_RADIUS`, `PILL_RADIUS` and `TABULAR`.

Two of those roles carry text and are gated; two are decoration and are gated
**in the other direction** — `npm run palette:check` fails if `leaf` or `sand`
ever becomes legible enough to tempt someone into putting a caption on it.

## What is NOT done yet

Said plainly, because a theme that only re-colours is not the brief:

- **The dock is the pill now — for the customer only.** `CustomerDock` grew a
  `variant`: `pill` is the brief's flat 64dp capsule (16dp gutters, 32dp radius,
  white, sand hairline, disc riding 20dp over the edge), `saddle` is the old
  notched bar the consoles, riders and admin still use. Five slots read
  Home · Explore · [ZAFF] · Basket · Orders; the centre button opens the account
  sheet, which is where the old disc already went. `notchGeometry.ts` and
  `saddleGeometry.ts` are unchanged because the saddle variant still uses them.
  The sticky cart bar above it is still the _saddle_ pill, not the brief's
  full-width bar.
- **Home and Explore are re-coloured and re-detailed, not rebuilt.** What is
  new: the grid card's `+ ADD` pill (the bare `+` disc is gone), terracotta
  discount badges instead of green ones, warm pastel tile backdrops (the cold sky
  blue is gone), a sand Same Day panel instead of the info-blue one, sand "Soon"
  pills, and white service cards instead of the brand's mint tint. What is still
  missing from the brief: the "Trending in Makrana" heading, the PDP sticky bar,
  the full-width sticky cart bar, and the in-chat product cards in Ask Zaffy.
- **Ask Zaffy, PDP, Basket, Checkout, Tracking and Orders were not touched in
  this pass** — they still render the layout they had, now in the new palette.

## Seen, not assumed

`docs/design/preview/` holds three screenshots of the real export (home, home
scrolled to the product cards, Explore). They are produced by
`scripts/preview-shot.mjs`, which drives the committed `dist/` in a real Chromium
— see `docs/PREVIEW_SCREENSHOTS.md` for how the browser is assembled without apt
and how to re-run it after a change.

- **The sticky cart bar above the dock** is the existing saddle pill, not the
  brief's full-width bar.
- **No screenshot test.** The preview is the check: `npm run build:web`, serve
  `apps/mobile/dist`.

## Gates that now cover this

| gate                                             | what it proves                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `npm run palette:check`                          | every real fg/bg pair, **plus** the four warm roles, in both directions                    |
| `npm run palette:check -- all`                   | all six presets, so a rollback is safe too                                                 |
| `apps/mobile/__tests__/palette-registry.test.ts` | the prose in `palette.ts` is measured, and the leaf is ΔE 25.7 from the nearest competitor |
| `packages/shared/__tests__/palette.test.ts`      | brand hue stays > 12° from success, in every preset                                        |
| `node scripts/check-hex-literals.mjs`            | no new literal outside a `*Theme`/`tokens`/`palette` file                                  |
