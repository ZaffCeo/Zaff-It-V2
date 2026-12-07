# Frontend audit — hygiene & structure

**Date:** 2026-12-07 · **Scope:** `apps/mobile/src`, `packages/shared`, `worker/`, the deployed web bundle
**Method:** measured, not eyeballed. Every number below comes from a command in §10.
**Verdict:** the codebase is in **good** shape — better than most at this stage — with **one serious
performance defect**, **two structural blind spots**, and **one missing safety net**.

Baseline at audit time: `npm test` 415/415 · `npm run verify` 10/10 · `tsc` clean · 0 circular deps ·
0 `@ts-ignore` · 0 TODO/FIXME · 204 source files / 61,721 lines.

---

## 1. Scorecard

| Area | Grade | Why |
|---|---|---|
| Layer discipline | **A** | 0 features→screens, 0 shared→features, 0 core→features. depcruise: 0 errors |
| Dead code | **A** | 0 orphan screens (43/43 registered), 1 truly empty catch, 0 skipped tests |
| Type hygiene | **A−** | 4 `any` escapes, all in one file; 0 `@ts-ignore`; strict `tsc` clean |
| i18n consistency | **B** | 4 locales at 524/524/524/524 keys — but **289** strings still hardcoded |
| Naming / file layout | **A−** | Uniform conventions; `src/components/` is the one folder outside the model |
| Performance (bundle) | **D** | **3.5 MB of unused icon fonts** ship on every first load |
| Performance (render) | **B−** | 25 screens fetch directly; 242 ref-during-render warnings |
| Accessibility | **C+** | 70% pressables labelled; 20/34 images unlabelled |
| Error resilience | **D** | **no ErrorBoundary, no crash reporting** anywhere |
| Test coverage of logic | **C** | 13 of 15 feature-hook files untested (`passkeyErrors` and `orderLifecycleContract` are pure and covered) |

---

## 2. The one serious defect: 3.5 MB of icon fonts nobody uses

The app imports **one** icon family — `Ionicons`, 74 call sites, zero others:

```
grep -rh "@expo/vector-icons" apps/mobile/src | sort -u   →  Ionicons only
```

The web export ships **19** font families:

```
dist fonts: 19 files, 3971 KB
Ionicons (the only family used): 380 KB
dead font weight: 3591 KB
```

`AntDesign · Entypo · EvilIcons · Feather · FontAwesome ×5 · FontAwesome6 ×5 ·
Fontisto · Foundation · MaterialCommunityIcons · MaterialIcons · Octicons ·
SimpleLineIcons · Zocial`

**Impact:** first load is JS 7,087 KB + fonts 3,971 KB + PNGs 3,516 KB ≈ 14.5 MB.
The dead fonts are **24.6%** of that. On a ₹8,000 Android phone over 4G in Makrana, that is
several seconds of a spinner for glyphs no screen draws. `MaterialCommunityIcons.ttf` alone is
**1,280 KB**.

**Why no gate caught it:** `check-structure.mjs` budgets hex colours, i18n strings, screen lines,
modal counts and dead style keys — nothing measures the shipped bundle. `verify-export.mjs` checks
that `dist/` is *current*, not that it is *lean*.

**Fix (S, ~1 h):** restrict the font set to Ionicons. Either a Metro `assetRegistryPath`
whitelist, or replace the `@expo/vector-icons` import surface with a single local
`Ionicons` re-export so the other families are never reachable, then rebuild and confirm
`dist` fonts = 1 file / 380 KB. Add a bundle-budget assertion to `verify-export.mjs` so this
cannot regress.

---

## 3. Structural blind spots

### 3.1 `src/components/` is outside the layer model

Every documented layer — `packages/shared → shared → core → features → screens` — has a rule.
`src/components/` (14 files, **4,768 lines**, 7.7% of the frontend) has none, and it is not in
`docs/CODE_STRUCTURE.md`'s layer diagram at all. What lives there is not "generic UI":

| File | Lines | Who imports it |
|---|---|---|
| `WelcomeOffersSlider.tsx` | 747 | **only** `features/home/components/HomeHeader.tsx` |
| `SearchBar.tsx` | 675 | `CustomerHomeScreen` + `HomeHeader` |
| `AskZaffyBanner.tsx` | 606 | **only** `features/home/components/HomeRows.tsx` |
| `ReorderRail.tsx` | 254 | **only** `HomeHeader` |
| `AnimatedWordmark.tsx` | 195 | **only** `HomeHeader` |
| `Celebration.tsx` | 205 | cart + Razorpay screens |
| `Chrome.tsx` | 545 | merchant screens |

**Four** of the largest files (1,802 lines) are imported by exactly one home-feature file each —
precisely the shape `features/home/components/` exists to prevent. The rest is shared chrome that
belongs in `shared/ui/` or a named `core/chrome/`.

**Fix (M, ~3 h):** move the home-only four into `features/home/components/`; move `Chrome` +
`StateViews` + `EdgeStates` into `shared/ui/`; delete the folder. Then add a depcruise rule that
`src/components/` may not exist — a folder with no rule becomes a dumping ground by default, and
this one already has 4.7k lines in it.

### 3.2 The screen-size ratchet covers 7 of 20 big screens

`SCREEN_LINE_BUDGET` gates 7 screens. Thirteen screens over 600 lines are **not gated**, so they
can grow freely:

```
851  admin/AdminApprovalsScreen.tsx        649  customer/orders/OrderTrackingScreen.tsx
795  customer/discovery/ProductDetailScreen 645  customer/discovery/CategoryDeepDiveScreen
695  customer/discovery/StoreDetailScreen   630  merchant/MerchantAdsScreen
689  customer/services/ServicesScreen       624  merchant/MerchantOrdersScreen
683  customer/support/ZaffyChatScreen       610  customer/orders/RatingTipScreen
682  rider/RiderShiftKycScreen              603  admin/AdminOpsBoardScreen
654  merchant/MerchantInventoryScreen
```

The ratchet protects the files someone already bothered to shrink. The other thirteen have no
ceiling, and two of them (`AdminApprovalsScreen` 851, `ServicesScreen` 689) also carry the most
direct-DB calls in the codebase.

**Fix (S):** add all 13 at their current line count. Growth then fails, and each split lowers a
number. No refactor is required today — this only closes the gap.

---

## 4. Architectural debt the rules allow

### 4.1 61 direct Supabase calls inside 25 screens

`docs/CODE_STRUCTURE.md` says a Supabase call belongs in `features/<area>/hooks/use*.ts`. The
reality:

```
61  supabase.from() / supabase.rpc() call sites in screens
25  screen files involved
 7  customer/services/ServicesScreen.tsx        ← worst
 6  merchant/MerchantAdsScreen.tsx
 6  admin/AdminApprovalsScreen.tsx
 4  customer/home/CustomerHomeScreen.tsx
 4  customer/discovery/UniversalSearchScreen.tsx
 ... 20 more
```

depcruise only forbids the *reverse* direction (features→screens); nothing forbids a screen from
talking to the database. So the data layer is optional in practice, and screens that need data
fastest skip it.

Why it matters beyond tidiness: a screen that queries directly cannot be tested without a renderer,
cannot share caching with the feature hook that queries the same table, and holds its own
`loading/error` state (14 screens do). Retry and error-copy logic diverge — that divergence is what
produced the "No network connection" bug fixed earlier this week.

**Fix (L, staged):** start with `ServicesScreen` (7 calls) and `MerchantAdsScreen` (6) — extract
`features/services/hooks/useServiceJobs.ts` and `features/merchant/hooks/useMerchantAds.ts`. Add
i18n + structure budget entries as they move. Do not attempt all 61 in one PR.

### 4.2 `formatRupees` lives in a UI kit, and 36 places ignore it

One correct implementation exists — in `shared/ui/CoreKit.tsx`, which means importing a *component
module* to format a number. Result: 36 ad-hoc `` `₹${x.toFixed(2)}` `` sites elsewhere, so rounding,
lakh/crore grouping and the ₹ glyph itself can differ screen to screen.

**Fix (S, ~1 h):** move to `packages/shared/src/money.ts` (pure, testable, already the documented
home for "math/strings that use no React"), re-export from `CoreKit` for compatibility, migrate the
36 sites, add a lint rule.

### 4.3 `invoiceBill.ts` reaches through seven `../` into another package

```ts
import { BRAND_COLORS } from '../../../../../../packages/shared/src/tokens.ts';
```

The comment explains why (`node --test` does not resolve the bundler alias, and the import is used
at runtime, not just for types). But `packages/shared` declares `./tokens` in `exports`, and 117
other files import it correctly. The workaround is one file; the risk is that it becomes the
pattern for the next testable helper.

**Fix (S):** add a `tsconfig` path mapping for the test runner (or a tiny `test/aliases.mjs`), then
import `@zaff-it/shared/tokens`. Same for the `../../../shared/utils/escapeHtml.ts` sibling import
in the same file.

---

## 5. Missing safety net: no ErrorBoundary, no crash reporting

```
grep -rn "ErrorBoundary\|componentDidCatch\|getDerivedStateFromError" apps/mobile/src  → 0
grep -rn "Sentry\|@sentry" apps/mobile/package.json                                  → 0
App.tsx  →  69 lines, no boundary around <RootNavigator />
```

The web shell is the production surface, and any render-time throw in any of 43 screens produces a
blank white page with no message, no retry, and **no signal to you**. The repo already documents
`EXPO_PUBLIC_SENTRY_DSN` in `docs/ops/OPERATIONS_RUNBOOK.md` but the dependency was never added,
so the doc describes an integration that does not exist.

This is not a code-quality issue, it is a "you find out from a customer" issue — and the app's
busiest screens (`CustomerHomeScreen`, `WalletScreen`, `CartCheckoutScreen`) are the largest and
most stateful.

**Fix (M, ~2 h):** one `<ErrorBoundary>` in `App.tsx` around `NavigationContainer` that renders a
`StateViews` error card with a reload action, plus `globalThis.onerror` / `unhandledrejection`
hooks that log through the same channel. Crash reporting can follow (Sentry or a
`client_errors` table via the same stack) — the boundary is the part that must ship before launch,
because it turns a blank screen into a message.

---

## 6. Accessibility — measurable, not aspirational

```
pressable-like elements: 394
with accessibilityLabel:  275  (70%)
files where NO pressable has a label: 9
  10  screens/merchant/MerchantOrdersScreen.tsx   ← 10 unlabelled, the worst single file
   4  screens/customer/account/DeleteAccountModal.tsx
   4  screens/customer/account/NameEditorModal.tsx
   3  screens/customer/merchant/MerchantRegistrationScreen.tsx
   3  screens/admin/AdminVaultScreen.tsx
   2  screens/customer/account/LegalModal.tsx
   1  screens/admin/AdminMerchantsScreen.tsx
   1  screens/admin/AdminZonesScreen.tsx
   1  features/merchant/components/MerchantInsightsCard.tsx

Image elements: 34 · labelled: 14 · unlabelled: 20
```

70% on headings is fine for an MVP; the problem is *which* 30% is missing. `MerchantOrdersScreen`
is a fulfilment screen — 10 icon-only buttons with no label means a screen-reader user cannot
accept an order. The two account modals are **destructive** actions (delete account, rename).

**Fix (S, ~1.5 h):** the 9 files above hold **29** unlabelled pressables. Do the 3 destructive/operational files first
(`MerchantOrdersScreen`, `DeleteAccountModal`, `NameEditorModal`), then the rest. Add an
`eslint-plugin-react-native-a11y` rule set to the lint gate so new pressables without labels fail.

---

## 7. React Compiler warnings: 301, mostly one root cause

```
242  react-hooks/refs              (18 files)
 36  react-hooks/set-state-in-effect
 8   react-hooks/preserve-manual-memoization
 6   react-hooks/purity
 6   react-hooks/immutability
 2   no-unused-vars
 1   @typescript-eslint/no-unused-vars
```

Concentrated in animation code:

```
49  core/navigation/docks/StaffDock.tsx
47  components/AskZaffyBanner.tsx
23  core/cart/components/StickyCartPill.tsx
18  core/navigation/components/TabBarItem.tsx
16  screens/customer/auth/SplashAndOnboardingScreen.tsx
12  components/Celebration.tsx
12  core/cart/components/CartFlightLayer.tsx
11  shared/ui/HomeMotion.tsx
```

The dominant pattern is the classic one:

```tsx
const press = useRef(new Animated.Value(1)).current;   // ref read during render
```

This is *correct today* — it is the documented React Native animation idiom, and it works. It is
also exactly what the React Compiler (which the lint config already assumes) cannot reason about.
The warnings are non-blocking now, but they will become build failures the day the compiler is
enabled, and there is no note saying which are deliberate.

**Fix (M):** 8 files hold **188** of the 242 ref warnings. Convert to
`useState(() => new Animated.Value(...))`, which has identical behaviour and no ref read during
render. The top 4 alone are **137**.
Set `--max-warnings` to a number that only ratchets down.

---

## 8. Hygiene — what is genuinely clean

Worth stating plainly, because this is rare and it is the reason the rest is fixable:

| Check | Result |
|---|---|
| `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck` | **0** |
| `TODO` / `FIXME` / `HACK` / `XXX` | **0** |
| `console.log` in shipped source | **0** (2 deliberate `console.warn`, both font/OTP diagnostics) |
| `eslint-disable` | **7**, all `react-hooks/exhaustive-deps`, all documented |
| Truly empty `catch` blocks | **1** (`SearchBar.tsx:230`, an `AsyncStorage` write) |
| Skipped/todo tests | **0** |
| Circular dependencies | **0** (290 modules, 1,329 edges) |
| Dead screens | **0** (43/43 registered in the navigator) |
| Barrel bypass (`@/shared/ui/X`) | **0** (gate 5 holds) |
| Layer inversions | **0** |
| Service keys / secrets in client source | **0** (only `EXPO_PUBLIC_*`, demo OTP double-gated) |
| Hardcoded colour hexes | 237, all inside per-file budgets that only ratchet down |
| Locale parity | 524/524/524/524 keys across en / hi / hi-Latn / mwr |

The `any` count is **4**, all in `Chrome.tsx`'s style-array flattening (`: any`, `as any[]`,
`as any` ×2). Two other grep hits are the English word "any" inside comments.

---

## 9. Prioritised backlog

| # | Item | Severity | Effort | Fixes |
|---|---|---|---|---|
| 1 | Whitelist icon fonts to Ionicons | **High** | 1 h | −3.5 MB first load (24.6% of it) |
| 2 | ErrorBoundary + crash signal in `App.tsx` | **High** | 2 h | blank screen → readable message |
| 3 | 29 a11y labels on 9 files (3 first) | **High** | 1.5 h | screen-reader use of fulfilment + destructive actions |
| 4 | Move `formatRupees` to `packages/shared`, migrate 36 sites | Medium | 1 h | money formatting drift |
| 5 | Add the 13 ungated screens to the size ratchet | Medium | 20 min | silent growth |
| 6 | Retire `src/components/` into `features/home` + `shared/ui` | Medium | 3 h | 4.7k lines outside the layer model |
| 7 | Extract `ServicesScreen` + `MerchantAdsScreen` data hooks | Medium | 4 h | first 13 of 61 direct-DB calls |
| 8 | Top-4 animation files: `useRef(...).current` → `useState` | Medium | 4 h | 137 of 242 ref warnings |
| 9 | `invoiceBill.ts` → package import | Low | 30 min | 7-level relative import |
| 10 | i18n: 289 hardcoded strings, worst = `AdminOpsBoardScreen` (20) | Low | 6 h | 3 of 4 locales incomplete in places |

Items 1–3 are the ones I would not ship a launch without. 4–6 are the ones that get harder every
week. 7–10 are steady ratchet work and are already visible in the existing gates.

---

## 10. How every number was produced

```bash
# layer rules            npx depcruise apps/mobile/src packages/shared/src --config .dependency-cruiser.cjs --output-type err-long
# font weight            find apps/mobile/dist -name '*.ttf' | xargs du -k | sort -rn
# icon families in use    grep -rh '@expo/vector-icons' apps/mobile/src | sort -u
# dead font share        python: total_ttf vs Ionicons.ttf
# size ratchet gap       node: SCREEN_LINE_BUDGET keys vs find -name '*Screen.tsx' | wc -l
# direct DB calls        grep -rc 'supabase\.\(from\|rpc\)' apps/mobile/src/screens
# a11y                   node: count <Pressable|TouchableOpacity> vs accessibilityLabel per file
# props                  npx eslint . -f json  → group by ruleId
# i18n debt              node scripts/i18n-audit.mjs
# hygiene greps          @ts-ignore / TODO / console / catch / skip / empty-catch
# bundle                 node: read dist js, line lengths, family markers
```

Reproduce with `npm test`, `npm run verify`, `npm run arch:report`, `node scripts/i18n-audit.mjs`,
`npx eslint . -f json`.

---

## 11. What this audit did **not** do

- **No edits.** This is a report; nothing in `apps/mobile/src` was changed.
- **No runtime profiling.** The 3.5 MB figure is shipped bytes, not measured parse/execute time.
  A Lighthouse run against the deployed worker would quantify the real cost; that needs the
  browser, which this environment does not have.
- **No visual/device QA.** Layout on small screens, safe-area behaviour on notched devices and
  animation smoothness on low-end hardware are unmeasured here — `qa-screenshots/` exists for that.
- **No backend review.** RLS, RPC grants and edge-function hygiene have their own gates
  (`db`, `grants`, `drift`) and are out of scope for a *frontend* audit.
