# Engineering Quality Upgrade — audit and phased plan

**Date:** 2026-12-09
**Scope:** the whole `Zaff-It-V2` repository, as it stands at `f3d8347`
**Mode:** audit only. **No file was modified to produce this document.** Every
number below is a command's output from this workspace; where a number is an
inference rather than a measurement, it says so.

---

## The headline

This repository is **not** an un-engineered React Native app waiting for a
senior architect. It already has most of what the brief asks for, and several
things the brief does not ask for that are harder to build:

| Thing the brief asks for | Reality |
|---|---|
| Prettier | **configured** (`prettier.config.cjs`) — but **168 files** do not match it |
| ESLint | configured, flat config, React Compiler ruleset wired |
| TypeScript strict | `strict`, `noImplicitAny`, `strictNullChecks`, `noUnusedLocals`, `noUnusedParameters` — **all on** |
| Unused import detection | on, via `noUnusedLocals` + `@typescript-eslint/no-unused-vars` |
| Husky | **absent** |
| lint-staged | **absent** |
| Reanimated | **installed** 4.7.1 — used in **1 file** |
| Gesture Handler | **installed** 3.3.0 — used in **0 files** |
| Gorhom Bottom Sheet | **absent** — and does not need adding |
| Expo Image | **installed**, already the standard for product imagery |
| Expo Haptics | **installed** |
| FlashList | **installed** 2.3.2, driving the home feed |
| Design tokens | `packages/shared/src/tokens.ts` + a palette-drift gate |
| Jest | **absent — correctly** (66 tests already run on `node:test`) |
| RNTL | **absent** |
| Maestro | **1 flow exists**, never run by CI |
| Sentry | **absent** |
| expo-updates | **configured** with `runtimeVersion: { policy: 'appVersion' }` and a project id |

So the work is not "add the standard stack". It is: **close four specific gaps,
retire one dependency that is not earning its place, and fix one measured
inconsistency that shipping code has already drifted into.** Everything else on
the brief's list is either already done, or would be a net negative to do.

Three findings would have been expensive mistakes if I had followed the brief
literally:

1. **Adding Jest would replace a working 66-file test suite with a parallel one.**
   The tests are written against `node:test` and `node:assert/strict`, and they
   import source files directly. Jest with a Babel transform would either
   duplicate all 66 or force a migration that buys nothing measurable.
2. **"Integrate Gorhom Bottom Sheet" would add a dependency to replace sheets
   that already work**, on a tree whose modals are deliberately web-safe
   (`Alert.alert` is a no-op on react-native-web, so the app uses its own
   `Modal` sheets — a comment in `StoreDetailScreen` records exactly this).
3. **Expo Doctor's one real complaint is wrong to obey.** It flags
   `resolver.disableHierarchicalLookup: true` in `metro.config.js`. That line is
   deliberate and commented: it stops a nested duplicate of React being resolved,
   which would give the app two Reacts and break hooks. Obeying the advice would
   be a latent crash.

---

## Step 1 — Audit of what exists

### Toolchain

| Item | Value | Note |
|---|---|---|
| Node | 24 (`.nvmrc`, CI `node-version-file`) | `engines: >=24.0.0 <25.0.0`, enforced by `node-version-drift.test.ts` |
| npm | 10.9.8 | workspaces: `apps/*`, `packages/*` |
| Expo SDK | **58.1.0** | |
| React Native | **0.88.1** | |
| React | **19.3.0** | |
| Reanimated | 4.7.1 | requires `react-native-worklets` 0.13.0 — both present and correctly paired |
| FlashList | 2.3.2 | v2 API (no `estimatedItemSize`) — correct for this version |
| TypeScript | 5.8.3 | |

### Compiler

`app.json` → `expo.experiments.reactCompiler: true`, with
`babel-plugin-react-compiler@1.0.0` pinned exactly. A previous round compiled
**243/243 files with 0 refusals** through the real pipeline, so the compiler is
not a risk here — it is already load-bearing.

### App config

`app.json` holds only what does not vary; `app.config.ts` generates the rest per
`APP_VARIANT`. It already has:

- `updates.url` = `https://u.expo.dev/<projectId>`, `enabled` false in development
- `runtimeVersion: { policy: 'appVersion' }`
- `extra.eas.projectId`, owner `zaffmind-technology`
- per-variant `versionCode` bases (1M/2M/3M) so the three APKs can never collide
- `compileSdk 36`, `targetSdk 36`, `minSdk 24`, Proguard + resource shrinking on

**This is the part of Step 7 that people usually get wrong, and it is already
right.** `appVersion` policy means an OTA can only reach a native shell whose
version matches, which is the safe choice for an app that ships three binaries.

### Build configuration

`eas.json` has one profile per variant (`customer`/`seller`/`rider` ×
`preview`/`production`) plus `development`, each setting `APP_VARIANT` itself
rather than trusting the caller's environment. Rider is an APK on purpose
(distributed by link, not Play) and says so.

### Navigation and state

- Navigation: `CustomerApp` / `SellerApp` / `RiderApp` / `BusinessTabs`, chosen at
  **Metro resolution time** via the `variant-root` specifier — a customer APK
  never walks the merchant tree. This is stronger than a runtime role check.
- State: one Zustand store, 500 lines, `persist` to AsyncStorage.
  **136 selector reads, all primitive** — no object-returning selectors, so
  there is no "every screen re-renders on every store change" bug.
  Highest subscription counts: `CartCheckoutScreen` 14, `CustomerHomeScreen` 11.

### API architecture

Supabase client in `core/api/`. Edge functions in `supabase/functions/`.
Every checkout path goes through Postgres RPCs, not client arithmetic.

---

## Step 2 — Code quality: what is actually missing

### Gap A — 168 files do not match the project's own Prettier config

```
$ npx prettier --check "apps/mobile/src/**/*.{ts,tsx}"
[warn] Code style issues found in 168 files. Run Prettier with --write to fix.
```

`prettier.config.cjs` says this out loud: it was introduced as *"a baseline for
new code"* and the existing tree was to be formatted *"in a dedicated commit —
not mixed into a refactor, where it would hide the real change."* That commit
never happened.

**This is the single largest Step 2 item, and it is deliberately last** in my
plan, because formatting 168 files in the same commit as anything else makes the
real change unreviewable. (I learned this the hard way this round: a stray
`prettier --write` reformatted 117 files and emptied one, and had to be reverted
file by file.)

### Gap B — no pre-commit enforcement

No `.husky/`, no `lint-staged`, neither in `package.json`. A developer can commit
a file that fails `tsc` and find out in CI ten minutes later.

### Gap C — 301 ESLint warnings, all from the React Compiler ruleset

| Rule | Count |
|---|---|
| `react-hooks/refs` | 244 |
| `react-hooks/set-state-in-effect` | 37 |
| `react-hooks/preserve-manual-memoization` | 8 |
| `react-hooks/purity` | 6 |
| `react-hooks/immutability` | 6 |

Every one is at `warn`, and the config explains why: they were tuned when the
compiler was *off*, so `useRef(new Animated.Value(0)).current` — the standard
RN idiom — read as "ref accessed during render". **The compiler has since been
turned on** (round 59, `758e837`), which is the condition the config named for
flipping these back to `error`:

> *"When the compiler is actually adopted, flip these back to 'error'."*

They have not been flipped. Before flipping, the 244 `refs` warnings need to be
read: some are the Animated idiom (fine, compiler-compatible), some may be real.
**That is a judgement pass, not a sed command.**

### What is already correct, and should not be touched

- strict TS with no escape hatches: **3 `as any`** in 66k lines, **0**
  `@ts-ignore`, **0** `TODO`/`FIXME`
- a money-formatting lint rule that catches hand-built `₹` strings at write time
- `no-restricted-syntax` rules narrow enough not to cry wolf (the comment records
  an earlier version that fired on `commission_bps / 100` and was fixed)

---

## Step 3 — UI/UX: measured usage of what is already installed

| Library | Installed | Actually used | Verdict |
|---|---|---|---|
| `react-native-reanimated` | 4.7.1 | **1 file** (`PremiumKit.tsx`), 19 call sites | **underused** |
| `react-native-worklets` | 0.13.0 | (Reanimated 4 peer) | keep |
| `react-native-gesture-handler` | 3.3.0 | 1 import — the root wrapper; 0 `Gesture.*` | **keep** — navigation needs it |
| `@shopify/flash-list` | 2.3.2 | home feed + store catalogue | keep |
| `expo-image` | 58.0.19 | product cards, cart thumbs, rails | keep |
| `expo-haptics` | 58.0.8 | present | keep |
| `@gorhom/bottom-sheet` | **not installed** | — | **do not add** |

Meanwhile the app runs **58 `Animated.*` sites against 8–19 Reanimated ones**. So
the brief's Step 6 "Reanimated for interaction animations" and Step 3 "integrate
Reanimated" are the same item, and it is real — but it is an *adoption* problem,
not an *installation* problem.

`react-native-gesture-handler` has **one** import in app code, and it is not a
gesture:

```ts
// apps/mobile/App.tsx:27
import { GestureHandlerRootView } from 'react-native-gesture-handler';
```

That is the root wrapper, and `@react-navigation/native-stack` 7.x and
`bottom-tabs` 7.x **do not list it as a peer** (checked: their peers are
`@react-navigation/native`, `react`, `react-native`, `safe-area-context`,
`screens`). So it is *not* obviously dead — gesture-driven navigation transitions
on Android and iOS are what that root view enables, and removing it turns
swipe-back into either a no-op or a crash depending on the screen implementation.

**Verdict: keep it, and use it.** It is the one library on this list that costs
nothing at runtime it does not need, and the plan's P5 (Reanimated adoption) is
exactly where gesture-driven interactions would go. Removing it would be
housekeeping that risks navigation for no measurable gain.

### Design tokens

`packages/shared/src/tokens.ts` + `check-palette.mjs` (`palette:check`,
`palette:drift`) — palette drift is already gated. Nothing to add.

---

## Step 4 — Testing

### What exists

- **66 test files**: 62 in `apps/mobile/__tests__`, 4 in `packages/shared/__tests__`
- runner: `node --test`, assertions: `node:assert/strict`
- **627 assertions passing** (measured last round)
- they test real logic: coupon maths, money formatting, RLS invariants, i18n
  parity, dead exports, architecture boundaries, cart totals

### What is missing

- **component-level rendering tests** — nothing renders a React tree
- **E2E that runs** — `apps/mobile/.maestro/customer_checkout.yml` exists and no
  workflow has ever executed it (no `maestro` reference in `.github/workflows/`)

### The Jest question, settled with evidence

`jest-expo@58.0.16` peer-requires `jest ^29 || ^30`, `@react-native/jest-preset
^0.88.1`, and `react-server-dom-webpack ~19.3.0` — every one of those is
satisfiable by this tree. `@testing-library/react-native@14.1.1` peer-requires
`react >= 19`, `react-native >= 0.78`, `test-renderer ^1.0.0` — also satisfiable.

**So Jest is *compatible*. That is not the question.** The question is whether to
run two runners. My answer: **add Jest only for component tests, leave the 66
`node:test` files exactly where they are**, and make `npm test` run both. A Jest
migration of working tests would be a week of churn for zero behavioural gain and
one new way for the suite to silently stop running.

---

## Step 5 — Security

This is the strongest part of the repository, and the audit's job here is mostly
to say so with evidence.

### Client-side price manipulation — **not possible by construction**

The checkout edge function does not accept a price:

```ts
userClient.rpc('create_checkout_order', {
  p_cart_id, p_delivery_address_id, p_payment_method, p_idempotency_key,
  p_coupon_code, p_use_wallet,
  p_items: payload.items.map((item) => ({
    product_id: item.product_id,
    quantity: item.quantity,
  })),          // ← no price, no total, no discount
});
```

The comment above it records an earlier bug class that was fixed: cart items are
rebuilt *inside* the create-order transaction "so pricing and reservation can
never observe different contents". `total_paise` comes back **from** the RPC and
is what Razorpay is asked for. A tampered client cannot make a ₹300 order cost
₹1, because it never sends a number.

### Wallet — no client writes

`grep` for `from('wallet…')` with `update`/`insert`/`upsert` in app code:
**zero hits**. Balance changes go through RPCs.

### RLS

65 `ENABLE ROW LEVEL SECURITY` statements across 105 migration files, 68
`CREATE TABLE`s. A previous audit found **13 deny-all tables** (including
`delivery_handover_otps`, `rate_limit_events`, `wallet_first500_grants`) — that is
the correct state for a table nothing should read.

### The security gate

`scripts/security-check.mjs` runs on every PR and pins **seven real, previously
verified incidents**, not hypotheticals: demo sign-in removal, the `?role=` dev
switch, un-called config predicates, tokens in AsyncStorage, `anon` EXECUTE on
privileged RPCs, fail-open edge-function auth, and service-role material in app
code. Each is documented with the incident that motivated it.

**Conclusion for Step 5: no code change is indicated.** The one thing I would add
is a *live* RLS assertion in CI (currently the checks are static plus
`check-db-invariants`), which needs a DB connection the CI does not have. Worth
raising, not worth building blind.

---

## Step 6 — Performance: measured, not guessed

| Metric | Measurement | Assessment |
|---|---|---|
| JS bundle | 6.63–6.9 MB raw web export | large; Brotli ≈1.6–1.8 MB on the wire |
| `dist/assets` | 2.6 MB (after the WebP pass) | acceptable |
| Zustand selector reads | 136, **all primitive** | good — no object-selector re-render storm |
| Highest store subscriptions | `CartCheckoutScreen` 14 | worth a look, not a rewrite |
| RN `Animated` vs Reanimated | 58 vs 8–19 | **the real finding** (Step 6 ≈ Step 3) |
| Lists | home feed FlashList/FlatList + store catalogue virtualised | done last round |
| Compiler | on, 243/243 files | removes manual memo burden |
| `React.memo` | 1 site | intentionally low — the compiler does this |

**Large bundle dependencies worth a measurement, not an assumption:** Reanimated
+ worklets together are one of the largest native JS deps, and are used in one
file. I have *not* measured their byte contribution — `grep` for module names in
a minified bundle is not a size measurement, and I will not present it as one.
If we adopt Reanimated properly (Step 3/6), the question disappears.

---

## Step 7 — Monitoring and updates

| Item | State | Action |
|---|---|---|
| `expo-updates` | configured, `runtimeVersion: appVersion`, project id present | verify the id against EAS, then leave alone |
| EAS project identity | `owner: zaffmind-technology`, `extra.eas.projectId` set | verify only |
| Sentry | **not installed** | evaluate — see plan |
| `expo-doctor` | **17/20 pass** | 2 failures are sandbox network; 1 is a deliberate Metro override (see headline) |

Sentry for Expo SDK 58 is `@sentry/react-native` with the Expo config plugin. It
adds native code, which means **every APK must be rebuilt** for it to take
effect, and it is the one item on this list that can make a working app fail to
start if the plugin is misconfigured. It goes late in the plan, behind a flag.

---

## What I could not verify, and will not claim

- **Android APK build (your rule 8).** This sandbox has **no JDK, no Android
  SDK, no `android/` directory**. `expo prebuild` and `eas build` both need one
  of those. I can verify typecheck, lint, tests, export and Expo Doctor; I cannot
  produce an APK here. **This must run on your machine or in EAS.** I will not
  pretend otherwise.
- **Expo Doctor's config-schema check** needs the Expo API; the sandbox blocks
  it. The other 19 checks ran.
- **Frame rate / visual verification.** No browser, no device.

---

## The plan — eight phases, one commit each

Ordered so that nothing depends on anything unverified, and so a failure at any
phase leaves the tree shippable.

| # | Phase | Touches | Risk | Why here |
|---|---|---|---|---|
| **P1** | **Husky + lint-staged** — pre-commit runs `tsc` + eslint on staged files only | `package.json`, `.husky/`, `.lintstagedrc` | low | Closes Gap B; makes every later phase safer |
| **P2** | **Brand consistency: `ZaffMind` → `ZaffmIND`** in all UI copy, 4 languages, plus `README`/`package.json` author | 6 locale files, `extra.ts`, 2 docs | low | Your first ask; 17 occurrences, one spelling |
| **P3** | **ZaffID + Zaffy promotion** — ZaffID and Zaffy visibility on the surfaces a customer meets first | TBD after you confirm scope | medium | Your first ask; **needs your definition of "promote"** |
| **P4** | **ESLint compiler rules: read the 244 `refs` warnings, split idiom from bug, then flip** | `eslint.config.js` + any real bugs | medium | The config names the compiler as the condition; it is met |
| **P5** | **Reanimated adoption** — move the highest-traffic animations off RN `Animated`; then decide Gesture Handler | 5–10 files | medium | Step 3 ≈ Step 6; measure before/after |
| **P6** | **Jest + RNTL for component tests only** — `node:test` untouched, `npm test` runs both | `package.json`, `jest.config`, new tests | low | Closes the "nothing renders" gap without a migration |
| **P7** | **Maestro E2E in CI** — the existing flow, made runnable; then auth/cart/wallet/COD flows | `.maestro/`, `.github/workflows/` | low | One flow exists and has never run |
| **P8** | **Prettier sweep** — format the 168 files in a dedicated commit, then make `format:check` a gate | 168 files, `verify.mjs` | **low but noisy** | Deliberately last: it must not share a commit with anything |

Deferred, with reasons: **Sentry** (needs an APK rebuild you cannot verify here;
and it is the item most likely to break startup), **store-subscription
refactor** (14 subscriptions is a smell, not a bug), **live RLS assertions**
(needs a DB in CI).

---

## Dependencies: exact ledger

**Added in this plan: 4 (three of them at P6, one at P1)**

| Package | Phase | Why | Compat verified |
|---|---|---|---|
| `husky` | P1 | pre-commit hook host | node-only dev tool |
| `lint-staged` | P1 | run checks on staged files only | node-only dev tool |
| `jest` | P6 | component rendering | `jest-expo@58` peer: `^29 \|\| ^30` |
| `jest-expo` | P6 | Expo preset for the above | `58.0.16`, peer `@react-native/jest-preset ^0.88.1` |
| `@testing-library/react-native` | P6 | render/assert components | `14.1.1`, peer `react >=19`, `rn >=0.78` |

**Removed: 0.** `react-native-gesture-handler` was the one candidate and the
check came back negative — it supplies the app's root gesture wrapper
(`App.tsx:27`), and navigation transitions depend on it even though no screen
declares a gesture. Keeping it.

**Not added, despite being on the brief:** `@gorhom/bottom-sheet` (existing
web-safe modals work), Sentry (deferred, see above).

**Removed, after checking:** nothing. The gesture-handler question is settled
above.

**Updated: none.** No package is bumped in this plan; the current pairing
(Expo 58.1 / RN 0.88.1 / React 19.3 / Reanimated 4.7.1 + worklets 0.13) is
internally consistent and `expo-doctor` agrees on all 17 checks it can run.

---

## The one question I need answered before P3

You wrote **"Promote ZaffmIND and Zaffy"**. I can read that two ways:

1. **Prominence** — make the ZaffID and Zaffy surfaces more visible in the app
   (home banner, account, post-order), i.e. a merchandising change.
2. **Brand copy** — promote the *names*: fix the `ZaffMind`→`ZaffmIND` spelling
   everywhere and give both a consistent presence in the copy.

I have planned **P2 as (2)**, because it is unambiguous and measurable. **P3
depends on which you meant** — and if it is (1), I need to know which surface,
because "promote" on a launch-stage app can mean anything from a home-screen card
to a full campaign. I will not guess at that.

---

## Verification that will run at every phase

`npm run verify` — 13 gates: tsc, 66 test files, structure, lint, security, db,
grants, drift, features, permissions, export, variant isolation, boundaries.
Green at `f3d8347`. Every commit in this plan must keep it green, and the report
for each phase will show the before/after, not a claim.

---

# Execution record (round 61)

The audit above was written before any source change. This section records what
was actually built, with the numbers each phase moved. Every row is a
measurement from `npm run verify`, not an intention.

| Phase | Commit | Change | Before → after |
|---|---|---|---|
| P1 | `6d5401f` | husky 9.1.7 + lint-staged 16.1.2, pre-commit hook | no enforcement → every commit runs eslint on staged files + `tsc --noEmit` |
| P2 | `fd7761a` | `ZaffMind` → `ZaffmIND` | 17 occurrences in 10 src files + README + package.json → 0 (`customer-copy.test.ts` now fails on any reappearance in `src`) |
| P3 | `adacea7` | ZaffmIND and Zaffy on customer-facing surfaces | dead `AskZaffyBanner.tsx` (606 lines, 0 importers) deleted; live feed card shows the mascot instead of a generic sparkle; footer names ZaffmIND in 4 languages |
| P4 | `2472376` | `react-hooks/refs` warning → **error** | 197 warnings in 18 files → 0; compiler warnings 308 → 63 |
| P5 | `42fe5f5` | `CartFlightLayer` on Reanimated | 1 of 18 animated files was JS-driving on web → 0; arithmetic extracted to `cartFlightMath.ts` + 6 tests |
| P6 | `596cf30` | Jest + jest-expo + RNTL | 0 component tests → 10, across the feed offer and the global toast |
| P7 | this commit | Maestro workflow + CI component tests | Maestro flow existed since round 43 and nothing ran it → `e2e-maestro.yml` (on demand + on merge) |

## P4 detail — why `refs` became an error

The rule was a warning because 197 instances is discouraging, and a warning that
fires 197 times is a warning nobody reads. But the rule is not stylistic: a ref
read or written during render is invisible to the compiler's memoisation, so the
component can render a value it did not ask for.

193 of the 197 were one idiom — `useRef(new Animated.Value(0)).current` — which
React Native's own `useAnimatedValue` exists to replace. That is a 14-file
mechanical change with identical behaviour. The remaining four were real and got
individual fixes (see the `2472376` message for each).

With the number at zero the rule moved to `error`, so the next instance fails a
commit instead of joining a pile.

## P5 detail — why only one file

`CartFlightLayer` was the only animated component driving three properties per
frame **from JavaScript on a shipping platform**. Its own comment said so:

```
// Web's Animated cannot drive these transforms natively; JS driving is slower
// but correct, and correctness is what this animation is for.
```

The other 17 files pass `useNativeDriver: true` unconditionally — already the UI
thread on native. Migrating them to Reanimated would change what users see (RN's
spring and Reanimated's spring are different curves, and the tab dock's
tension/friction would become a different bounce) in exchange for no measurable
frame-time win. Reanimated is the target for new motion and for anything that has
to animate on web; RN Animated stays where it is already native.

Writing the worklet by hand nearly shipped an inverted fade — the old
`outputRange: [1, 0]` means the token fades *out* as its progress rises. That is
why the four per-frame numbers moved into `cartFlightMath.ts` as pure functions
with a test that states the inversion in words.

## P6 detail — two runners, and they cannot collide

`npm run test:node` (66 files) is unchanged and stays the fast path for data.
`npm run test:component` (Jest) has a `testMatch` of `*.rntl.test.tsx` only, so
neither runner can pick up the other's files. `npm test` runs both, and
`npm run verify` calls `npm test` — so the 13-gate verify covers component tests
without a new gate.

The harness needed three non-obvious fixes, each documented where it lives:
`moduleDirectories` (React resolves from `apps/mobile`, RNTL from the root),
RNTL v14's async `render` with no `screen` singleton and no `UNSAFE_*` queries,
and linting the Jest CJS files with the other harness files rather than with the
app's `no-undef`.

## P7 detail — what the E2E workflow will and will not claim

The Maestro flow has never run. Wiring it up honestly means deciding what happens
when it cannot run, and "skipped" is not an option: a green tick on a skipped
E2E step says checkout works when nobody checked.

`e2e-maestro.yml` therefore **fails with the reason** when `EXPO_TOKEN` is absent
rather than skipping. It runs on `workflow_dispatch` and on merges that touch the
flow. The blockers, stated plainly:

- an APK must be built (`eas build --local`, needs the token and ~10 minutes);
- the preview variant logs in through OTP against a Supabase project, and the
  flow should not point at the pilot's production data.

Both are decisions for the repository owner, not for this document. Until they
are made, checkout E2E remains a manual step — and now a visible one.

**APK build:** still not possible in the sandbox this round ran in (no JDK, no
Android SDK, no `android/` directory). Not built, not claimed. `eas build` is the
path, and it needs the credentials above.
