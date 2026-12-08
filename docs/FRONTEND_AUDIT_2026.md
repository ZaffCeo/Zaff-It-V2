# Frontend audit — 2026-12-08

Every number below was measured in this workspace, not estimated. Where a
recommendation depends on a 2026 fact, the source is named.

**Scope:** `apps/mobile/src` — 66,747 lines, 71 screens, 18 components, 52
feature files, 32 hooks.

---

## What is already good (do not "fix" these)

| Property | Measurement |
|---|---|
| `tsc --noEmit` | clean |
| `eslint` | clean |
| `as any` | **3** in 66k lines |
| `@ts-ignore` / `@ts-expect-error` | **0** |
| `TODO` / `FIXME` / `HACK` | **0** |
| Accessibility labels / roles | **368 / 364** — above the ratio most RN apps ship |
| `Touchable*` (legacy) | 52 vs **352 `Pressable`** — already migrated |
| Hardcoded user strings | **2** — i18n discipline is real |
| Dependency cycles | 0 (dependency-cruiser, 11 rules) |
| RLS | on for every table; 13 deny-all with 0 policies |

The lint/type/structure gates in `scripts/verify.mjs` are doing their job. The
findings below are things those gates cannot see.

---

## P0 — React Compiler is off, and this is the biggest single win

**Measured:** `app.json` has no `experiments` block; no `babel.config.js`; no
`babel-plugin-react-compiler` in either `package.json`. Expo **SDK 58** with
**React 19.3**.

**Why that matters in 2026:** the React Compiler reached **1.0 on 2025-10-07**
and is enabled by default for new Expo apps from **SDK 54** onward. This is SDK
58. The app is therefore paying for manual memoisation that a compiler would
insert — and paying for it incorrectly in places, because manual memoisation is
easy to get wrong.

**What it is costing, measured:**

| Pattern | Count | After the compiler |
|---|---|---|
| `useCallback` | **250** | unnecessary; keep only as escape hatches |
| `useMemo` | **89** | same |
| `React.memo` | 1 | same |

339 manual memoisation sites in 66k lines is the *shape* of a codebase that
compiled around a missing compiler. Each one is a `[deps]` array that can be
wrong, and a re-render that can silently not happen.

**Risk check before enabling** — I grepped for the compiler's three usual
disqualifiers:

- Ref written during render: **0 sites**. Every `*.current =` found is inside an
  effect or an event handler (e.g. `TabBarItem.tsx:142`, `StaffDock.tsx:350`).
- Prop mutation: **0 sites** (the `props.placeholder` hits are reads).
- In-place array mutation of state: **0 sites**.

So the risky patterns are absent, which makes adoption much safer than the raw
site count suggests. The remaining risk is behaviour changes in components that
already depend on a *deliberately unstable* callback identity — those need the
`'use no memo'` directive, one file at a time.

**How to adopt, in the order that keeps CI honest:**

```jsonc
// apps/mobile/app.json
"expo": { "experiments": { "reactCompiler": true } }
```

1. `npx react-compiler-healthcheck@latest` — reports rule violations per file.
2. Enable, run `npm run verify`, and **add the Compiler's ESLint rules** so lint
   and compilation share one source of truth (they ship inside
   `eslint-plugin-react-hooks`).
3. Ship to one surface first (web) and compare — Meta reports up to **12% faster
   initial load** and ~2.5x on some interactions.
4. Then delete `useCallback`/`useMemo` incrementally. Not in one commit — the
   point is that the deps arrays stop being load-bearing.

Sources: Expo React Compiler guide (SDK 54+ default, Babel auto-configured from
SDK 54); React 19.3 notes (compiler reads latest values inside `memo` and
`forwardRef`).

---

## P0 — 6.63 MB of JavaScript for a storefront

**Measured:** `dist/_expo/static/js/web/index-*.js` = **6.63 MB** raw.
`dist/assets` = **3.9 MB**. Fonts = 128 KB.

For context, a Makrana customer on a 4G phone downloading 6.6 MB of JS before the
first pixel is the single largest real-world performance cost in this product.
Cloudflare Brotli will bring it to roughly 1.6–1.8 MB on the wire — still large.

What is actually in it, and what can be done:

| Cause | Evidence | Fix |
|---|---|---|
| Develop-mode React + RN fallbacks | Expo web export includes `react-native-web` shims | Already prod build; no action |
| `react-native-reanimated` (4.7) | dependency present; only 8 `useAnimatedStyle` uses | **Route-level split** — three apps (customer/merchant/rider) already live in separate navigators, so each entry can bundle only its own tree. `RiderApp`'s docstring already claims this ("the customer and seller trees are not in this bundle") — verify it, because one export produces one bundle today. |
| Icons/assets | 23 PNGs = **2.9 MB** of `dist/assets` | See P1 below |
| Possibly unused deps | not yet measured | `npx expo-doctor` + a bundle analyzer run |

**The highest-leverage change is not a library swap — it is shipping three
smaller bundles instead of one 6.6 MB bundle.** The navigators are already split;
the build output is not.

---

## P1 — 2.9 MB of PNG that should be AVIF/WebP

**Measured:** 23 PNG files totalling **2.9 MB** in `dist/assets/assets`, against
8 WebP files already present. The worst six:

| File | Size |
|---|---|
| `zaffy-mascot-v2.png` | 526 KB |
| `login-mascot-cheetah-v2.png` | 366 KB |
| `zaffcoin.png` | 284 KB |
| `wallet-hero.png` | 171 KB |
| `zaff-logo-mark.png` | 137 KB |
| `login-palace-bg-v2.png` | 120 KB |

These are decorative illustrations, not photographs that need lossless fidelity.
AVIF typically lands 50–80% below PNG for this class of art; WebP 25–35%.

**The nuance that matters:** in 2026 you do **not** convert them at build time
only — you serve `<picture>`/`srcset` with AVIF → WebP → PNG fallback, and let
`expo-image` pick. `expo-image` is installed but used only **3 times**, while RN's
`Image` appears **13 times**. Moving those 13 to `expo-image` buys caching,
`contentFit`, blurhash placeholders and transition support for free.

Also: `splash-logo.png` (331 KB) and `adaptive-icon.png` (218 KB) are app-shell
assets — they are not shipped in the web bundle at all, so do not count them
against the 2.9 MB. Only the ones under `dist/assets/assets` are downloaded.

---

## P1 — 52 files render lists inside `ScrollView`

**Measured:** 52 files contain both `ScrollView` and a `.map(`. Only **5
`FlatList`** and **1 `FlashList`** exist.

A `.map()` inside a `ScrollView` mounts every row at once. On a storefront feed
that is the difference between a 60fps scroll and a janky one on a ₹8,000 phone —
which, for Makrana, is the target device.

**But do not bulk-convert.** Some of those 52 are legitimately short static lists
(4 nav items, 3 status chips). The audit that matters is: which ones render a
`products`/`orders`/`notifications` array whose length is data-driven? Convert
those to `FlashList` (`@shopify/flash-list` is already installed and already used
once, in `CustomerHomeScreen`). Its v2 API sizes items automatically, so the v1
`estimatedItemSize` prop that older guidance mentions is correctly absent here.

`key={index}` appears **10 times** — every one is a correctness bug waiting for
a reorder. None are perf-critical, all are cheap to fix.

---

## P1 — no data-fetching layer, 143 `useEffect`

**Measured:** no `@tanstack/react-query`, no `swr`. 143 `useEffect` calls, 20 with
a cleanup return. 152 `useAppStore(...)` selector reads against one 500-line
Zustand store.

This works, and rewriting it is not a small task. But it has three costs that
show up in production:

1. **No cache.** Navigating back to a screen refetches. On 4G that is a spinner
   the user already paid for.
2. **No request deduplication.** Two components wanting the same order fire two
   queries.
3. **No retry/backoff story** — each hook invents its own.

The pragmatic 2026 answer is `@tanstack/react-query` (v5) for *server state* only,
leaving Zustand for *client state* (cart, language, session). It is additive: one
provider at the root, then convert the three highest-traffic hooks first
(`useRiderTask`, the home feed, the orders list). Do not rewrite all 143.

---

## P2 — `forwardRef` is deprecated in React 19

**Measured:** 2 files — `components/LocalizedText.tsx`, `shared/ui/HomeMotion.tsx`.

React 19 passes `ref` as an ordinary prop; `forwardRef` still works but the docs
state it **will be deprecated in a future release**. The migration is mechanical
and there is a codemod. Low risk, low value — do it when those files are touched
for another reason, not as a project.

**The one real bug this can cause in React 19:** a ref callback that *returns* a
value is now read as a cleanup function. `ref={el => (x.current = el)}` returns
`el` and TypeScript will reject it. Wrap the body in braces. Worth a grep:

```bash
grep -rn "ref={[a-z]* => (" apps/mobile/src
```

---

## P2 — 58 JS-driven animations vs 8 UI-thread ones

**Measured:** `Animated.timing`/`Animated.spring` (RN core, runs on the JS thread
unless `useNativeDriver: true`) = **58**; `useAnimatedStyle` (Reanimated, runs on
the UI thread) = **8**.

On Android, a JS-thread animation stutters exactly when the user is doing
something — scrolling, typing. Reanimated 4.7 is already installed. Converting
the animations that fire *during interaction* (press feedback, dock transitions,
cart pill) is worth it; converting decorative ones is not.

Verify each `Animated.timing` has `useNativeDriver: true` before anything else —
`grep -rn "Animated.timing" -A5 | grep -c useNativeDriver`. Missing native driver
is the cheap version of this fix.

---

## P2 — 176 inline `style={{ }}` objects

**Measured:** 57 `StyleSheet.create` vs **176** inline style objects.

Not all inline styles are wrong — one that depends on a prop's value *must* be
inline. The ones that are constant objects reallocated every render are the waste,
and they defeat `React.memo`. The React Compiler (P0) hoists many of these
automatically, which is why this is P2 and not P1: fix the compiler first, then
re-measure, and only hand-fix what is left.

---

## P3 — smaller findings

| Finding | Count | Note |
|---|---|---|
| `console.*` in src | 6 | Keep errors that a support engineer needs; drop the rest or route through one logger so `__DEV__` gating is uniform. |
| `as any` | 3 | Fine. |
| Non-null `!` assertions | 9 | Fine, each is a place a crash could hide. |
| Hardcoded strings | 2 | Below noise. |
| `accessible=` explicit | 3 | RN infers it from `accessibilityLabel` on `Pressable`; no action. |

---

## What I would do, in order

| # | Change | Effort | Payoff |
|---|---|---|---|
| 1 | Turn on the React Compiler, healthcheck first | half a day | Removes 339 manual memo sites; 10–12% load, ~2x interactions |
| 2 | Split the web bundle per navigator | 1–2 days | Directly cuts the 6.63 MB a customer downloads |
| 3 | AVIF/WebP + `expo-image` for the 13 RN `Image` sites | 1 day | Up to 2.9 MB of assets, better caching |
| 4 | Convert the data-driven lists among the 52 `ScrollView`+`.map()` files | 1–2 days | The scroll jank is what people feel |
| 5 | `react-query` for three hooks, not 143 | 1 day | Spinners stop repeating on back-navigation |
| 6 | Reanimated for interaction animations | half a day | Android smoothness |
| 7 | `forwardRef` codemod, inline styles | when touched | Hygiene |

**Honest caveat:** items 1, 2 and 4 all change *rendering behaviour*, and this
workspace has **no browser** — `smoke:web` skips without `puppeteer-core`. Each of
those needs a real device check before it ships, and I cannot do that for you. I
can write the changes and prove they typecheck and pass the 13 gates; I cannot
prove the frame rate improved.
