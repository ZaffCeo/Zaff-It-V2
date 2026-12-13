# Frontend structure: what is built, what is not, and why

**Date:** 2026-11-26
**Branch:** `arena/565f9ef2-zaff-it-v2`

The target architecture is the founder's proposal: feature-based modular
architecture, DDD-flavoured domains, a shared design system, no micro-frontends.
This file is the honest scoreboard against it — what exists, what is deliberately
different, and what is still open. It is written for whoever picks this up next,
including an AI agent, so that "the structure" means something checkable rather
than a folder tree that looks right.

## Current layout

```
apps/mobile/src/
├── core/           api · auth · navigation · platform · security
├── features/       home · catalogue
├── screens/
│   ├── customer/   discovery · cart · orders · account · auth ·
│   │               services · support · merchant   (+ Home, Razorpay)
│   ├── merchant/   rider/   admin/
├── shared/         hooks · ui · utils
├── integrations/   ai · notifications · razorpay
├── components/     cross-feature UI (SearchBar, StateViews, Chrome, …)
├── i18n/           en · hi · hi-Latn · mr  (178 keys × 4, type-enforced parity)
└── store/          useAppStore (Zustand)
```

`features/` holds a domain's own components, hooks, pure logic and tests;
`screens/` holds the routed screens grouped by the domain they belong to.

## Migration log

| Stage  | Commit              | What                                                                   |
| ------ | ------------------- | ---------------------------------------------------------------------- |
| 1      | `fa0fe3d`           | Architecture guard + killed all 26 dependency cycles                   |
| 2      | `6c130fe`           | Foundation moves: utils/hooks/services/nav/ui → `core/` + `shared/`    |
| 3.1    | `d5f7418`           | `features/home` created; shelf rule extracted as pure logic            |
| 3.2a–d | `aca032a`…`894fa83` | Home rows, cards, data, catalogue loader moved out of the screen       |
| 3.2e   | `eecdb2b`           | Parchi flow → `hooks/useParchi.ts` + pure `parchiTokens.ts` (+8 tests) |
| 3.2f   | `671d387`           | 662-line `renderListHeader` → `components/HomeHeader.tsx`              |
| —      | `5773662`           | Copy: honest coming-soon notes, real replace-basket labels (+3 tests)  |
| —      | `679db30`           | 26 flat customer screens → 8 domain folders                            |
| 4.1    | `fccb2d8`           | Quoted design tokens unquoted + a test that scans for them             |
| 4.2    | `21ec06e`           | Wallet StyleSheet → `account/walletStyles.ts` (1,513 → 1,143)          |
| 4.3    | `ab09697`           | Cart StyleSheet → `cart/styles.ts` (1,572 → 1,197)                     |
| 4.4    | `8b9c90c`           | Cart promo maths → pure `cart/cartPromo.ts` (+8 tests)                 |
| —      | `aecf60c`           | Return reasons restored + SQL↔TS parity test (+4)                      |
| —      | `823a755`           | CI smoke actually runs (was a silent no-op)                            |
| —      | `bc9057c`           | Support modal no longer clears the form on open                        |
| 4.5    | `5fe6c53`           | Sign-in StyleSheet + palette → `auth/` (1,435 → 1,038)                 |
| 4.6    | `cff2c0c`           | Dead Ask-Zaffy modal deleted from home (1,332 → 1,181)                 |
| 4.7    | `648043b`           | Cancel/refund → `useOrderLifecycle` + contract test (1,529 → 1,462)    |
| 4.8    | `aebc39f`           | Passkeys → `usePasskeys` + `passkeyErrors` (+6 tests) (1,497 → 1,383)  |

### Where the big six stand

| Screen                            | Before | After     | What moved out                                                         |
| --------------------------------- | ------ | --------- | ---------------------------------------------------------------------- |
| `CustomerHomeScreen`              | 3,722  | **1,181** | `features/home` (rows, cards, header, parchi)                          |
| `auth/LoginOtpScreen`             | 1,435  | **1,038** | `loginStyles.ts`, `authPalette.ts`                                     |
| `account/AccountComplianceScreen` | 1,970  | **1,383** | `styles.ts`, `usePasskeys`, `passkeyErrors`                            |
| `cart/CartCheckoutScreen`         | 1,572  | **1,197** | `cart/styles.ts`, `cartPromo.ts`                                       |
| `account/WalletScreen`            | 1,513  | **1,143** | `account/walletStyles.ts`                                              |
| `orders/OrdersAndSupportScreen`   | 1,878  | **1,462** | `styles.ts`, `useOrderReturn`, `useSupportTicket`, `useOrderLifecycle` |

The recipe is the same each time and is worth keeping: pure logic and style
sheets move verbatim into a sibling module, the screen keeps its state and JSX,
`tsc` proves nothing was dropped, and — where a screen can be reached in the web
export — a Playwright pass confirms it still renders with no console errors.

## Deliberate deviations from the proposal

These are decisions, not omissions. Each one is a place where following the
proposal literally would cost more than it returns.

### Expo Router: not adopted

The proposal specifies Expo Router (`app/` directory). The app uses React
Navigation with `RootNavigator`. Switching means rewriting every route, every
`navigation.navigate` call site, the typed param lists, and the deep-link
mapping — for zero user-visible change. The proposal's own rule ("do not remove
existing working functionality") argues against it. React Navigation is
production-grade and already has 4 role-scoped navigators (customer, merchant,
rider, admin) that would each need a parallel `app/` tree.

**If this is ever revisited**, it needs its own approved stage with a route map,
not a refactor commit.

### `packages/design-system`: tokens extracted, package not split

`packages/shared` already exports the design tokens (`tokens.ts`, `palette.ts`,
`theme.ts`, `color.ts`) and the app imports them as `@zaff-it/shared/tokens`.
Splitting a separate package now would move imports without changing a single
token. The rule that matters — "one place to change a radius" — is already true.

Components are split by ownership instead: `shared/ui/` for generic primitives
(PremiumKit, CoreKit), `components/` for cross-feature app UI, and each feature's
own `components/` for its cards. `ProductCard` lives in `features/home`, not in
`shared` — that rule is being followed.

### TanStack Query / Zod / React Hook Form: not installed

All three are in the proposal. None are installed. This is a real gap, not a
deviation:

- **No query cache** — every screen re-fetches on mount with its own
  `useEffect` + `useState` triple, so loading/error/refetch logic is duplicated
  across ~26 screens. This is the largest remaining duplication in the codebase.
- **No response validation** — Supabase payloads are cast, not parsed. A schema
  change surfaces as `undefined` in the UI, not as a caught error.
- **No form library** — checkout and address forms are hand-rolled.

Adding these is a product-risk decision (new dependency, new failure modes) and
should be its own approved stage, screen by screen — not a repo-wide sweep.

## Testing reality

`node --test` over pure logic and source-string assertions: **158 tests**.
There are still **no render tests**, and that remains the structural weak point:
a refactor that breaks a screen's render tree cannot be caught by the suite.

**Jest was attempted and abandoned.** `jest-expo@58` works, but the hoisted
`react-native@0.86.3` install in this workspace is incomplete — `node_modules/
react-native/src/` contains only `private/` and `types/`, so
`@react-native/jest-preset` cannot resolve `react-native/asset-registry` or
`react-native/setup-env`. That is an install/dedup problem, not a code problem,
and fixing it is its own task.

Two of those tests are contracts rather than units, and they exist because the
drift they catch had already shipped:

- `return-reasons-parity.test.ts` reads the `NOT IN (...)` guard out of
  `052_refund_dup_guard.sql` and the `RETURN_REASONS` array out of the hook.
  The orders extraction (3fdb254) had silently dropped two reasons.
- `order-lifecycle-contract.test.ts` reads the zod union out of
  `supabase/functions/order-lifecycle` and compares it with what the app sends.
  It records a **known gap**: the app sends `request_refund`, the function has no
  such arm, so the refund button on a delivered order fails. Fixing it is a
  backend contract change and is not done.

**What replaced it: `scripts/smoke-web.mjs`.** The browser harness that verified
every home-screen stage now lives in the repo, wired to `npm run smoke:web` and
in CI as a non-blocking job. It renders the static export at 385×850 and asserts:

- the feed's offset inside the scroller (3630 baseline, tolerance ±50),
- total scroll height,
- **that all four bottom tabs actually switch**, not just that they exist.

That last assertion is the one the unit suite structurally cannot make. It was
proven to work: removing all four `box-none` layers from the dock made three of
four tabs dead, and the harness reported exactly that and nothing else —
`only 1/4 tabs switched`.

## Guardrails that exist

- **dependency-cruiser** — 9 rules, 0 errors, 0 cycles, enforced in CI.
- **CI** — `tsc --noEmit`, 134 unit tests, DB invariant check (RLS enabled,
  `SECURITY DEFINER` search_path), security regression gate, architecture guard,
  ESLint, `deno check` on edge functions.
- **Copy tests** — banned engineering vocabulary, honest coming-soon copy, locale
  parity across 4 dictionaries.
- **`tab-bar-pointer-events.test.ts`** — pins the dock's four `box-none` layers.
  See below for why this exists.

## A note on `box-none` in the dock

`react-native-web` compiles `pointerEvents="box-none"` to
`pointer-events: none !important` on the element **plus** a rule that sets
`pointer-events: auto` on its direct children. The second half is the mechanism
that makes tab slots pressable through a transparent bar.

Reading the rendered DOM shows `pointer-events: none` and looks like a bug. It
is not. Removing it from the wrap, stage, row or disc anchor makes every tab in
the dock unpressable, silently, while the dock still looks completely normal.
This was done once on this branch and reverted the same day. The test exists so
it is not done twice.
