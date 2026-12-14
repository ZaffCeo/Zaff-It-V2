# Colour audit — the six rules, measured against this codebase

Written after the founder forwarded the standard colour rules (60-30-10,
grayscale-first, one brand hue, reserved semantics, contrast everywhere,
semantic tokens, light+dark pairing, predictable states). This is not a restatement
of those rules — it is a verdict on **our** system, rule by rule, with the number
that decided it. Where we cannot measure, it says so rather than nodding.

Run at kesari (active): brand `#B45309`, canvas `#FAF6EC`.

| # | rule | verdict | the number |
|---|---|---|---|
| 1 | 60-30-10 | **partial** | accent budget 3.5% (references 3.59%), quiet surface ≥45% (references 50.45%) — but only measurable on a render |
| 2 | grayscale-first hierarchy | **holds** | three text greys at 15.52 / 7.86 / 5.68:1 — hierarchy survives with all hue removed |
| 3 | one brand hue + tints | **holds** | brand literals in `apps/mobile/src`: **0**; dock metal derived, ΔE < 2 from brand |
| 4 | semantic colours reserved | **violated** | 38 files use status colours; "Total MRP Savings" is painted `electricGreen` (success) |
| 5 | contrast, light *and* dark | **was violated — fixed this turn** | dark-ramp brand as text: kesari 3.41, teal 3.13, plum 1.42, ink 1.16 |
| 6 | semantic tokens, no raw hex | **holds** | `brandLiterals: 0`, `offScaleRadius: 0` (ratcheted in CI) |
| 7 | pair light and dark | **engine yes, product no** | dark ramp exists and is now correct; no customer-facing dark mode |
| 8 | predictable states | **partial** | brand has pressed/hover/glow aliases; there is no general `pressed`/`disabled` token |

## Rule 5 — the one that was actually broken

We had "don't just invert colours, desaturate the accent" filed as agreeing with
us, while every merchant/rider screen painted the **raw brand** as text on
charcoal. Measured on `surface1`:

| palette | raw brand on dark | after `brandOnDark` |
|---|---|---|
| kesari `#B45309` | **3.41** ✗ | `#E78346` — 6.30 ✓ |
| teal `#0F766E` | **3.13** ✗ | `#54ADA2` — 6.42 ✓ |
| plum `#5B1E4F` | **1.42** ✗✗ | `#D28ABF` — 6.63 ✓ |
| ink `#1F2937` | **1.16** ✗✗ | `#92A0B4` — 6.43 ✓ |
| makrana `#FFC703` | 10.89 ✓ | unchanged (already passes) |

Plum and ink were not "a bit low" — the brand was **invisible** as text. That is
the failure mode the guidance is warning about, and it only shows up when you
actually swap the palette, which is exactly what our registry makes cheap.

Fixed in the engine: `deriveDarkSurfaces` now returns `brandOnDark`, the brand
lightened only as far as the lightest dark step requires, exposed as
`SURFACE_DARK.brandOnDark`. Four of five palettes change value; makrana is
untouched because it already passed. Six tests hold it: legible on all four
steps, never a white fallback (ΔE > 15 from `#FFFFFF`), still in the brand family
(ΔE < 46), body text AAA, muted AA, and dark steps separable without shouting.

**Swept.** 36 raw-brand foregrounds across 20 dark-surface files now use the
ramp's own brand:

- 16 dark-only files (merchant, rider, admin, sos) — mechanical, no mode logic.
- `CategoryGrid`'s Request-It tile sits on a `SURFACE_DARK` → gold gradient.
- `MerchantKhataScreen` is dark at runtime (`isDark = true`).
- `Chrome` and `EdgeStates` are genuinely mode-aware, so they pick
  `brandOnDark` on dark and `BRAND_FAMILY.brandText` on light instead of
  hard-coding either.

A ratchet now forbids `color: BRAND_COLORS.goldenYellow` (or `brand`) in any file
that also mentions `SURFACE_DARK`. Fills are untouched and must stay raw brand —
white ink sits on them, not the brand.

## Rule 1 — why 60-30-10 is only "partial"

We can measure the *reference* screens (that is where 3.59% and 50.45% come
from: 99 screenshots, pixel-counted) and we can state the budget
(`ACCENT_BUDGET 0.035`, `SURFACE_BUDGET 0.45`). What we cannot do is measure
**our own** screens: there is no renderer in CI and no 360dp screenshots in the
repo. So the budget is a review rule, exactly as `premium.ts` says it is.

The token side holds up: three neutral ramps (cream, light, dark) and one accent.
Nothing in the app can accidentally spend a second hue, because `brandLiterals`
is ratcheted at 0.

## Rule 4 — the honest violation

38 files reference `STATUS_COLORS`, which is fine in itself — error states need
red. The problem is one class: **money saved** is painted with the *success*
green (`Total MRP Savings`, the discount line, savings chips). Savings is a
marketing claim, not the result of an operation. Reusing success green for it
means a palette swap or a colour-blind user cannot tell "your order worked" from
"you saved ₹40".

Recommendation: a `SEMANTIC.savings` role, derived like `premium` is — brand-hued
rather than green — and a ratchet that forbids `successTextLight` in any file
whose name contains `Savings`. Not shipped this turn: it touches the bill
summary, the product card and the offers rail, and it should land with the
screenshots that show it.

## Rule 7 — dark mode exists but you cannot choose it

`deriveDarkSurfaces` is real, tested, and now correct. But the customer app has
no switch: customer surfaces are pinned to cream (`SURFACE_CREAM`), merchant and
rider are permanently dark. So "pair light and dark" is true of the engine and
false of the product. If dark mode is wanted, the work is a preference + a
surface provider, not a repaint — the ramp is already there.

## What this audit does not claim

- No visual verification. No 360dp screenshot was rendered or seen.
- 60-30-10 on our own screens is unmeasured, by design of the CI.
- Nothing was re-coloured for taste; the palette still awaits the founder's hex
  sign-off (`ACTIVE_PALETTE_ID` is the mechanism).
