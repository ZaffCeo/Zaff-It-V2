# Premium UI — a spec built on measurement, not taste

Reference: the 99 screens in Drive `Ui screens` (named copy: `Ui screens (named)`).
Everything we already built stays — this document only says how the same screens
start looking like a premium app instead of a competent one.

Method: `scripts/audit-reference-palette.py` measured all 99 PNGs (5.1 M sampled
pixels). Code debt was measured with the same regexes the ratchet test uses.
No impression is quoted as a fact below unless the number is beside it.

---

## 1. What the references actually do

| colour | share of all pixels | what it is |
|---|---|---|
| `#F7F7F7` | **50.45%** | quiet surface — half the screen |
| `#181818` | 6.47% | charcoal chrome (splash, merchant, admin) |
| `#E7E7E7` | 4.24% | hairlines, dividers |
| `#080808` | 2.39% | deepest shadow tone |
| `#C7C7C7` / `#D7D7D7` / `#B7B7B7` | 5.7% combined | a full neutral ramp — not three greys typed by hand |
| `#F7C708` | **1.97%** | the brand |
| all warm accent incl. tints | **3.59%** | brand + its tints together |
| near-pure black | **1.18%** | almost none — black is charcoal, not `#000` |

Three conclusions, all of them structural:

1. **Half the screen is empty-ish.** Premium in these references is not a
   gradient — it is the *amount of quiet surface* around the content.
2. **The accent is a garnish, not a theme.** 3.6% of the pixels. Our app paints
   brand gold on headers, chips, badges, CTAs and borders at once; that is why
   it reads "bright" and not "premium".
3. **Black is never black.** `#181818` / `#121416`, with a real neutral ramp.
   Pure `#000` appears at 1.18% and mostly inside photographs.

An additional pattern across the cleanest screens (092 home, 013/016 basket,
028 payment, 059 proof-of-delivery): **one thing per screen is allowed to be
loud.** Everything else is surface, one accent, and grey text in exactly three
weights.

---

## 2. The rules (now enforced by tests)

Encoded in `packages/shared/src/premium.ts`, checked by
`apps/mobile/__tests__/design-scale-ratchet.test.ts`.

| # | Rule | Number |
|---|---|---|
| 1 | Accent budget: brand fills + accents per screen | ≤ **3.5%** of area |
| 2 | Quiet surface budget on a customer screen | ≥ **45%** |
| 3 | No pure black surface; dark chrome is charcoal | `SURFACE_DARK.background` |
| 4 | Text floor | **11px**, max **4** sizes per screen |
| 5 | Radii come from one scale | 4 / 8 / 12 / 16 / 24 / pill |
| 6 | Radius follows the role, not the screenshot | `RADIUS_ROLE` |
| 7 | Every shadow is two layers: brand-tinted ambient + tight neutral key | `CARD.flat / raised / floating` |
| 8 | Money uses tabular figures | `NUMERIC` |
| 9 | Loading is a skeleton shaped like the content | `SKELETON` (1200 ms cycle, 300 ms floor) |
| 10 | Sections are further apart than the rows inside them | 24 vs 12 (`RHYTHM`) |

Why radius-by-role matters more than the value: today the app has 14 distinct
radii in use. Two cards in the same list with 13 and 14 look *wrong* without
anyone being able to say why. That is the cheapest visible upgrade we have.

---

## 3. Where our code breaks these rules today

Measured over `apps/mobile/src` (81 files with `StyleSheet.create`):

| debt | count | worst offenders |
|---|---|---|
| `fontSize` below the 11px floor | **138** | `features/home/homeStyles.ts` (9), `screens/customer/discovery/ExploreStreet.tsx` (6), `features/catalogue/components/categoryGridStyles.ts` (5) |
| `borderRadius` off the scale | **95** | `screens/customer/auth/loginStyles.ts` (11), `screens/admin/adminApprovalsStyles.ts` (7), `screens/customer/account/walletStyles.ts` (7), `features/home/components/ProductCard.tsx` (5) |
| hardcoded brand literals (`rgba(255,199,3,…)` / `#FFC703`) | **51** | `components/Chrome.tsx` (5), `VipConciergeScreen.tsx` (5), `CatalogReviewScreen.tsx` (4), `UniversalSearchScreen.tsx` (4) |
| files using a shadow at all | **16 of 81** | every other card is flat — this is why lists look like forms |

The 51 brand literals are the worst of the four, and not for looks: they are
`255,199,3` typed into 17 files. The palette file promises "one line re-themes
the app". These 51 lines quietly break that promise — change the brand and
those chips stay gold. They should be `BRAND_COLORS.brandSoft` /
`withAlpha(brand, 0.12)`.

`design-scale-baseline.json` freezes 138 / 95 / 51. The test fails on growth and
passes on shrinkage; set `DESIGN_BASELINE_WRITE=1` after a cleanup to lock in
the lower number.

---

## 4. What we do next, in order of visible payoff

Each step is independently shippable and independently reviewable.

### Step 1 — Product card (biggest area on the most screens)
`features/home/components/ProductCard.tsx` (5 off-scale radii today).
- square photo, `IMAGE.radius`, `IMAGE.placeholder` behind it, 180 ms fade
- card = `CARD.flat` (hairline, no drama); the *photo* carries the tile
- price in `NUMERIC`, MRP struck at `NUMERIC.strikeWeight`
- stepper 44dp, gap ≥ `RHYTHM.minTouchGap`
- accent only on the add button, nothing else — target: brand ≤ 3.5% of the tile
Reference: 054 `category_super_kirana.png`, 064 `category_fresh_sabzi.png`.

### Step 2 — Home (`092_home.png` is the closest reference we have)
- one hero, then rails; section gap 24, inside-report 12
- category tiles: no text over art (standing rule), caption under the tile
- the `1 BANANA LAUNCH` style banner exists in the reference — keep exactly one
  loud block on the screen
- skeletons shaped like each rail (`SKELETON`), never a spinner

### Step 3 — Basket → Payment (money path)
References: 013 / 016 (basket), 028 (payment), 055 / 056 (checkout review), 099 (COD).
- money column right-aligned + tabular, so totals stack
- courtesty line items (delivery ₹30/₹15/free, tax zero, COD) exactly as
  `docs/design/checkout.md` already specifies — this is a *visual* upgrade only
- payment sheet = `CARD.floating`, sheet radius 24, `CHOREO.sheetEnterMs`

### Step 4 — Status screens (tracking, proof, refund)
References: 003 / 041 / 053 (tracking), 059 (proof of delivery), 070 (refund),
042 (alert review), 049 (not serviceable).
- one timeline component, three states, colours from `SEMANTIC_RAMPS` only
- `049_location_not_serviceable.png` gives us the exact tone: "Arrey! Hum Yahan
  Abhi Deliver Nahi Karte" — friendly Hindi, no red alarm, retry + change pin

### Step 5 — Empty states (we have none; the references have none either)
This is our one chance to *beat* the reference set:
- empty cart: what we recommend, not a shrug — 3 tiles + "pichhli baar yahi liya tha"
- empty orders, no-results: same component, one line of Hinglish, one action

### Step 6 — Debt sweep (mechanical, safe)
51 brand literals → tokens; 95 radii → `RADIUS_ROLE`; 138 tiny sizes → raise to
11/12. Do it file-by-file with the ratchet numbers dropping each time.

---

## 5. Figma

The connection is **read-only and currently blocked**: `get_team_projects`
returned *"Figma denied access to team … Invalid scope"*, so I cannot list or
edit the team's files. What I *can* do the moment you paste a file link:

- read the file tree, styles and published components (`get_file`,
  `get_file_styles`, `get_file_components`)
- export any frame as PNG/SVG (`get_images`) and measure it like I measured the
  99 screens
- read and post comments (`get_comments`, `post_comment`) — a design review loop

What no API can do here: create frames or edit layers. There is no
node-creation tool on this connection. So the practical split:

1. You (or a designer) create the file — one page per flow is enough.
2. I read it, export frames, and turn them into tokens + components in code.
3. I comment on the frames with the numbers above (accent %, radius drift) so
   the file and the code cannot drift apart.

To unblock the read scope: reconnect Figma in Arena, and send the file URL
(`figma.com/design/<key>/…`).

---

## 6. Blocked on you (cannot be invented)

1. **Logo as vector** — only `zaff-it-logo.jpg` exists. A JPG logo blurs on a
   splash at 3x. Need SVG/AI/PDF.
2. **Font files** — `tokens.ts` names `PlusJakartaSans`, `Inter`, `JetBrainsMono`
   but the app must ship the actual `.ttf`/`.woff2`, and the licence. Until the
   files arrive, the typography scale is a shape, not a typeface.
3. **Brand sign-off on two hexes** — current brand is `#FFC703`; the reference
   renders read closer to `#F7C708`. One of them is the truth; I will not pick.
4. **Product photos** for the 9 fresh items still without art.

---

## 7. Definition of done (per screen, reviewable)

A screen is "premium" here when all seven are true:

- [ ] brand + tinted accent ≤ 3.5% of the frame
- [ ] ≥ 45% quiet surface
- [ ] ≤ 4 text sizes, none below 11px
- [ ] every radius from `RADIUS_ROLE`
- [ ] prices tabular
- [ ] loading shows a skeleton with the final layout's shape
- [ ] screenshot at 385dp and 360dp attached to the PR

The last one is the rule that has bitten us before: no frontend claim without a
screenshot at both widths. This sandbox has no browser, so that check has to
happen on your side or in CI, not in my word.
