# Frontend structure: what is built, what is not, and why

**Date:** 2026-12-04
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

| Stage | Commit | What |
| --- | --- | --- |
| 1 | `fa0fe3d` | Architecture guard + killed all 26 dependency cycles |
| 2 | `6c130fe` | Foundation moves: utils/hooks/services/nav/ui → `core/` + `shared/` |
| 3.1 | `d5f7418` | `features/home` created; shelf rule extracted as pure logic |
| 3.2a–d | `aca032a`…`894fa83` | Home rows, cards, data, catalogue loader moved out of the screen |
| 3.2e | `eecdb2b` | Parchi flow → `hooks/useParchi.ts` + pure `parchiTokens.ts` (+8 tests) |
| 3.2f | `671d387` | 662-line `renderListHeader` → `components/HomeHeader.tsx` |
| — | `5773662` | Copy: honest coming-soon notes, real replace-basket labels (+3 tests) |
| — | `679db30` | 26 flat customer screens → 8 domain folders |

`CustomerHomeScreen`: **3,722 → 1,332 lines**, with the rest owned by
`features/home`.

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

`node --test` over pure logic and source-string assertions: **134 tests**.
Jest + React Native Testing Library are **not installed**, so there are **no
render tests**. That is the structural weak point of this codebase: a refactor
that breaks a screen's render tree cannot be caught by the suite.

The compensating control used during the home-screen stages was a live browser
harness (headless Chromium at 385×850, measuring offsets and tab contents).
It is the reason the layout was provably unchanged at `off 3630 / sh 4215` after
every step. It is not in the repo yet; putting render tests in its place is the
top testing priority.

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
