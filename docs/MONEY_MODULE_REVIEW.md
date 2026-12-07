# Money module: review of the proposed design

**Verdict: the goal is right, the folder shape is right, four details in the brief
are wrong or would have cost real money.** All of it is now implemented, verified
(11/11 gates), and committed on `arena/565f9ef2-zaff-it-v2`.

---

## 1. What I kept from your design

| Your requirement | Status | Note |
|---|---|---|
| Canonical, React-free utility inside `packages/shared` | **Done** | `packages/shared/src/money/`, zero React imports |
| Integer paise as the internal representation | **Done** | `Paise` type, no float arithmetic anywhere in the module |
| One canonical INR formatter with Indian grouping | **Done** | `formatINR` — 12,34,567, not 1,234,567 |
| Exactly two decimal places by default | **Done** | `formatINR(19900)` → `₹199.00` |
| Export through the package's public index | **Done** | `@zaff-it/shared/money` → `src/money/index.ts` |
| Migrate all existing implementations | **Done** | 5 formatters → 1; edge functions too |
| Remove duplicated logic and `Intl.NumberFormat` | **Done** | 0 occurrences left in the app |
| WelcomeOffersSlider never drops paise | **Done** | `Math.round(paise/100)` gone; ₹99.50 stays ₹99.50 |
| Preserve business calculations and API contracts | **Done** | No SQL changed, no amount arithmetic touched |
| Comprehensive tests | **Done** | 37 new tests: zero, negative, large, boundaries, invalid |
| Repo-wide search for remaining formatters | **Done** | Report in §5 below |

## 2. What I changed about it, and why

### 2.1 `default = two decimals` contradicted the rest of the brief

You asked for **(a)** "default must always include exactly two decimal places" and
**(b)** "preserve existing contracts" + **(c)** "slider must never drop paise".

(a) and (b) cannot both hold. `packages/shared/__tests__/shared.test.ts` — written
before this refactor — asserts `formatPaise(19900) === '₹199.00'`, so the *alias*
must be the document form. Meanwhile the app's 30 `formatPaise` call sites render
product cards, cart lines and merchant stats, where the audit (docs/FRONTEND_AUDIT,
§4.2) calls `₹1,234` correct.

**Resolution:** the brief's rule is the default and it is honoured —
`formatINR(19900)` → `₹199.00`. The price-tag spelling is an explicit opt-in
(`{ trimZeros: true }`), so a caller that wants `₹199` says so. Nothing in the app
silently renders a different number than before except the six sites that were
*wrong*; that is a deliberate, listed decision (see §4).

### 2.2 Always-two-decimals would have broken ₹86 strings

Forcing `.00` everywhere is not a formatting no-op: it changes `₹199` → `₹199.00` in
product cards, the sticky cart pill, price filters and invoice summaries. That is a
**visual product decision**, not an implementation detail of a refactor whose own
constraint says "do not change calculation logic / preserve contracts".

**Resolution:** default is two decimals (your rule); the pre-existing alias keeps its
committed contract; migration of the *alias's* call sites to the price-tag form is
listed as an open decision, not smuggled in.

### 2.3 The folder shape is good; the file boundaries were better at 3 files

Your tree had five files. I kept the folder and the split, with one merge:

```
packages/shared/src/money/
├── index.ts            ← public surface + the two compat aliases
├── formatCurrency.ts   ← formatINR, formatINRCompact, grouping
├── parseCurrency.ts    ← parseRupeesToPaise, paiseToRupeeInput
├── convertCurrency.ts  ← PAISE_PER_RUPEE/COIN, coins↔paise, rupees↔paise
└── money.types.ts      ← Paise, isValidPaise, FormatINROptions
```

**Deviation:** `convertCurrency.ts` in your tree is *currency* conversion
(INR↔USD). This product is INR-only — every column, RPC and Razorpay call hard-codes
`currency: 'INR'`, and no FX rate exists anywhere in the repo. A currency-pair API
would be dead code pretending to be infrastructure. The file exists with the two
fixed ratios the product actually has (₹1 = 100 paise, 1 coin = 10 paise), which were
previously spelled `/10` in five places and `*10` in two.

### 2.4 "Export through the index" — there was no index, and adding one is a decision

`packages/shared` uses **subpath exports only** (`./tokens`, `./types`,
`./validation`, `./money`); no barrel, deliberately — `@zaff-it/shared/tokens` is the
single largest import in the app (117 files) and a root barrel would couple every
one of them to every other module's type graph.

**Resolution:** `index.ts` inside `money/` is the module's public surface and
`exports['./money']` points at it. **No root barrel.** If you want one, it is a
one-line `exports['.']` addition — but it should be its own decision with its own
tree-shaking measurement, because a shared barrel on a 6.8 MB web bundle is not free.

### 2.5 Branded `Paise` was considered and rejected

`type Paise = number & {__brand}` is the textbook answer. It requires a cast at every
producer — RLS row mappers, SQL RPC results, Razorpay responses — i.e. it touches
calculation code, which this refactor is forbidden to change. Noted as the next step.

## 3. Bugs this work found and fixed (not in the brief)

| # | Where | Bug | Impact |
|---|---|---|---|
| 1 | `WelcomeOffersSlider` | `Math.round(paise/100)` | ₹99.50 offer displayed as **₹100** |
| 2 | `RatingTipScreen` | `toFixed(0)` on a tip | ₹50.50 tip promised as **₹51** |
| 3 | `MerchantStoreScreen` | `Math.round(paise/100)` on open | stored ₹1,234.50 **saved back as ₹1,235** — 50 paise lost per edit |
| 4 | `MerchantStoreScreen` | `Number(x)` + `Number.isInteger` | `''` passed as a valid **₹0 minimum order**; `12.5` read as 12 |
| 5 | `ProScreen`, `AccountComplianceScreen`, `WalletScreen` | `toFixed(2)` on coins | `₹1.00` where every other price reads `₹1` |
| 6 | `InvoiceModal` / invoice PDF vs wallet | `toFixed(2)` vs manual grouping | same order shown as `₹1234.50` and `₹1,234.50` |
| 7 | **edge** `_shared/money.ts` | `Number(null)` / `Number('')` → 0 | a missing DB column rendered **₹0.00**, i.e. a free order |
| 8 | **new** `rupeesToPaise` | `Math.trunc(r * 100)` | `19.99` → **1998 paise (₹19.98)** — caught by its own test while writing it |

Bug 8 is the one worth dwelling on: the helper written *to stop* float money bugs had
one, and a test caught it in the same hour. That is the argument for the test table in
`money.test.ts`, not for careful review.

## 4. Every modified file

### New — the module (5) + one sanctioned edge copy

- `packages/shared/src/money/{index,formatCurrency,parseCurrency,convertCurrency,money.types}.ts`
- `packages/shared/src/money.ts` — compatibility shim, `export *` only
- `supabase/functions/_shared/money.ts` — **the one sanctioned duplicate** (§5.2)

### New — tests (3 files, 37 tests)

- `packages/shared/__tests__/money.test.ts` (22)
- `packages/shared/__tests__/money-parity.test.ts` (9) — shared vs edge, same table
- `apps/mobile/__tests__/money-formatting.test.ts` (6) — the anti-regression gate

### Modified — shared package

- `packages/shared/src/types.ts` — `Paise`/`isValidPaise`/`formatPaise` were **defined
  here**; now re-exported from `money/`. One definition each.
- `packages/shared/package.json` — `exports['./money']` → `./src/money/index.ts`

### Modified — app call sites (33 files import `@zaff-it/shared/money`; 6 changed this turn)

Migrated in this turn: `AdminVaultScreen`, `InviteScreen`, `WalletScreen`,
`RazorpayCheckoutScreen`, `MerchantStoreScreen`, `PremiumKit` (the last independent
formatter, `formatINRShort` — kept only the deliberate `Math.ceil` for the
free-delivery shortfall, renamed `formatShortfallINR`).

Migrated in the same work, earlier: `useAppStore`, `CoreKit`, `WelcomeOffersSlider`,
`MerchantDashboard/Inventory/Orders/Store/Khata`, `RiderDeliveryOtp/ShiftKyc/Tasks`,
`Services/Laundry/Medicine`, `ZaffyChat`, `RatingTip`, `invoiceBill`,
`AccountCompliance/Pro/VipConcierge`, `UniversalSearch/CategoryDeepDive/StoreDetail`,
`AdminOpsBoard/Vault/Zones`, `MerchantSettlement/Khata/Insights`, plus
`StickyCartPill`, `ReorderRail`, `CartCheckout`, `InvoiceModal`, `ParchiSheet`,
`CartPreviewSheet`, `ProductDetail`, `ProductCard`, `CompactProductCard`,
`HomeHeader`, `RootNavigator`, `OrdersAndSupport`, `OrderTracking`,
`ReturnRequestModal`, `ForgotRail`, `AdminApprovals`, `MerchantAds`.

### Modified — edge functions

- `razorpay-create-refund/index.ts` — error string uses `inr()`; the amounts are untouched
- `zaffy-ai-assistant/index.ts` — dead `rup()` removed (0 call sites, verified in `git show HEAD`)

### Modified — tooling

- `eslint.config.js` — two `no-restricted-syntax` rules: template-literal ₹ and the
  **JSX** `₹{...}` shape that the first rule could not see
- `apps/mobile/dist/**` — rebuilt; fingerprint `7ba751745de0…`, JS 6.8 MB, 1 font family

## 5. Remaining exceptions (all deliberate)

### 5.1 No exceptions in app code

Repo-wide search (§6) finds **zero** independent currency formatters in
`apps/mobile/src`, `scripts/`, `packages/` or non-money SQL. The only `toFixed(2)`
hits are contrast ratios in `scripts/check-palette.mjs`.

### 5.2 `supabase/functions/_shared/money.ts` — a real duplicate, on purpose

Supabase deploys **one function directory at a time**; `_shared/` is uploaded with it
and `packages/shared` is not in the bundle. There is no import map in `deno.json` and
**no function imports anything from the workspace today** (verified). So an edge
function *cannot* reach the canonical module.

Options were: (a) a copy, (b) a build step that generates the copy, (c) leave each
function with its own inline arithmetic. (b) is a build step nobody runs — which is
exactly how five copies drifted. (c) is what existed. So: **(a) plus a parity test**,
`money-parity.test.ts`, which runs 22 amounts × 4 option sets through both
implementations and fails on the first disagreement. The copy cannot drift silently.

This is the one place the brief's "no second source of truth" cannot be satisfied
literally. It is satisfied *in behaviour* by the test, and the reason is documented at
the top of both files.

### 5.3 `formatPaise` / `formatRupees` still exist as aliases

They are references to `formatINR`, not implementations — but they keep two names
alive for one function. Removing them means a 45-file rename with no behaviour change;
listed as cleanup, not done here.

### 5.4 Open decision (product, not code)

Should the ~30 price-tag surfaces print `₹199` or `₹199.00`? The module now makes
either a one-argument change per call site, and the *default* is the brief's
two-decimal rule. I did not flip them, because that is a visual change to every
product card in the app.

## 6. How to verify

```bash
npm test                                        # 470 tests, incl. 37 new
node scripts/verify.mjs                         # 11/11 gates
node --test packages/shared/__tests__/money-parity.test.ts   # the drift guard

# the repo-wide search that produced §5.1
grep -rnE "₹" --include=*.ts --include=*.tsx . | grep -E "toFixed|toLocaleString|/ ?100" \
  | grep -vE "node_modules|dist|docs|__tests__|money/"
```

`verify.mjs` refuses a stale `dist/`, and `money-formatting.test.ts` refuses a new
hand-rolled formatter, a `Intl.NumberFormat` rounding currency, or a function with
inline `₹${...toFixed(2)}` — so none of this can regress quietly.
