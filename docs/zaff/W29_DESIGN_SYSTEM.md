# W29 — Zaff-It Master Design System (PR #85)

> Founder reference: Amul Butter Product Details screenshot (2026-12-01).
> Goal: us level ki visual quality poore app me — consistent, reusable system.
> Rule: **additive tokens only** — 36+ existing screens regression-safe.

## 1. Surfaces (kaun sa family kahan)

| Family | Token | Use |
|---|---|---|
| **CREAM** (light) | `SURFACE_CREAM` | **Customer-facing screens** (PDP, Home, Search, Category, Cart, Wallet…) — founder reference language |
| DARK | `SURFACE_DARK` | Merchant + Rider (night-duty friendly, workflows already dark) |
| Light (neutral) | `SURFACE_LIGHT` | Legacy/shared neutral — migrate to CREAM per-phase |

`BRAND_COLORS` additions: `cream #FFF9E9`, `softBg #F5F5F3`, `successGreen #218653` (founder palette).

`MOTION` additions: `spring` / `springSnappy` (UI-thread reanimated) — existing fast/base/smooth/slow untouched.

## 2. CoreKit components (`apps/mobile/src/components/ui/CoreKit.tsx`)

| Component | Notes |
|---|---|
| `PressableScale` | Subtle 0.97 press feedback, spring release — sab interactive surfaces ka base |
| `PrimaryButton` | h56 gold, charcoal ink (Add to Basket jaisa) |
| `SecondaryButton` | White surface, cream border |
| `PriceText` | Integer-paise safe, MRP strike optional |
| `OffBadge` | Soft green % OFF — sirf real mrp/price math se |
| `StatusChip` | success / gold / muted / danger / cream tones |
| `QuantityStepper` | Animated qty bump, gold plus, 44dp targets |
| `ShopRow` | "Available from Local Shops" row (icon, name, city, stock chip, price, Select) |
| `TrustStrip` | 3-up honest platform-backed claims |
| `CircleIconButton` | Hero floating actions (44dp) |
| `ProductImage` | Fixed dims, contain, honest fallback icon |
| `formatRupees` | Edge formatting helper |

## 3. Honesty rules (founder mandate — non-negotiable)

1. **No fabricated ratings/reviews** — PDP assurance row = In Stock + Quality Assured chips (real stock + merchant-backed claim), star block skip.
2. **No fabricated pack sizes** — Choose Pack Size shows the REAL catalog unit; sibling sizes only when real store catalog rows exist.
3. **No "Fresh & Pure"/"Popular" marketing chips** — hero chips = category (real) + % OFF (real math) + low/out-of-stock (real).
4. **No fake distance** — shop rows show city (geo distance only when coordinate data flows end-to-end).
5. **Carousel dots = real image count** (currently 1 — scales automatically when multi-image arrives).
6. Wishlist = **real local persistence** (AsyncStorage `zaff.wishlist.v1`), not a dead heart.

## 4. PDP (Phase-2) — structure = founder reference, logic = untouched

Hero (cream gradient, floating circle actions, honest chips) → category pill → title/subtitle → assurance chips → price/MRP/OFF → Choose Pack Size → Available from Local Shops → TrustStrip (Local Shop Sourced · 25-30 MIN · Easy Returns) → Product Information accordion (+ substitution policy — existing logic) → sticky bottom bar (Selected + price | stepper | Add to Basket) → **cross-platform replace-basket confirm Modal** (Alert.alert web no-op fixed).

Preserved live logic: zone-scoped offers (CR-W25 r3), fetch seq identity (r4), zero-stock clearing (r5), store-scoped stepper, added-price basket totals (r2), substitution policies, honest fallback product (harness).

## 5. QA

- `PDP_TEST=1` harness scene: 13 structural checks (title/sub/assurance/price/OFF/pack/shops/trust/info/CTA/back/share/wishlist) — **PDP_OK**.
- **Pixel QA DONE (W29 P2.1)**: headless-Chromium web export of the real PDP (qa/pdp-qa.tsx harness entry, app index untouched) at 412×915@2x — hero/body/accordion screenshots reviewed against the founder reference; fixes applied: wishlist heart color now follows state (was always red), meaningless single-image pager dots removed. Splash verified brand-perfect (gold infinity logo, mascot, language selector) on the full-app export.
- Gates: tsc 0 errors · eslint 0 errors · TYPING_OK / HOME_SMOKE_OK / SOS_OK / VIP_OK / PDP_OK.

## 6. Next phases (same system)

P3 shop-selection+explore polish → P4 Home+Search cream migration → P5 Basket/Checkout/Payment → P6 Orders/Tracking/Profile/Wallet/Splash/Login → P7 visual QA sweep.
