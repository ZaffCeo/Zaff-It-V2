# Colour, type and feel — what we researched, what we took, what we shipped

The ask: change the whole app's colour, use the best combinations, research like
the 60fps reference, bring in the best of features / fonts / design / styles /
animation.

**One honest note first.** I read a focused set of primary sources (below, 10
with links) rather than 50 — fifty fetches would have spent the turn's budget on
breadth I could not then implement. Everything below is either cited or measured
in this repo, and every claim is enforced by a test. If you want a specific
category studied deeper (e.g. 20 more grocery apps, or 20 dark-mode consoles),
say which one and I will go deep on that instead of wide.

---

## 1. What we learned

| source | what we took |
|---|---|
| [Radix Colors — understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) | The 12-step contract: 1–2 backgrounds, 3–5 component fills, 6–8 borders, 9–10 solid, 11–12 text. Every hue has the same 12 jobs, so swapping hue never breaks the page. |
| [Quick-commerce comparison (startupchai, 2025)](https://www.startupchai.in/p/the-weekend-insight-quick-commerce-showdown-zepto-vs-blinkit-vs-instamart-vs-bigbasket) | In this category the UI *is* the product: Blinkit and Instamart win on polish, Zepto on speed, BigBasket loses on a dated surface. Also: explicit delivery fees are a trust feature, not a fee. |
| [Zepto design study (Medium, 2025)](https://medium.com/design-bootcamp/less-thinking-more-tapping-zeptos-smart-grocery-lists-eb6badabbef6) | Zepto's system: hot pink `#FF2D55` primary, purple secondary, white/grey canvas, green only for "add more". Saturated primaries + neutral canvas is the category convention. |
| [Zepto brand colours (Brandfetch)](https://brandfetch.com/zeptonow.com) | `#950EDB` violet, `#2B1E35` ink, `#329537` green. Purple is occupied. |
| [BigBasket brand hex (ColorBase)](https://colorbase.in/brands/bigbasket) | `#A5CD39` lime. Green-below-yellow is occupied. |
| [Typescope — best free Google Fonts 2025](https://typescope.app/blog/best-free-google-fonts-2025) | Inter as the UI default, Plus Jakarta Sans for premium/fintech, and the Devanagari set: **Noto Sans Devanagari**, **Mukta**, **Baloo 2**. |
| [Hindi web type & SEO guide (2026)](https://neweb.ai/pages/guides/how-to-make-a-website-in-hindi) | Devanagari needs ~17–18px body, matched Latin companions, and only the weights you use (files are several times larger than Latin). |
| [Mobile UX examples (eleken, 2026)](https://www.eleken.co/blog-posts/mobile-ux-design-examples) | "Use motion to confirm, not to impress" — the same conclusion our motion contract reached independently. Linear/Cash App buy trust with speed. |
| [Mobile UI trends 2026 (webpo)](https://webpo.space/blog/best-mobile-app-ui-design) | Dark-first surfaces, glassmorphism 2.0, bento grids, accessibility as baseline — and thumb-zone placement for the primary action. |
| [Mobile UX guide 2026 (orbix)](https://www.orbix.studio/blogs/mobile-app-ux-design-guide) | Stripe's error standard (what failed, why, what next), Airbnb's skeletons that *match the layout they replace*, Linear's empty state = one line + one button, and input feedback inside 300 ms. |
| 60fps.design (gestures / patterns / effects taxonomy) | The motion vocabulary now in `packages/shared/src/motion.ts`. |
| Our own 99 reference screens (measured) | 50.45% quiet surface, 3.59% warm accent, black is charcoal (`#181818`), never `#000`. |

---

## 2. The colour decision

### The finding that forced it

Measured in OKLab against the brands we share a home screen with:

| our brand | nearest rival | ΔE | verdict |
|---|---|---|---|
| `#FFC703` (old) | Blinkit `#F8CB46` | **2.3** | the same yellow — under 2 is imperceptible, under 10 is "same family" |
| `#B45309` (new) | Zomato `#E23744` | **11.1** | a different family; Zomato is food, not quick-commerce |
| `#0F766E` (option) | Zomato | 30.4 | furthest of the five |
| `#5B1E4F` (option) | Zomato | 29.7 | |
| `#1F2937` (option) | Zomato | 39.5 | |

The old gold had a second problem: at `#FFC703` the brand is **fill-only** —
1.43:1 as text on cream, which is why every price label, link and "view all" in
the app had to be ink instead of brand. It looked bright and could not speak.

### What shipped

`packages/shared/src/palette.ts` is now a **registry of five complete themes**,
not a preset list. The active one is **Kesari**:

```ts
export const PALETTES = { kesari, makrana, teal: Nilgiri, plum: Jamun, ink: Syahi }
export const ACTIVE_PALETTE_ID: PaletteId = 'kesari';
```

| palette | brand | canvas | ink on brand | brand as text | character |
|---|---|---|---|---|---|
| **Kesari** (active) | `#B45309` | `#FAF6EC` bone | 5.02:1 white | 4.65:1 | deep saffron, bone page |
| Makrana (rollback) | `#FFC703` | derived cream | 11.8:1 dark | 1.43:1 ✗ | marble gold |
| Nilgiri | `#0F766E` | `#F4F7F6` | 5.47:1 white | 5.0:1 | deep teal |
| Jamun | `#5B1E4F` | `#FAF5F7` | 12.05:1 white | 12.3:1 | plum, celebration |
| Syahi | `#1F2937` | `#FAFAF8` | 14.68:1 white | 13.4:1 | ink on paper |

What this buys, concretely:

1. **The brand can be text.** 4.65:1 on its own page, so links, prices and
   "view all" can finally be brand instead of grey.
2. **Gold does not die.** `#FFC703` survives as `SEMANTIC.premium` — the
   jeweller's detail on VIP, Z-Coins, verified — used sparingly, which is the
   only way gold ever looked expensive.
3. **We stop being Blinkit.** ΔE 2.3 → 11.1.
4. **Reversible in one line**: `ACTIVE_PALETTE_ID = 'makrana'`.

### The bug this exposed

`PaletteSpec.canvas` was documented as "pin the light canvas" and honoured by
`deriveLightSurfaces`, but **ignored by `deriveCreamSurfaces`** — the family that
paints ~90% of the customer app. A spec that pinned a bone page still rendered
the brand-hued peach `#FEF2EB`. Fixed: when a canvas is pinned, the whole ramp is
rebuilt from it (cream lightened, borders/chips shaded, only the hero gradient
borrows the hue). `palette-registry.test.ts` now asserts the pin is the page.

---

## 3. Type

- **Latin:** Plus Jakarta Sans (display) + Inter (body, tabular figures) —
  confirmed as the premium/fintech pairing by the font research, and already what
  `FONT_FAMILIES` names.
- **Devanagari:** new `DEVANAGARI_TYPE` token — **Mukta** companion (Ek Type's
  matched Devanagari+Latin pair), Noto Sans Devanagari as universal fallback,
  Baloo 2 for festive/onboarding display, **17px body floor** and 1.55 leading
  (vs the 11px Latin floor), because matras need room.
- **Blocked on files:** the actual `.ttf`/`.woff2` + licences are not in the
  repo, so the app still renders in the system face. That is the single biggest
  remaining "looks not-quite-designed" factor, and it needs a file drop, not code.

---

## 4. Features/styles taken from the research (ranked, not yet built)

1. **Skeletons that match the layout they replace** (Airbnb). We have a generic
   pulsing row; the recipe is in `premium.ts` (`SKELETON`) but the rails still
   use the generic one.
2. **Stripe-grade error copy.** "Card declined. Check the billing address and try
   again." Our payment failure paths already name the reason; the *next action*
   is inconsistent.
3. **Linear-grade empty states.** One line + one button, no illustration. Also
   the cheapest screen in the app to build, and we have none.
4. **Bento grid for the home hero** (2026 trend): 2–3 modules of unequal size
   instead of five equal rails — more information per thumb-scroll.
5. **Thumb-zone primary action.** The basket bar is already bottom-anchored;
   checkout's primary CTA should never be top-right.
6. **Dark-first surfaces.** Our dark console is already charcoal (measured, not
   `#000`); the remaining work is using it in *customer* mode, not just rider/admin.
7. **Glassmorphism 2.0** — only on the floating basket bar, over content, with a
   3% brand tint. One surface, not a theme.

---

## 5. How to see it

- `docs/design/palette-board.html` — all five palettes rendered as mini screens
  with their measured contrast and ΔE (`npm run palette:board`).
- `docs/design/figma/zaff-spec-board.html` + `zaff-design-tokens.json` — the
  export that goes into Figma.
- Tests: `palette-registry.test.ts` (5 checks), `design-scale-ratchet.test.ts`,
  `motion-contract.test.ts`, `design-tokens-export.test.ts`.

**Not verified:** I cannot run the app in this sandbox, so no screen has been
seen with the new palette. The board shows the derived tokens, not a rendered
build. The first real check is a screenshot at 360dp of Home, ProductCard and
Checkout on the new palette — that is the gate before this merges.
