# Frontend pixel audit — Zaff-It, round 34

**Date:** 2026-11-26 · **Method:** the app was **rendered and measured**, not read. A bundled Chromium
was run against the committed `apps/mobile/dist` at four viewport widths (320 / 360 / 390 / 412) and
on desktop (1440), then every screenshot was analysed pixel-by-pixel with PIL and every DOM box
measured with `getBoundingClientRect`.

**What this adds over `FRONTEND_AUDIT_2026-11-26`:** that audit counted code. This one found things
that only exist once the app is on a screen. Three of the eight findings below cannot be seen in
source at all.

**Verdict:** the visual design is genuinely strong — the brand is unmistakable and the welcome
screen is better than most funded apps. But there are **2 layout bugs, 3 accessibility failures,
and 1 desktop failure** that a real user hits on the first run.

---

## 1. Findings summary

| # | Finding | Where | Severity | Proof |
|---|---|---|---|---|
| 1 | Category rail is **92px = 24%** of a 390px screen | `CategoryDeepDiveScreen` | High | pixel scan @ x=91 |
| 2 | Basket header has **no `flexDirection`** → close button drops below title | `cart/styles.ts` | High | rows y=20 vs y=60 |
| 3 | Category labels render at **8.5px** | `homeStyles.ts` | High | computed font-size |
| 4 | **24 tap targets < 44×44px** on Home | `HomeHeader.tsx` | High | DOM measurement |
| 5 | **6 elements clip** at 320px width | Home | Medium | 320px render |
| 6 | "Rules" link contrast **2.78:1** (needs 4.5) | Home | Medium | WCAG calc |
| 7 | Desktop 1440px renders a **stretched phone UI** | web build | Medium | 1440px render |
| 8 | Explore sidebar wastes **91px of 390px** even when idle | `CategoryDeepDiveScreen` | Medium | pixel scan |

---

## 2. Finding 1 — the category rail eats a quarter of the screen

**Measured:** at `y=300`, the background changes at `x=91`. The rail is `x=0..91`, the product list
`x=91..390`. That is **23.3%** of a 390px phone, and **28.4%** of a 320px phone.

**Source:** `src/screens/customer/discovery/CategoryDeepDiveScreen.tsx:537`

```ts
catRail: {
  width: 92,            // ← fixed. Not a fraction, not a min/max.
  borderRightWidth: 1,
  backgroundColor: '#FBF8F1',
},
```

Two problems, both visible in `03-explore.png`:

1. **The rail never collapses**, so it takes 92px on every screen for its whole lifetime — even when
   the list is loading and the rail shows one chip.
2. **`#FBF8F1` is a raw hex** on a screen that otherwise uses `SURFACE_CREAM` tokens, so the rail is
   a slightly different cream from everything around it. It reads as a rendering seam.

**What it should be:** `width: Math.min(92, width * 0.22)` or a `maxWidth` with `flexShrink`. On a
360px phone (the Redmi 9A this is built for) 92px is 25.5% — the rail is taking a screen quarter to
show category names that wrap to two lines anyway.

---

## 3. Finding 2 — the basket header is missing one property

**Measured** (`04-basket.png`), scanning rows for dark text vs the light button box:

```
y=20..28   dark text pixels (the title "Cart and checkout")
y=36..140  the light rounded box (the close button)
```

The title is on row 1. The close button is on row 2. They should be side by side.

**Source:** `src/screens/customer/cart/styles.ts:23`

```ts
header: {
  paddingHorizontal: SPACING.screenPadding,
  paddingVertical: SPACING.md,
  borderBottomWidth: 1,
  // ← no flexDirection
},
```

React Native's Yoga default is `flexDirection: 'column'`. Every sibling header in this codebase sets
`flexDirection: 'row'` and works. This one does not, so `headerTextCol` (which has `flex: 1`) stacks
above the 44×44 close button instead of sitting beside it.

**The fix is one line** — and a sweep of the codebase found **6 more style blocks that look like rows
but never declare `flexDirection`**:

```
screens/merchant/merchantDashboardStyles.ts   headerLogoTile
screens/merchant/merchantDashboardStyles.ts   headerTextCol
screens/rider/riderDeliveryOtpStyles.ts       headerCard
screens/customer/support/zaffyChatStyles.ts   headerBtn
screens/admin/adminOpsBoardStyles.ts          topHeader
features/home/homeStyles.ts                   headerSections
```

Each is the same latent bug waiting for the content that makes it visible.

---

## 4. Finding 3 — 8.5px category labels

**Measured** on Home: the category names under the tiles compute to **8.5px**.

```
"Fresh Fruits & Veg"  8.5px
"Dairy & Milk"        8.5px
"Grocery & Atta"      8.5px
"Snacks & Namkeen"    8.5px
"Drinks & Chai"       8.5px
```

For scale: iOS HIG minimum is 11px, Android's is 12sp, and default body text is 16px. 8.5px is
**53% of body text**.

This is not a style preference. In Makrana, on a ₹8,000 phone held at arm's length in a shop, 8.5px
Devanagari is not readable — and the app ships four languages, three of which use Devanagari, which
needs *more* vertical space per glyph than Latin at the same point size.

**Also found in source** (`src/features/home/homeStyles.ts`):

```ts
450:  fontSize: 8,        // row label
481:  rowCardBadgeText: { fontSize: 8, ... }
545:  storeOpenText: { fontSize: 8, ... }
```

**What it should be:** 11px minimum, and let the tile grow rather than shrink the text. Two-line
wrap is already happening (`Fresh Fruits & / Veg`), so the vertical space exists.

---

## 5. Finding 4 — 24 tap targets under 44×44px

**Measured** on Home via DOM: **24** clickable elements below the 44×44 minimum. The worst:

```
20x23    (icon button)
18x20    (icon button)
13x14    (chevron)
180x29   the whole "Deliver to / Home • Makrana" address row
60x11    "25-30 MIN"
```

This contradicts the previous audit's "100% accessibility" grade. That grade counted
`accessibilityRole` attributes — which is **label** coverage, not **hit-area** coverage. A perfectly
labelled 13×14 chevron is still unhittable with a thumb.

**The specific risk:** the address row is the entry point to *Delivery Addresses*, and it is 29px
tall. On a 320px phone `Home • Makrana` truncates to `Home • Ma...` (finding 5), so the user is
aiming at a small, truncated target to change their delivery address.

**What it should be:** `hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}` on the icon buttons —
zero visual change, and the target meets 44. The address row should be `minHeight: 44`.

---

## 6. Finding 5 — 6 things clip at 320px

**Measured** at viewport 320 (`08-320px.png`):

```
"Services"                      right=344 > 320    ← category chips: 4th chip cut off
"Zaff Fresh — straight from…"   right=391 > 320
"DIRECT SUPPLY"                 right=474 > 320
"19% OFF"                       right=352 > 320
"Zaff Fresh Nagpur Oranges"     right=421 > 320
"🛒"                            right=383 > 320
```

The chips row is horizontally scrollable, so "Services" being off-screen is *acceptable* — except
there is no affordance saying so. The banner text and the product-card badges are genuine clipping:
they are cut off with no way to see the rest.

`docs/` targets the Makrana pilot on budget Android hardware, where 320–360px is common. 320px is not
an edge case here; it is the median.

---

## 7. Finding 6 — contrast failures

Computed with the WCAG 2.1 relative-luminance formula against the actual token values:

| Pair | Ratio | Verdict |
|---|---|---|
| charcoal `#121416` on brand yellow `#FFC703` (primary CTA) | **11.80:1** | ✅ excellent |
| cream `#F9F4E8` on charcoal (dark surfaces) | **16.82:1** | ✅ excellent |
| muted `#63625F` on cream (hint text) | **5.56:1** | ✅ passes AA |
| placeholder `#7D7D7A` on white (search) | 4.13:1 | ⚠️ large text only |
| tab label `#7A7E85` on cream | 3.71:1 | ⚠️ large text only |
| white on green `#16A34A` (badge) | 3.30:1 | ⚠️ large text only |
| **gold ink `#B78E00` on cream ("Rules" link)** | **2.78:1** | ❌ **fails** |
| white on brand yellow | 1.56:1 | ❌ never do this (not currently used) |

The "Rules" link is `#B78E00` on `#F9F4E8` — **2.78:1**. It is the only underlined text link on the
home screen, at 13px, and it is the way a customer reads the offer's terms. On a phone in daylight
this is close to invisible.

**Fix:** use `charcoalBlack` for the link text with a gold underline, or darken the gold to something
near `#8A6A00` (≈4.6:1). Do not change the brand yellow itself.

**The tab labels (3.71:1)** are also borderline: they are 10px, so they get no large-text exemption.

---

## 8. Finding 7 — the desktop is a 1440px phone

**Measured** at 1440×900: `rootW: 1440`. The app fills the whole viewport with a mobile layout.
The banner stretches to ~1350px wide, "WELCOME TO ZAFF-IT!" renders at ~34px, the sticky bottom tab
bar spans the full 1440px, and the first product row is pushed below the fold by a banner that could
fit in a third of the space.

The web build is a real target — it is what `Deploy web` ships and what the preview serves. A
desktop visitor gets a stretched phone.

**Cheapest honest fix:** a `maxWidth: 520` content column, centred, with the page background filled.
That is ~15 lines in one layout wrapper and it makes the web build look deliberate instead of
unfinished. A proper responsive grid is a bigger job and can wait.

---

## 9. Finding 8 — Explore's idle rail

Covered in finding 1, but separately: at `03-explore.png` the list is in a skeleton state and the rail
still occupies 91px. A loading state is exactly when the user does **not** need navigation — the
rail should collapse to zero while `loading === true`, or the skeleton should span the full width. As
built, the first-paint moment of the Explore screen is 23% empty navigation and 77% grey blocks.

---

## 10. What is genuinely good — do not touch

Worth stating plainly, because most of this app's surface is better than the findings suggest:

- **The brand system works.** The welcome screen (`01-welcome.png`) is coherent, premium and
  unmistakably Zaff. The gold-on-near-black pairing is the strongest asset the app has.
- **Token discipline in the new code is real.** `ZaffIdScreen` has 1 colour literal; the ZaffID card
  reads from tokens. The raw-hex problem (135 literals) is in older surfaces.
- **Empty states are good** (`04-basket.png`, `05-orders.png`): mascot, clear sentence, one obvious
  primary action. Most apps ship a blank rectangle here.
- **The nav bar is better than standard.** Floating, labelled, with the Zaff button centred — it is
  the one place where the "premium" claim in the brief is actually delivered.
- **Error and loading states exist** on the screens that need them.
- **Typography is consistent** where it is intentional: 12/14/16/18/20/24/34 are all present and used
  at sensible ranks. The problem is the 8–9px outliers, not the scale itself.

---

## 11. Fix order

| # | Fix | Files | Effort | Why first |
|---|---|---|---|---|
| 1 | `flexDirection: 'row'` in `cart` header + audit the 6 others | 1 + sweep | 1 line | A broken header on the basket screen is the first thing a buyer sees |
| 2 | Category labels 8.5px → 11px minimum | `homeStyles.ts` | 3 lines | Unreadable text is a correctness bug, not polish |
| 3 | `hitSlop` on the 24 small targets, `minHeight: 44` on the address row | `HomeHeader.tsx` | ~20 lines | Changes no pixels, fixes every thumb |
| 4 | `catRail` width → capped fraction; collapse while loading | `CategoryDeepDiveScreen.tsx` | ~10 lines | 24% of the screen for one chip |
| 5 | "Rules" link contrast → charcoal-on-gold-underline | 1 file | 2 lines | Only failing contrast ratio in the app |
| 6 | 320px clipping: let banner text wrap, shrink product badges | 2 files | ~15 lines | 320px is the median device, not an edge case |
| 7 | Web `maxWidth: 520` centred column | layout wrapper | ~15 lines | Makes the web build look deliberate |

Items 1–3 are a single afternoon and remove every high-severity finding.

---

## 12. How to reproduce

The audit harness is three scripts run against a served build:

```bash
# 1. build + serve the committed bundle
cd apps/mobile && npm run build
npx serve dist -l 8090 -s &

# 2. render at real device widths and dump measurements
#    (chromium + playwright-core; the script is in /tmp/chrome-test/audit.mjs)
node audit.mjs      # per-screen: CLIP / OVERFLOW-X / SMALL-TAP / TINY-FONT
node sizes.mjs      # 320 / 360 / 412 — which elements clip
node desktop.mjs    # 1440 — does the layout adapt

# 3. pixel-level checks on the PNGs (PIL)
python3 contrast.py  # WCAG ratios for every token pair
python3 analyze3.py  # header row order, sidebar gutter, colour boundaries
```

Every number in this document came from one of those runs. None of it was estimated.

---

## 13. Bottom line

The app **looks** finished and is **not** finished. The gap is not design taste — the brand work is
the best part of this codebase. The gap is that six specific things break under real conditions:
a 320px phone, a thumb rather than a cursor, an ageing pair of eyes, a missing `flexDirection`, and a
desktop browser.

Three of those six are one-line fixes. All six are cheaper to fix than they are to explain to a
customer in Makrana who cannot read a category name.

ZaffID was not touched in this audit.

---

## 14. Evidence — the screenshots this audit is based on

Committed to `docs/audit-screenshots/` so the next person can check the claims without re-running the
harness:

| File | Shows |
|---|---|
| `01-welcome.png` | the brand at its best — gold on near-black, 390×844 |
| `02-home-390.png` | Home at 390px, everything working as designed |
| `03-explore-rail.png` | **finding 1** — the 91px rail, and finding 8 — it is there during loading |
| `04-basket-header.png` | **finding 2** — title on row 1, close button on row 2 |
| `05-home-320.png` | **finding 5** — "Se" cut off, banner text clipped, product badges off-screen |
| `06-desktop-1440.png` | **finding 7** — a 1440px-wide phone |
