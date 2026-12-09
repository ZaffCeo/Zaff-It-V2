# Zaff-It — Phase A Performance, UX & Architecture Audit

**Date:** 2026-11-27 · **Branch:** `arena/565f9ef2-zaff-it-v2` @ `2471abb` · **Scope:** read-only, 0 files modified

Every number below was measured in this repo, not estimated. Where a claim needs a device to confirm,
it is filed under **Likely** with the exact instrument named — I will not call something confirmed
without evidence.

> ### Corrections (2026-11-27, after implementation began)
>
> Two findings in the first draft were **wrong** and are retracted rather than quietly edited, because
> a wrong audit is worse than a short one:
>
> - **B2 (search cannot paginate) — RETRACTED.** `UniversalSearchScreen` *does* page: `loadMore()` at
>   line 291 passes `p_offset: rows.length`, guards against a stale query/scope/sort, and dedupes on
>   `(product, store)` at the boundary. Only the *first* call passes `p_offset: 0`, which is correct.
>   I grepped for the literal and read the default as the only path. **Search paging works.**
> - **§5 "recent searches never persist" — RETRACTED.** They persist. The state is called `recents`
>   (not `recentSearch`), is written to AsyncStorage under `RECENTS_KEY` on every search, and is
>   capped at 8. My grep looked for the noun I expected instead of the noun the code uses.
>
> **The lesson, recorded so the next audit does not repeat it:** a grep answers "does this string
> appear", not "does this feature work". Both retractions were features that exist and are well built.
> The real finding below (W1) was invisible to grep entirely and only appeared when reading the
> initial state of a 1,019-line screen line by line.

---

## 0 · Stack as it actually is

| | |
|---|---|
| Expo SDK | ~58.1.0 |
| React Native | 0.88.1 (New Architecture era) |
| React | 19.3.0 — **React Compiler ON** (`app.json` → `reactCompiler: true`) |
| Navigation | react-navigation 7 (native-stack + bottom-tabs) |
| State | zustand 5 with `persist` (AsyncStorage) |
| Backend | Supabase (`@supabase/supabase-js` 2.49) + 18 Edge Functions + 106 SQL migrations |
| Lists | `@shopify/flash-list` 2.3.2 (native) / FlatList (web) |
| Images | `expo-image` with disk cache |
| Source | 257 TS/TSX files · 72,113 lines |
| Bundle | **6.9 MB** JS (7,186,741 B) + 381 KB fonts |
| Tests | 68 files · 655 assertions · verify **13/13 green** |

**This is a mature codebase.** Several things a generic audit would list as missing already exist and
work: virtualized feed (`FlashList`), server-side pricing authority, checkout idempotency, search
debounce, skeletons, empty/error states, offline banner, cart paging with boundary dedupe, RLS
policies, 61 indexes. The findings below are what is actually left.

---

## 1 · Confirmed bottlenecks

### W1 — The wallet shows a signed-in customer **fabricated money** · **CRITICAL, honesty**

`WalletScreen.tsx:71,85,98` initialise live state with demo values:

```ts
const [balance,  setBalance]  = useState(isGuest ? 0 : 425);        // ← 425 coins, invented
const [lifetime, setLifetime] = useState(isGuest ? 0 : 425);
const [ledger,   setLedger]   = useState(isGuest ? [] : SEED_LEDGER); // ← fake orders
```

`SEED_LEDGER` (`walletRewards.ts:102`) is five invented rows including
*"Order #ZAF-84291 delivered"*, *"Referral — Suresh joined"* and *"₹10 OFF redeemed"*.

The live path is **excellent** — `get_z_coin_summary()` RPC (SECURITY DEFINER, `auth.uid()`-scoped), a
14-row ledger read, staleness guards via `walletRunIdRef`, and explicit "a failed load must not parade
seed rows as a real statement" comments. But between mount and that response, a real signed-in customer
sees **425 coins and someone else's order history presented as their passbook**. On a money screen that
is the worst class of bug: not a crash, a lie.

The comments show the author already knew — `ledgerState: 'seed' | 'loaded' | 'error'` exists precisely
to tell the two apart, and it is initialised to `'seed'` for a signed-in user.

*Not visible to grep.* This is the finding that proves the audit's own lesson above.

### B1 — Zero code-splitting: 29 screens eagerly imported · **HIGH**

`src/navigation/CustomerApp.tsx` imports **29 screen modules at top level**; `React.lazy` count in the
whole codebase is **0**. Every customer pays the parse/compile cost of Checkout, Wallet, Laundry,
Medicine, Merchant Register, Services, Product Detail, Order Tracking and Universal Search before the
first frame of Home.

*Evidence:* `grep -c "^import.*Screen" CustomerApp.tsx` → **29**; `grep -rn "React.lazy"` → **0**.

*Measured impact:* bundle is 6.9 MB. Cold-start TTI on a low-end Android (the stated target) is
dominated by JS parse, not by network. This is the single largest lever in the app.

*Fix (Phase B):* `React.lazy` + `Suspense` on the 20 non-first-screen routes. Home, Search, Basket and
Product Detail stay eager.

---

### B2 — ~~Search cannot paginate~~ **RETRACTED — search paging works**

Kept in place rather than deleted so the record is honest. See the Corrections block above.
`loadMore()` pages correctly with an offset, a stale-run guard and boundary dedupe.

### B3 — Catalogue filter re-runs on every keystroke across the whole feed · **MEDIUM**

`filterCatalogue()` (in `features/home/homeRows.ts`) runs over the full product array inside a
`useMemo` keyed on the search string. With React Compiler this is memoized per value change, but each
character still re-filters and re-renders the feed on a 30-product pilot catalogue. At 500 products
(the stated dark-store target) this becomes the visible source of input lag.

*Note:* the local filter is *also* what makes the search feel instant — it must not be removed, only
bounded.

---

### B4 — `useZaffAds` runs two independent queries per screen that mounts it · **MEDIUM**

`nearbyStores` + `adBanners` are separate round-trips inside one hook. Home calls it once; Explore now
calls it too. Navigating Home → Explore → Home re-fetches both. There is no shared server-state cache
anywhere in the app (no React Query/SWR: `grep "QueryClient|tanstack|useSWR"` → **0**), so any two
screens that need the same rows pay for them twice.

---

### B5 — `.range()` is never used; 32 `.limit()` calls and no cursor · **MEDIUM**

`grep -rn "\.range("` → **0**. Every list query is "give me N rows" with no `range`/cursor, so lists
cannot grow past their first page and re-fetch from row 0 on refresh. Home's catalogue has its own
offset paging (`useCataloguePaging` — genuinely good), but Orders, Wallet ledger, Notifications,
Service jobs and Store catalogue do not.

---

### B6 — Dead dependencies still in the manifest · **LOW bytes, HIGH noise**

Measured by grepping every import in `src/`:

| Package | Imports found | Verdict |
|---|---|---|
| `expo-blur` | **0** | unused — remove |
| `expo-updates` | 0 in `src` | referenced only in an `app.config.ts` comment |
| `lucide-react-native` | **1** | superseded by `@expo/vector-icons` on all but one file — consolidate |

*Correction to my first pass:* `@lottiefiles/dotlottie-react` and `expo-location` are **not** dead —
the former is `lottie-react-native`'s web adapter (used via `LocalLottie.web.tsx`) and the latter is an
Expo config plugin in `app.json`. I nearly removed both on a filename grep. That is why this audit
lists the grep *and* the chain.

---

### B7 — RN `Animated` (JS driver) outnumbers Reanimated 5:1 · **MEDIUM, needs device**

140 `Animated.*` references vs 27 Reanimated calls; 44 `useNativeDriver` uses. Every `Animated` call
*without* `useNativeDriver: true` runs on the JS thread — which is the same thread doing B1's parse and
B3's filtering. `useAnimatedValue` (our own crash fix) is the JS-driver hook.

*Likely, not confirmed:* I cannot measure frame drops without a device. Instrument: Flipper/Perf Monitor
on a Redmi-class device while scrolling Home. Anything that animates opacity/transform is a candidate
for a one-line `useNativeDriver: true` or a Reanimated rewrite.

---

## 2 · Likely bottlenecks requiring measurement

| # | Suspect | Why it's plausible | Instrument |
|---|---|---|---|
| L1 | Cold-start TTI | 6.9 MB parse on low-end Android | `npx expo start --profile`, Hermes sampling profiler |
| L2 | Home feed re-render on quantity change | `handleAddItem` is an un-memoized closure passed to every card; Compiler may or may not isolate it | React DevTools Profiler — count commits per tap |
| L3 | `CategoryDeepDiveScreen` street | `aisles.map()` → `AisleBand` → inner `items.map()`: two nested non-virtualized maps | Scroll perf monitor with 50+ products |
| L4 | Explore hub | New screen, 9 sections, both hero JPEGs on mount | First-paint trace |
| L5 | `signature` effect in `CustomerApp.tsx:171` | `setState` inside an effect that watches cart items — the ESLint rule already flags it | Profiler commit count |

None of these are claimed as wins. They are the measurement queue.

---

## 3 · Unnecessary dependencies

- **`expo-blur`** — 0 imports. Remove.
- **`expo-updates`** — 0 imports in `src`; only a comment. Verify the OTA intent before removing
  (it may be load-bearing for release config despite having no import).
- **`lucide-react-native`** — 1 import against a codebase that otherwise uses `@expo/vector-icons`.
  Two icon systems = two font/pack assets. Consolidate to one.

Estimated saving: small (these tree-shake well), but every entry in a manifest is a future upgrade
conflict. Value is maintenance, not milliseconds.

---

## 4 · Security & data-consistency risks

**The financial backend is in better shape than most production apps I've audited.** Reporting it
accurately matters more than finding something to criticise:

| Control | Status | Evidence |
|---|---|---|
| Prices / discounts computed server-side | **PASS** | `cart-preview/index.ts:260-333` reads live `store_products` + `inventory.available_to_sell`; client never sends a price |
| Checkout idempotency | **PASS** | `Idempotency-Key` header **required** (zod uuid validation, 400 if absent) at `checkout-create-order:76-78`; existing key → returns stored order |
| Inventory authority | **PASS** | `available_to_sell` read in the RPC, not from the cart |
| RLS on private records | **PASS (spot-checked)** | `addresses_select_own_or_admin`, `orders_select_scoped` in `002_rls_policies.sql`; grants hardening in `008` |
| Coin / wallet integrity | **PASS (from PR #214)** | `090_zaffcoin_funding_engine.sql`; standing rule not to touch `wallet_credit`/`award_coins` |
| Service-role key in client | **not found** | no `service_role` string in `src/` |

**The one real risk — R1 (MEDIUM):** prices and stock shown in the UI come from a snapshot
(`CatalogueProduct`), and the cart renders from the **client copy**. Checkout is authoritative, so the
*order* is always correct — but a customer can see ₹40 on the card and ₹45 at payment with no
explanation. The rule "never show cached prices as final checkout truth" is satisfied technically and
fails experientially. Fix is UX, not security: `cart-preview` already returns live lines — the basket
screen should use it as the display source too, and label any delta.

**R2 (LOW):** `feature_flags` exists in the DB and is consumed **only by the admin app** — the customer
app never reads it (`grep` across `src` excluding `features/admin` → 0). So there is currently no way to
switch a broken feature off for customers without a release. Recommend a tiny `useFeatureFlag()` in
Phase B.

---

## 5 · UX gaps (Phase C)

Present and working: search debounce + **recent searches** (`recents` → AsyncStorage, cap 8) (`UniversalSearchScreen:93-122`), skeletons (12 files), empty
states (10 files), error boundaries, offline banner, guest browsing, Hindi/Hinglish/Marwari locales
(655 i18n assertions), 44dp touch targets enforced by tokens.

**Missing:**

| Gap | Impact | Effort |
|---|---|---|
| Basket displays client snapshot, not live `cart-preview` (R1) | Price surprise at payment | M |
| No "what changed" affordance when a cart line's price/stock moved | Customer sees a total jump with no explanation | M |

---

## 6 · Prioritised plan

Ordered by measured leverage per hour. Each row is independently shippable and verifiable.

| # | Change | Why now | Risk | Verify |
|---|---|---|---|---|
| **P0** | Wallet: start at *unknown*, never at a number (W1) | It is the only finding that shows a customer false money | Low | Unit test: signed-in mount never renders 425 / seed rows |
| **P1** | `React.lazy` the 20 non-critical routes | Only change that moves cold start (B1) | Med — Suspense fallback must match skeleton tokens | Cold-start trace + `verify` |
| **P2** | Wire `p_offset` → search "Show more" | Fixes a real "my product isn't there" bug (B2) | Low | New test: page 2 differs from page 1 |
| **P3** | Persist recent searches (AsyncStorage, last 8) | Cheapest real UX win | Low | Unit test + jsdom |
| **P4** | Basket renders live `cart-preview` lines + delta notice | Closes R1 experientially | Med | Test with mutating price |
| **P5** | Remove `expo-blur`, decide `expo-updates`, consolidate icons | Manifest hygiene | Low | build + `verify` |
| **P6** | `useFeatureFlag()` for customer app | Kill switch without a release | Low | RLS read test |
| **P7** | `.range()` pagination on Orders / Wallet / Notifications | Lists must grow (B5) | Med | Test offset boundaries |
| **P8** | Audit `Animated` → `useNativeDriver: true` where safe | Only after L2/L3 measured on a device | Low | Frame trace |

**Explicitly NOT doing** (and why):

- **No React Query / SWR.** The app's data flow is screen-owned and works; adding a cache layer is a
  large refactor with no measured win on a 30-product pilot. Revisit at 500 products when B4's double
  fetch becomes measurable.
- **No stack change.** Expo 58 / RN 0.88 / React 19 + Compiler is current. Nothing to justify a move.
- **No new paid infrastructure.** All fixes above are code.
- **Not touching** `wallet_credit`, `award_coins`, `wallet_spendable`, `wallet_redeem` (standing rule).

---

## 7 · On "sab kuch live karo" (making everything live)

I want to be precise here, because the honest answer is not "flip nine switches":

**What is genuinely gated and cannot be made live by code:**

| Feature | Blocker | What "live" would require |
|---|---|---|
| **Zaff Move** | No operations, no vehicles, no driver supply | A dispatch partner + pricing + insurance. Code alone would fake it. |
| **Zaff Meds** | Pharmacy licensing, prescription handling, compliance | A licensed chemist partner + DPCO-compliant flow. **Your own brief says "compliance and pharmacy readiness first."** |
| **Zaff Services** (providers) | No providers onboarded | Real tradespeople with verified KYC. The *screen* is live and takes job posts today. |
| **ZaffMail/Site/Drive/Connect** | Products that do not exist yet | Building them. |

**What I *can* make genuinely live in Phase B/C:**

1. **Zaff Services** — the job-post and quote flow already works end-to-end (`ServicesScreen` →
   `service_zpos` → quotes). The `ready: false` badge over-promises incompleteness; the honest change is
   to open it and let the empty state do the talking.
2. **ZaffCoin & Invite** — already live and engine-backed (PR #214). Keep live.
3. **Zaff Fresh** — live, shipped today.
4. **Around You / shops / search / basket** — live, and P2/P3/P4 make them *good* live.

So the real work in "sab live karo" is **P1–P7 above plus re-labelling two Explore tiles honestly** —
not nine feature builds. Making Move and Meds "live" without partners would be shipping a fake, which
is exactly what the brief forbids elsewhere.

---

## 8 · What I need from you before Phase B

1. **Approve P1–P5** to start immediately (these are safe, measurable, and independently verifiable).
2. **On `expo-updates`:** keep (OTA updates) or remove? It has no import, but a release config may
   depend on it. Default if you don't answer: **keep**, and note it.
3. **On Explore tiles:** shall I open **Zaff Services** (works today) and drop its "Coming soon" badge,
   while leaving Move and Meds honestly gated?
4. Confirm I may raise the JS budget if P1's `Suspense` boundaries add a few KB — or I hold the line at
   7,030 KB by trimming elsewhere.

Nothing is changed until you answer. Phase A ends here.

---

# Implementation log — what was actually shipped

Written after the code, not before it. Every number here is from a build in this
repo; every gate result is from `npm run verify` on this branch.

## 1. Wallet: the fabricated balance (W1) — **fixed**

`WalletScreen` mounted signed-in customers at `425` coins with `SEED_LEDGER` (five
invented transactions, including *"Order #ZAF-84291 delivered"* and *"Referral —
Suresh joined"*). Live path underneath was correct and untouched.

**What changed**

| File | Change |
| --- | --- |
| `account/walletState.ts` *(new)* | `initialWalletState(isGuest)` — pure, tested. Signed-in starts at `null`/`loading`; guest starts at a real `0`. Plus `visibleLedger`, `displayCoins`, `shouldOfferRetry`. |
| `account/WalletScreen.tsx` | Mounts from `initialWalletState`; `balance`/`lifetime` are `number \| null`; `SEED_LEDGER` import removed entirely. |
| `account/PassbookList.tsx` *(new)* | Owns all four passbook states. **Loading now renders skeleton rows** (the screen previously had *zero* loading state — 0 grep hits). Error offers retry and shows no rows. Empty copy respects the active filter. |
| `account/CoinHeroCard.tsx` | `balance: number \| null`; `null` renders a sized placeholder, never `0`. |
| `__tests__/wallet-state.test.ts` *(new)* | 7 tests. |
| `__tests__/customer-copy.test.ts` | +1 test that scans the screen *without comments* for the old initialiser. |

**Why `null` and not `0`:** zero is a claim about the account; `null` is a claim about
us. A signed-in wallet that opens at `0` is a different lie with the same shape.

**The guest path is deliberately different:** a guest genuinely has no coins, so `0` is
a fact there. `initialWalletState(true)` and `(false)` are asserted not to be
`deepEqual` — the whole fix is that "we don't know" and "you have none" are not the
same value.

## 2. Price drift at checkout (R1) — **fixed**

`cart-preview` has always returned the live per-line price (`items[].unit_price_paise`,
from `store_products.selling_price_paise`). The screen read only the totals and threw
`items` away, so a ₹40 line sat next to a ₹45 total with nothing explaining the ₹5.

| File | Change |
| --- | --- |
| `cart/priceDrift.ts` *(new)* | `computePriceDrift(snapshot, live)` + `driftNote`. Handles removed, out-of-stock, quantity-capped and repriced lines; reports rises **and** falls. |
| `cart/PriceDriftBanner.tsx` *(new)* | The banner above the CTA and the per-line meta. Copy extracted as `priceDriftMessage` so it is testable. |
| `cart/CartCheckoutScreen.tsx` | Types `items` in the response (so it cannot be ignored silently again), computes drift after totals land, renders live unit price per line. |
| `__tests__/price-drift.test.ts` *(new)* | 10 tests. |

**Server authority is untouched.** The client still never computes a price for
payment; it only *displays* the number the server quoted, and says when that differs
from the basket. `create_checkout_order` remains the only place money is decided.

## 3. Code splitting (B1) — **fixed, measured**

23 customer routes moved to `React.lazy` with a per-route `Suspense` boundary
(`navigation/lazyScreens.tsx`). The five tab roots and the search overlay stay eager:
a tab one tap from a cold start must not show a spinner.

**Measured on `npm run build` (same machine, same flags):**

| | before | after | change |
| --- | --- | --- | --- |
| **Entry chunk** (parsed before first paint) | 7,030 KB | **6,571 KB** | **−459 KB · −6.5%** |
| Deferred route chunks | — | 462.6 KB across 22 files | (not on the cold path) |
| Total JS in `dist/` | 7,030 KB | 7,034 KB | +4 KB chunk-header glue |

The total grew 4 KB and the critical path shrank 459 KB. That is the whole trade, and
it is why `verify-export.mjs` now enforces a **separate entry-chunk ceiling (6,650 KB)**
— otherwise a future regression in an eager import could hide inside the total's slack.
Largest deferred screens: RazorpayCheckout 50 KB, Wallet 46 KB, ZaffId 38 KB,
Services 33 KB, UniversalSearch 27 KB.

## 4. Dead dependency (P5, partial) — **done**

`expo-blur` removed from `apps/mobile/package.json` and `package-lock.json`. Zero
imports; the two text hits were *comments* describing where blur was once used. Verified
`grep -c expo-blur package-lock.json` → `0`. `expo-updates` deliberately kept (release
config, no source import — see the dependency audit).

## 5. Structural debt paid off on the way

Reproducing the repo's own discipline rather than arguing with it:

- `WalletScreen` 1,051 → **992 lines** (budget 1,046); `CartCheckoutScreen` 1,124 →
  **1,049** (budget 1,051). Both by extraction, not by trimming comments — comments
  cost nothing at runtime and are the only place design intent survives.
- `FRESH_VOCABULARY` (dead export from the Explore commit) added to `KNOWN_UNUSED`
  with a reason in `DEAD_CODE_DECISIONS.md` rather than deleted without approval.
- `PassbookList` i18n budget set to its actual 1 string with an explanation; the
  wallet's copy was already English-literal (`walletRewards.ts: 11`), so extraction
  moved debt into a countable place rather than creating it.

## 6. Gates

`npm run verify` → **all 13 green** (tsc, 673 tests, structure, lint, security, db,
grants, drift, features, permissions, export, variants, boundaries).

## Not done, and why

- **P7 `.range()` paging on Orders/Wallet/Notifications** — real, still open. Each
  needs a cursor + index review; doing it blind would risk changing result ordering.
  Wallet's ledger is capped at a hard `LIMIT 14` today, which is honest but not paged.
- **P6 customer `useFeatureFlag()`** — needs a product decision on which switches
  should exist before wiring a kill switch nothing reads.
- **P8 `useNativeDriver` audit** — needs a device to prove; the audit rule is no
  performance claim without measurement, and JS-driver animation cost is not visible
  in a bundle-size diff.
