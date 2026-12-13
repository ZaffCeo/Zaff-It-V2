# ZAFF-IT V2 — Professional Frontend Architecture Audit & Proposal

**Status:** read-only audit. **No source file was modified for this document.**
**Date:** 2026-11-26
**Branch:** `arena/565f9ef2-zaff-it-v2` @ `a5255ce`
**Scope:** `apps/mobile` (115 tracked source files, 49,740 LOC), `packages/shared`, `worker`, `supabase/functions`, `scripts`, `.github`, `docs`
**Requested by:** founder — Feature-Based Modular + DDD + Shared Design System, modular monolith (no micro-frontends)

---

## 0. Executive summary

The codebase is **healthier than its file sizes suggest**, and it is **far from the
folder tree in the proposal**. Both facts matter.

What is already right — verified, not assumed:

- **Layering holds.** `components/` never imports `screens/`. `services/` never imports
  `screens/`. There is no upward dependency anywhere.
- **No circular dependencies** found between modules.
- **Zero Vercel.** No hosting provider leak (see the Vercel removal audit).
- **Security model intact.** Service-role/Razorpay/R2 secrets exist only in edge
  functions; `scripts/security-check.mjs` gates it on every CI run.
- **Server-side by default.** Exactly **2** `supabase.functions.invoke` call sites and
  **no** `supabase.storage` use in the client. Business logic is not in the UI.
- **DB invariants gate.** 84 migrations, 101 tables, 64 functions (62 SECURITY DEFINER)
  checked on every push.

What is genuinely broken — and it is not the folder names:

| #   | Problem                               | Measure                                                                                                                                              | Why it matters                                                                 |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| P1  | God-screens                           | `CustomerHomeScreen` **3,688** lines / **29** `useState` / 10 `useEffect`; `AccountComplianceScreen` 1,969 / 26; `OrdersAndSupportScreen` 1,877 / 24 | Every change is high-risk. **This is what shipped the invisible banner.**      |
| P2  | Zero screen tests                     | **45 screens, 0 tested.** 10 test files total, all pure-logic                                                                                        | A screen refactor has no safety net. Blocks any migration.                     |
| P3  | No format/lint baseline for structure | No Prettier, no `dependency-cruiser`, no import-boundary rule                                                                                        | Nothing stops a bad import tomorrow.                                           |
| P4  | Duplicated navigation systems         | `PremiumTabBar` **917** lines _and_ `nav/ZaffTabBar` **674** — both live, `ZaffBarGlass` dead                                                        | 1,591 lines for one tab bar. This is the residue of the rejected #145 rebuild. |
| P5  | Domain logic buried in screens        | `MerchantInsightsCard`, `MerchantKhataCard`, `MerchantSettlementCard` live under `screens/` but are **components**                                   | Wrong folder = wrong ownership = wrong tests                                   |
| P6  | Docs sprawl                           | **26** `.md` files in `docs/` root, 92 total, audits mixed with runbooks                                                                             | Nobody can find the current truth                                              |
| P7  | Design system split                   | `ui/CoreKit` (526) + `ui/PremiumKit` (912) + `@zaff-it/shared/tokens`                                                                                | Three sources of visual truth                                                  |

**Direct answer to the proposal:** the _target_ architecture is right. The _first move_
must not be the folder tree. A 45-screen, 0-test app cannot be restructured safely, and
the proposal's own Stage 3 ("dependency and import analysis") and Stage 7 ("regression
checks") both currently have **no tooling and no tests to run**.

---

## 1. Existing architecture — what is actually there

### 1.1 Current tree (verified)

```
apps/mobile/
├── App.tsx                     (App root, providers)
├── index.ts                    registerRootComponent(App)
├── src/
│   ├── components/             15 flat files + ui/ (2 kits) + nav/ (15 files)
│   ├── hooks/                  1 file  (usePrefersReducedMotion)
│   ├── i18n/                   16 files (en, hi, hi-Latn, mr, devanagari + fonts)
│   ├── navigation/             RootNavigator.tsx (481 lines, 4 role stacks)
│   ├── screens/                45 screens in admin/ customer/ merchant/ rider/
│   ├── services/               9 files (supabase, otp, razorpay, push, zaffy…)
│   ├── store/                  useAppStore.ts (376 lines, ~46 keys)
│   └── utils/                  3 files
├── __tests__/                  8 test files (pure logic only)
└── dist/                       (gitignored build output)

packages/shared/src/            types.ts (465) · validation.ts · tokens.ts
worker/                         index.ts — Cloudflare ASSETS + security headers
supabase/functions/             16 Deno edge functions
```

### 1.2 Actual routes — 45 screens, 4 role stacks

Not Expo Router. **React Navigation v7** with nested native-stack + bottom-tabs:

| Stack          | Screens                                                                                                                                                                                                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Root           | `SplashAndOnboarding`, `LoginOtp`, `MerchantRoot`, `RiderRoot`, `AdminRoot`, `CustomerRoot`                                                                                                                                                                                                                                          |
| Customer stack | 24 screens (Home, ProductDetail, StoreDetail, CategoryDeepDive, UniversalSearch, CartCheckout, RazorpayCheckout, OrderTracking, Wallet, ZaffId, Services, Laundry, Pro, Invite, RatingTip, RequestIt, VipConcierge, ZaffyChat, AddressBook, NotificationCenter, AccountCompliance, OrdersAndSupport, MerchantRegister, CustomerTabs) |
| Customer tabs  | HomeTab · ExploreTab · AccountTab · CartTab · TrackingTab                                                                                                                                                                                                                                                                            |
| Merchant tabs  | Orders · Catalog · Khata · Ads · Store                                                                                                                                                                                                                                                                                               |
| Rider tabs     | Duty · Handover · KYC                                                                                                                                                                                                                                                                                                                |
| Admin tabs     | Approvals · Radar · Catalog · Merchants · COD Vault · Geofence                                                                                                                                                                                                                                                                       |

**Expo Router compatibility: not applicable today, and not a free swap.** The app is
`registerRootComponent(App)` with a 481-line imperative navigator. Expo Router requires
file-based routes + `expo-router/entry` + typed routes, and **cannot express four role
stacks branching from an auth/role gate** without reorganising into route groups
(`(auth)`, `(customer)`, `(merchant)`, `(rider)`, `(admin)`) and moving the role gate into
`_layout.tsx`. That is a **rewrite of navigation**, not a rename. See §7.

### 1.3 Domain → code map (all 23 requested domains)

| #   | Domain                       | Exists?          | Current location                                                                                     | Health                                         |
| --- | ---------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1   | Authentication               | ✅               | `LoginOtpScreen` (1,435) · `services/otpAuth` · `services/appLock` (**dead**)                        | God-screen                                     |
| 2   | Location & serviceability    | ✅               | `AddressBookScreen` (1,053) · `utils/serviceability` (+test) · `geocode-makrana` fn                  | OK                                             |
| 3   | Home & dynamic homepage      | ✅               | `CustomerHomeScreen` (3,688) + `home/` (3 files)                                                     | **God-screen**                                 |
| 4   | Quick Commerce               | ✅               | `CartCheckoutScreen` (1,571) · `ProductDetailScreen` (1,051)                                         | God-screen                                     |
| 5   | Grocery / Zaff Fresh         | ✅               | `CategoryDeepDiveScreen` · `StoreDetailScreen` · `homeData` categories                               | Buried in home                                 |
| 6   | Categories & catalogue       | ✅               | `CategoryDeepDiveScreen` (733) · `get_store_catalogue` RPC                                           | OK                                             |
| 7   | Brands & collections         | ⚠️ partial       | No brand screen; `brand` field on products only                                                      | **Missing**                                    |
| 8   | Search & discovery           | ✅               | `UniversalSearchScreen` (1,079) · `services/productLookup` · `openFoodFacts`                         | God-screen                                     |
| 9   | Local marketplace            | ✅               | `StoreDetailScreen` · `MerchantRegistrationScreen`                                                   | OK                                             |
| 10  | Sellers & storefronts        | ✅               | `MerchantStoreScreen` (757) · `AdminMerchantsScreen`                                                 | OK                                             |
| 11  | Cart & multi-vendor checkout | ⚠️ single-vendor | `store/useAppStore` cart slice · `CartCheckoutScreen`                                                | Cart is single-store by design (`cartStoreId`) |
| 12  | Orders & management          | ✅               | `OrdersAndSupportScreen` (1,877) · `MerchantOrdersScreen`                                            | **God-screen**                                 |
| 13  | Payments                     | ✅               | `razorpayCheckout` (+test) · `RazorpayCheckoutScreen` · `checkout-create-*` fns · `razorpay-webhook` | OK, fail-closed                                |
| 14  | Delivery & tracking          | ✅               | `OrderTrackingScreen` · `RiderTasksScreen` · `rider-location` tables                                 | OK                                             |
| 15  | Same-day delivery            | ✅               | `eta_min/max` + `order-lifecycle` fn                                                                 | OK                                             |
| 16  | Advertising & sponsored      | ✅               | `MerchantAdsScreen` · `AdminOpsBoardScreen` · `adViewerSalt` impression flow                         | OK                                             |
| 17  | Local services & bookings    | ✅               | `ServicesScreen` (882) · `ServiceJobsScreen` · `LaundryScreen`                                       | OK                                             |
| 18  | Zcoin & loyalty              | ✅               | `WalletScreen` (1,515) · `utils/zCoinTiers` · wallet RPCs                                            | God-screen                                     |
| 19  | Customer profile & ZaffID    | ✅               | `ZaffIdScreen` · `AccountComplianceScreen` (1,969)                                                   | **God-screen**                                 |
| 20  | Notifications                | ✅               | `NotificationCenterScreen` · `services/push` · `notify-sweep` fn                                     | OK                                             |
| 21  | Support                      | ✅               | `OrdersAndSupportScreen` · `RequestItScreen`                                                         | God-screen                                     |
| 22  | Localization & a11y          | ✅               | `i18n/` 16 files, 4 languages, `LocalizedText`, WCAG AA palette gate                                 | **Best-in-repo**                               |
| 23  | Analytics                    | ❌               | No client analytics; ad impressions only                                                             | **Missing (by choice)**                        |

**Result: 19 of 23 domains exist. 2 are partial (brands, multi-vendor cart). 2 are absent (analytics, brand pages).**

---

## 2. Findings detail

### 2.1 Dependency graph — the good news

```
screens/  ──▶  components/  ──▶  shared/tokens
    │              │
    │              └──▶ utils/, hooks/
    ├──▶  services/  ──▶  supabase  (+ integrations)
    ├──▶  store/
    ├──▶  i18n/
    └──▶  navigation types

FORBIDDEN AND NOT PRESENT:
  components/ ──✗──▶ screens/        (0 occurrences — verified)
  services/   ──✗──▶ screens/        (0 occurrences — verified)
```

This is the single most important finding: **the architecture is already
uni-directional.** A feature-based migration is a _reorganisation_, not an untangling.

Two real violations:

1. **Components stranded in `screens/`** — `MerchantInsightsCard`, `MerchantKhataCard`,
   `MerchantSettlementCard` are components imported by `MerchantDashboardScreen` and
   `MerchantKhataScreen`. Additionally `MerchantDashboardScreen` itself is **unused**
   (not routed).
2. **Cross-screen component imports** — `UniversalSearchScreen` and
   `CategoryDeepDiveScreen` both import from `ProductDetailScreen` (they import a
   component that lives in a screen file).

### 2.2 Dead code (verified by import graph)

| File                                           | Lines | State                                                                                         |
| ---------------------------------------------- | ----- | --------------------------------------------------------------------------------------------- |
| `components/nav/ZaffBarGlass.tsx`              | —     | **Never imported**                                                                            |
| `screens/merchant/MerchantDashboardScreen.tsx` | 852   | **Never routed, never imported**                                                              |
| `services/appLock.ts`                          | —     | **Never imported** (documented in `docs/security/APP_LOCK.md` — decide: wire it or delete it) |

Also flagged: `PremiumTabBar` (917) and `nav/ZaffTabBar` (674) both exist and both are
live; `ZaffBarGlass` is a third, dead tab-bar-related file.

### 2.3 State management reality

`useAppStore.ts` is **376 lines**, one Zustand store, ~46 keys spanning session, role,
language, zone, address, cart, coupons, notifications. It is **not** the problem people
assume — it is small and flat. The problem is the inverse: **93 `useState` calls across
the 4 biggest screens** sit outside it, so session-adjacent state is scattered.

### 2.4 Test coverage

| Layer                                  | Files  | Tested                                         |
| -------------------------------------- | ------ | ---------------------------------------------- |
| Pure logic (`utils`, `i18n`, `shared`) | ~25    | ✅ 8 test files                                |
| `services/`                            | 9      | 1 (`razorpay-config`)                          |
| `components/`                          | 32     | 1 (`ask-zaffy-banner`, source-text assertions) |
| `screens/`                             | **45** | **0**                                          |
| Edge functions                         | 16     | Deno `check` only                              |

The safety net exists **only where risk is lowest**.

### 2.5 Tooling gap vs the proposal

| Tool               | Proposed | Present                                        | Note                                                                                    |
| ------------------ | -------- | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| TypeScript strict  | ✅       | ✅ `strict`, `noUnusedLocals`, `noImplicitAny` | Good                                                                                    |
| ESLint             | ✅       | ✅ flat config, 0 errors                       | Good                                                                                    |
| Prettier           | ✅       | ❌                                             | Formatting is unenforced                                                                |
| dependency-cruiser | ✅       | ❌                                             | **Boundary rules are not enforced** — the good layering today is convention, not a gate |
| Jest               | ✅       | ❌ (uses `node --test`)                        | Current choice is fine and fast; adding Jest is optional                                |
| RNTL               | ✅       | ❌                                             | Blocks screen tests                                                                     |
| Maestro            | ✅       | ❌                                             | No E2E                                                                                  |
| pnpm               | ✅       | ❌ npm workspaces                              | Migration is possible but **not free** (see §7)                                         |
| Expo Router        | ✅       | ❌ React Navigation v7                         | See §7                                                                                  |
| TanStack Query     | ✅       | ❌ manual `useState`+`useEffect` fetching      | Root cause of P1                                                                        |
| React Hook Form    | ✅       | ❌ manual form state                           | Contributes to P1                                                                       |
| Zod                | ✅       | ✅ in `packages/shared`                        | Underused in the client                                                                 |

---

## 3. Target architecture (adapted to this repo, not copied)

I am **adopting your layering** and **rejecting the parts that would break this app
today**. Both are justified below.

### 3.1 Adopted

- Feature-based modular architecture, DDD-aligned domains.
- No micro-frontends. Modular monolith. ✅ agreed.
- `core/` = technical infrastructure; `features/` = business; `shared/` = reusable UI.
- Feature owns its components, hooks, services, types, tests.
- Design system as a **separate package** (extended from `packages/shared/tokens`).
- Dependency rules enforced by tooling, not by convention.

### 3.2 Rejected or deferred — with reasons

| Proposal                                  | Verdict        | Reason                                                                                                                                                                                                                                                                |
| ----------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migrate to **Expo Router**                | ⏸ **defer**    | It is a navigation rewrite (4 role stacks + auth gate), independent of folder structure. It does not reduce risk; it adds a second large change on top of a 45-screen, 0-test app. **Do it only after screen tests exist**, as its own dedicated project.             |
| **pnpm** workspaces                       | ⏸ **defer**    | Two workspaces (`apps/*`, `packages/*`) with `npm ci` green and a verified lockfile. pnpm brings a lockfile migration, `node_modules` layout change, and an Expo/Metro resolution risk **for zero user-facing gain right now**. Revisit when a third package appears. |
| `apps/mobile/app/` file routes            | 🚫 **not now** | Meaningful only with Expo Router. Current `navigation/` stays; it gets _split by role_ instead.                                                                                                                                                                       |
| `backend/supabase` + `backend/cloudflare` | ⏸ **defer**    | Moving `supabase/` and `worker/` breaks Cloudflare build command, wrangler paths, `npm run functions:deploy`, and CI. Pure churn. Keep at root; document the map.                                                                                                     |
| 15 mandatory folders per feature          | 🚫 **omit**    | Your own rule: _"chhote feature ke liye unnecessary 15 folders banana professional architecture nahi hai."_ Features get folders **only when they have content**.                                                                                                     |
| `features/navigation/`                    | 🚫 **omit**    | Navigation is foundation, not a feature. It becomes `core/navigation/`.                                                                                                                                                                                               |

### 3.3 Target tree

```
apps/mobile/src/
├── core/                          technical foundation — no product knowledge
│   ├── navigation/                RootNavigator split per role
│   │   ├── RootNavigator.tsx
│   │   ├── customer/  merchant/  rider/  admin/
│   │   └── types.ts
│   ├── providers/                 theme, i18n, query, error boundary
│   ├── config/                    env, feature flags
│   ├── api/                       ⭐ one supabase client + typed RPC wrapper
│   ├── auth/                      session, role guard
│   ├── storage/  logging/  security/
│   └── hooks/                     cross-cutting (debounce, network, responsive)
│
├── features/                      business domains — each owns its world
│   ├── home/
│   │   ├── components/            HeaderBrand, PromoCarousel, CategoryRail, ProductCard
│   │   ├── hooks/                 useHomeCatalogue, useHomeFilters, useZaffAds
│   │   ├── homeRows.ts  ✅ (already extracted, tested)
│   │   ├── homeData.ts
│   │   └── HomeScreen.tsx
│   ├── catalogue/                 CategoryDeepDive, StoreDetail, product detail
│   ├── search/
│   ├── cart/
│   ├── checkout/                  + payments
│   ├── orders/                    + tracking
│   ├── wallet/                    zcoin, referrals
│   ├── account/                   profile, addresses, ZaffID, compliance
│   ├── services-marketplace/      electrician/plumber/laundry bookings
│   ├── advertising/
│   ├── merchant/                  store, khata, ads, settlement
│   ├── rider/
│   └── admin/
│
├── shared/                        reusable, product-agnostic
│   ├── ui/                        Design System: Button, Input, Card, Badge, Skeleton, Toast, Sheet
│   ├── layouts/                   ScreenLayout, AuthLayout
│   ├── hooks/
│   ├── utils/  types/  constants/  animations/
│
├── integrations/                  third-party adapters — no domain logic
│   ├── supabase/  cloudflare-r2/  razorpay/  sms/  maps/  notifications/
│
├── i18n/                          unchanged (best-in-repo, do not touch)
└── assets/
```

**Key difference from the proposal:** `core/` and `shared/` are separated by _who may
import them_ — `core/` is infrastructure that `features/` call into; `shared/` is UI
that `features/` compose. The proposal merges both into `shared/`; splitting them keeps
the dependency rule enforceable.

### 3.4 Module dependency rules (to be automated)

```
shared/        ──▶  (nothing)                    must not import core/ or features/
core/          ──▶  shared/  integrations/
integrations/  ──▶  (nothing but vendor SDKs)    must not import features/ or shared-ui
features/*     ──▶  shared/, core/, integrations/, i18n/
features/A     ──✗─▶  features/B                 ONLY via features/B/index.ts
core/          ──✗─▶  features/
screens        = inside features, not a layer
```

Enforced by `dependency-cruiser` in CI. **This is what stops tomorrow's drift** — today
the good layering is luck + review.

---

## 4. Migration mapping (existing → proposed)

| Existing path                                                     | Proposed path                                                           | Screens   | Risk     | Stage     |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- | --------- | -------- | --------- |
| `src/screens/customer/CustomerHomeScreen.tsx`                     | `features/home/HomeScreen.tsx` + `components/` + `hooks/`               | 1 (3,688) | **High** | 3         |
| `src/screens/customer/home/*`                                     | `features/home/`                                                        | —         | Low      | 2 ✅ done |
| `src/utils/*`                                                     | `shared/utils/`                                                         | —         | Low      | 2         |
| `src/hooks/usePrefersReducedMotion.ts`                            | `shared/hooks/`                                                         | —         | Low      | 2         |
| `src/design tokens` (`@zaff-it/shared/tokens`)                    | `packages/design-system/` (re-export, no break)                         | —         | Low      | 2         |
| `src/components/ui/{CoreKit,PremiumKit}`                          | `shared/ui/` (split by component)                                       | 2 files   | Medium   | 2         |
| `src/components/` (15 flat)                                       | `shared/ui/` or `features/*/components/`                                | 15        | Medium   | 2–5       |
| `src/components/nav/` (15)                                        | `core/navigation/`                                                      | 15        | Medium   | 2         |
| `src/components/PremiumTabBar.tsx` (917) + `nav/ZaffTabBar` (674) | **one** tab bar in `core/navigation/`                                   | 2→1       | Medium   | 2         |
| `src/services/supabase.ts`                                        | `core/api/` + `integrations/supabase/`                                  | 1         | Medium   | 2         |
| `src/services/{otpAuth,push,razorpayCheckout}`                    | `integrations/*`                                                        | 3         | Medium   | 2         |
| `src/services/{productLookup,openFoodFacts,zaffy}`                | `features/*/services/`                                                  | 3         | Medium   | 3–5       |
| `src/store/useAppStore.ts`                                        | `core/state/` (split: session / cart / ui)                              | 1 (376)   | Medium   | 4         |
| `src/navigation/RootNavigator.tsx`                                | `core/navigation/` split by role                                        | 1 (481)   | Medium   | 3         |
| `src/screens/customer/*` (24)                                     | `features/{catalogue,checkout,orders,wallet,account,search,services}/*` | 24        | **High** | 3–6       |
| `src/screens/merchant/*` (8)                                      | `features/merchant/` (3 cards out of `screens/`)                        | 8         | Medium   | 5         |
| `src/screens/rider/*` (3)                                         | `features/rider/`                                                       | 3         | Low      | 6         |
| `src/screens/admin/*` (6)                                         | `features/admin/`                                                       | 6         | Low      | 6         |
| `src/i18n/` (16)                                                  | **unchanged**                                                           | —         | **None** | —         |
| `supabase/`, `worker/`, `scripts/`, `.github/`                    | **unchanged** (deferred consolidation)                                  | —         | None     | —         |

**Dead code decision needed (not deleted without approval):**

| File                                                 | Recommendation                                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `components/nav/ZaffBarGlass.tsx`                    | delete (never imported)                                                                               |
| `screens/merchant/MerchantDashboardScreen.tsx` (852) | delete **or** wire it — it is a finished screen nobody routes to                                      |
| `services/appLock.ts`                                | wire it (there is a whole `docs/security/APP_LOCK.md`) or delete                                      |
| `components/PremiumTabBar` vs `nav/ZaffTabBar`       | keep `PremiumTabBar` (routed), delete `ZaffTabBar` **after** confirming its visual work is superseded |

---

## 5. Testing & CI strategy

Current gates are good and must stay: `tsc` · `node --test` · DB invariants ·
`security-check` · Deno check · ESLint · CodeQL · Semgrep · Trivy · Gitleaks.

Additions, in the order they unlock migration:

1. **`dependency-cruiser`** — encode §3.4. _Without this, the target tree decays._
2. **`prettier`** — one formatting baseline, enforced in CI. Cheap, removes diff noise.
3. **Screen-level tests (RNTL)** — required **before** moving any screen. Start with the
   4 god-screens: `CustomerHomeScreen`, `CartCheckoutScreen`, `OrdersAndSupportScreen`,
   `AccountComplianceScreen`. Behaviour contracts only: renders, key copy, primary tap.
4. **Maestro** — 3 critical flows after the first screen migration: browse→cart→checkout,
   login→OTP, order→track.
5. **Renovate** — optional; dependabot is already active.

**Rule to adopt:** _a screen may not be moved until it has a test._ That single rule is
what makes the whole migration safe.

---

## 6. Naming & coding standards (proposed, to be written into the repo)

- `features/<domain>/<Component|hook|service|type>.ts(x)`; no index barrel imports across
  features except `features/X/index.ts`.
- Screens end in `Screen.tsx`; components never do.
- A file over **300 lines** must be split or carry a written justification.
- No `useState` for server data — server state goes through `core/api` + a query hook.
- Shared UI takes props only; it must not import `features/`.
- All money in integer paise (`Paise` type exists — keep it).
- Every new feature ships with a `README.md` (one paragraph: what it owns, what it exposes).

---

## 7. Migration plan — small, independently testable stages

Each stage: green gates, its own PR, revertable alone.

| Stage | Work                                                                                                                                                                                                                                            | Output                    | Risk               |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------ |
| **0** | ✅ **done** — `homeRows.ts` pure module + behavioural tests                                                                                                                                                                                     | foundation of stage 3     | none               |
| **1** | **Guardrails first.** Add `dependency-cruiser` (§3.4 rules as warnings), Prettier, and a `features/` skeleton with a documented `index.ts` contract. **No file moves.**                                                                         | drift becomes visible     | none               |
| **2** | **Foundation moves** (mechanically safe): `utils/`→`shared/utils/`, `hooks/`→`shared/hooks/`, `services/`→`integrations/`, `ui/*Kit`→`shared/ui/`, `nav/`→`core/navigation/`. Delete the 3 dead files (approval). Collapse the 2 tab bars to 1. | flat tree becomes layered | Low — imports only |
| **3** | **Home feature** — split `CustomerHomeScreen` (3,688) into `features/home/{components,hooks}`. **First** write a behaviour test for the screen.                                                                                                 | proves the recipe         | Med                |
| **4** | **State** — split `useAppStore` into `core/state/{session,cart,ui}`; move the 93 scattered `useState` groups into feature hooks.                                                                                                                | god-screens shrink        | Med                |
| **5** | **Commerce** — cart, checkout, orders, wallet, account each become a feature (5 PRs).                                                                                                                                                           | 5 more god-screens gone   | Med                |
| **6** | **Operations** — merchant, rider, admin features.                                                                                                                                                                                               | done                      | Low                |
| **7** | **Docs** — archive audits into `docs/archive/`, write `docs/architecture/*`.                                                                                                                                                                    | findable truth            | none               |
| **8** | **Optional, separate project:** Expo Router, pnpm. Only after stages 1–7 with tests green.                                                                                                                                                      | —                         | High               |

**Rollback:** every stage is a commit on this branch. `main` @ `ec7be20` is untouched.
Stage 2 is rename-only and reverts with `git revert`.

---

## 8. Architecture guard automation

On every PR (extends `.github/workflows/ci.yml`):

```
tsc --noEmit
eslint .
prettier --check
depcruise src --config .dependency-cruiser.js     ← new
node --test apps/mobile/__tests__/*.test.ts        ← grows with RNTL
node scripts/check-db-invariants.mjs
node scripts/security-check.mjs
deno check supabase/functions/*/index.ts
[new] architecture report as a PR comment
        - files over 300 lines
        - features without tests
        - features importing another feature's internals
        - new circular dependencies
```

The report is advisory; the four hard gates (`depcruise`, `tsc`, `eslint`, `security-check`)
are blocking.

---

## 9. Risks

| #   | Risk                                                               | Mitigation                                                                 |
| --- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| R1  | **Moving screens with no tests** breaks production silently        | Rule: no move without a test. Stages 3+ start with tests.                  |
| R2  | `CustomerHomeScreen` is 3,688 lines and has been fixed 3 times     | Split behind a behaviour test; migrate in 5 sub-PRs, not one               |
| R3  | React Navigation → Expo Router tempts a "while we're here" rewrite | Explicitly deferred to Stage 8, separate project                           |
| R4  | Two live tab bars — deleting the wrong one changes the UI          | Screenshot-compare both before deleting (the QA harness already does this) |
| R5  | Large renames break `@/` aliases or Metro resolution               | Stage 2 is imports-only; `tsc` + export + wrangler dry-run catch it        |
| R6  | 26 root docs get "cleaned" and lose real decisions                 | Archive, never delete; one `docs/README.md` index                          |
| R7  | pnpm migration breaks `npm ci` lockfile                            | Deferred; if done, it is its own PR with a lockfile diff review            |

---

## 10. What I need from you (decisions)

1. **Approve the target tree** in §3.3 — specifically the `core/` vs `shared/` split and
   deferring Expo Router + pnpm. Or overrule.
2. **Dead code:** delete the 3 unused files, or wire `appLock` / `MerchantDashboard`?
3. **Two tab bars:** confirm `PremiumTabBar` (the routed one) is the keeper.
4. **Docs:** archive `docs/*.md` audits into `docs/archive/` — approve?
5. **Stage 1 now?** It adds only tooling + an empty `features/` skeleton. Zero source
   moves. That is the safest possible next step.
6. **Stage 2** needs one decision: rename `services/` → `integrations/` **and**
   `utils/` → `shared/utils/` in a single PR, or split into two.

---

## Verdict

**Adopt the architecture. Do not adopt the migration order.**

Your target — feature modules, DDD domains, design system package, dependency rules — is
correct and this repo is closer to it than its file sizes suggest: the layering already
holds, there are no cycles, and no Vercel/secret leakage.

But the repository has **45 screens and 0 screen tests**. The proposal's Stage 3 and
Stage 7 assume an import-analysis tool and a regression suite that **do not exist yet**.
Moving 115 files before building those two things is how a working app breaks.

So: **guardrails first, foundation second, features third, screens last** — and
**Expo Router + pnpm deferred** until tests exist. That ordering is what makes the
structure _stay_ professional instead of decaying back after three sprints.

> Architecture ka goal sabse bada folder tree banana nahi, balki changes ko safe,
> predictable aur maintainable banana hai. — agreed, and that is exactly the order above.
