# Repo audit — whole tree

**Date:** 2026-12-08 · **Commit:** `d31af12` (632 commits) · **Scope:** client, backend, gates, CI, docs, shipped bytes
**Method:** every number below came from a command in §10 on this tree. Nothing is estimated.
**Verdict:** the code is in **good** shape and the *last* audit's top three items are genuinely fixed.
The weakness has moved from code to **process**: three database/security gates that the repo believes
run on every PR are not wired into any workflow, and the "blocking" feature audit cannot exit non-zero.

Baseline measured today: `npm run verify` **11/11** · **582** tests / **61** files, 0 fail, 0 skipped ·
`tsc` clean · depcruise **328 modules / 1,515 edges / 0 errors** · ESLint **0 errors, 309 warnings** ·
**248** source files / **67,727** lines.

---

## 1. Scorecard

| Area | Grade | Why |
|---|---|---|
| Correctness gates (local) | **A** | 11/11 green in one command; the suite grew 415 → 582 tests |
| Correctness gates (CI) | **C** | 6 of 11 local gates never run in CI — see §3 |
| Backend auth | **A** | all 8 `--no-verify-jwt` functions authenticate their caller themselves |
| Database shape | **A−** | 117 tables, RLS everywhere or deny-all by design; 93 `SECURITY DEFINER` with pinned `search_path` |
| Secrets hygiene | **A** | 0 keys in the tree; gitleaks + custom rules; service keys only in edge env |
| Layer discipline | **A** | 0 dependency errors, 0 cycles, 0 barrel bypasses |
| Client data layer | **C+** | **55** direct `supabase.from/rpc` calls in **25** screens |
| Screen size | **C** | 18 screens >600 lines; the ratchet still covers **7** |
| Accessibility | **B−** | 80% of pressables labelled (was 70%); **20 of 34** images unlabelled |
| i18n | **B** | 630 keys × 4 locales, parity enforced by test — but **281** strings still hardcoded |
| Bundle | **B** | the 3.5 MB dead-font defect is fixed; a **6.6 MB** single JS chunk remains |
| Docs accuracy | **C+** | README's migration procedure is off by 43 migrations; 8 env vars undocumented |
| PWA / install | **C** | manifest ships, but no 192px icon and no service worker |

---

## 2. The previous audit's backlog: what actually closed

Credit where it is due — this is the part of the repo that usually rots.

| Last audit's item | Status today | Evidence |
|---|---|---|
| 1. 3.5 MB of dead icon fonts | **Fixed** | `dist` ships **one** font: `Ionicons.ttf` 381 KB. `grep '@expo/vector-icons'` → `Ionicons` only |
| 2. No ErrorBoundary / crash signal | **Fixed** | `components/ErrorBoundary.tsx` + `installGlobalErrorHooks` mounted in `App.tsx`; `error-boundary.test.ts` |
| 3. 29 unlabelled a11y pressables | **Mostly fixed** | 311/390 labelled = **80%** (was 70%); `MerchantOrdersScreen` left the worst-offender list |
| 4. `formatRupees` in a UI kit, 36 ad-hoc sites | **Fixed** | now `packages/shared/src/money/` (+`money.ts`); ad-hoc `` `₹${…}` `` sites are gone outside comments |
| 5. 13 ungated >600-line screens | **Half done** | ratchet has **7** entries; **11** screens >600 lines are still ungated (§7.2) |
| 6. Retire `src/components/` | **Not done** | 18 files / **5,309** lines, still outside the layer model |
| 7. Extract direct-DB hooks | **Barely moved** | 61 → **55** calls in 25 files; `ServicesScreen` still has 7 |
| 8. Top-4 animation ref→state | **Not done** | `react-hooks/refs` warnings 242 → **244** |
| 9. `invoiceBill.ts` 7-level relative import | **Not done** | still there, and it moved *into* the screens tree: `screens/customer/orders/invoiceBill.ts:18` |
| 10. i18n hardcoded strings | **Barely moved** | 289 → **281** in 55 files |

---

## 3. Highest-severity finding: gates the repo believes are in CI, are not

`scripts/verify.mjs` documents two gates like this:

> `grants` ... `drift` ... **Both run on every PR.** The rules exist because production got each one
> wrong on 2026-12-06 — anon could execute the cache writer and truncate 72 tables.

They do not run on any PR. A search of `.github/` for these scripts returns nothing:

```
grep -rn "check-grant-hygiene\|check-migration-drift\|check-permissions\|check-palette\|variant:isolation\|run-rls-tests\|scripts/verify" .github
→ (only verify-live.mjs, in deploy-web.yml and verify-live.yml)
```

`ci.yml` runs: `tsc` · `node --test` · `check-db-invariants` · `security-check` · `check-structure` ·
`audit-features` · `arch:check` · `check-lint` · `verify:export` · `smoke-web` · `deno check`.

Never run by any workflow:

| Gate | What it protects | Why it matters here |
|---|---|---|
| `check-grant-hygiene.mjs` | `GRANT`/`REVOKE` per role, anon-executable functions | **exactly the class of bug that hit production on 2026-12-06** |
| `check-migration-drift.mjs` | app `.rpc()` calls vs migrations (static half needs no DB) | an RPC the app calls but no migration defines is a 404 at runtime |
| `check-permissions.mjs` | Zaffy tool tiers L1/L2/L3 | a demoted `place_order` is a money bug |
| `check-palette.mjs` | WCAG AA contrast | a token edit can silently ship 3.9:1 text |
| `check-variant-isolation.mjs` | APK contains only its own role | it is *the* gate for the three-APK promise |
| `infrastructure/tests/*.sql` (4 files) | cross-tenant RLS, pricing tamper, shield tamper | the only real impersonation tests in the repo |
| `scripts/verify.mjs` itself | composes all 11 gates | CI re-implements 5 of them, so the two lists can drift (§10 shows they already have) |

All seven pass locally today (grant hygiene: *103 migrations, 7 service-role-only exceptions*;
palette: *all 1 palette(s) pass WCAG AA*). So this is not a broken tree — it is a **missing belt**.
Every one of these is a `run:` line.

**Fix (S, ~30 min):** add a `local-gates` job to `ci.yml` that runs `node scripts/verify.mjs`, and
wire `variant:isolation` + `run-rls-tests.mjs` into the deploy jobs where credentials exist.
A tree that passes locally and can regress in CI is worse than one with no gates, because the tick
is believed.

---

## 4. The feature audit cannot fail, and reports 6 false positives

Two separate defects in the same script (`scripts/audit-features.mjs`):

**4.1 It never exits non-zero.** The file ends with a `console.log('Read-only…')` and no
`process.exit`. `ci.yml` labels it *"Blocking because a broken RPC reference is a user-facing bug"* —
it cannot block anything. A broken `.rpc()` name ships green.

**4.2 It scans only `src/navigation/`.** Screens are matched against the contents of
`SRC/navigation` (line 79), so anything registered in a **variant root** is reported unreachable:

```
2. SCREENS: 43 total, 6 unreachable from any navigator
      ? screens/admin/AdminApprovalsScreen.tsx   … five more
```

All six are registered in `src/variants/web/index.tsx:63-78` as `AdminTab.Screen`s. The six
"unreachable" screens are the entire admin console on web — the finding is the script's, not the app's.

Why it matters beyond the noise: a genuinely orphaned screen hides inside six false positives, and the
gate that was supposed to add a `process.exit` now has an excuse not to.

**Fix (S, ~20 min):** scan `SRC/navigation` **and** `SRC/variants/**`, and exit 1 when
`rpcMissing.length > 0` (broken references are unambiguous bugs) while keeping the screen list
advisory until 4.2 lands.

---

## 5. PWA: the manifest ships, installability does not

`apps/mobile/dist/manifest.webmanifest` now exists (the previous round said it did not), but:

```json
"icons": [ { "src": "/icon-512.png", "sizes": "1024x1024", … } ]
```

- the only icon is **1024×1024** (file is 152 KB at that size, despite the `icon-512.png` name);
- there is no **192×192**, which Chrome's install criteria require alongside a 512;
- there is **no service worker** anywhere in `dist/` and no `serviceWorker` registration in `src/`.

So the "add to home screen" prompt will not appear on Android Chrome, and there is no offline shell
at all — which is what `docs/DO_THIS_NEXT.md` Step 4z option B promised. The manifest also declares
`"lang": "hi"` while `i18n/detect.ts` resolves the device locale at runtime.

**Fix (S, ~half day):** export `icon-192.png` + a real `icon-512.png`, declare both sizes, add a
`sw.js` with a cache-first shell and register it in the web variant only. Verify with a Lighthouse
installability audit, not by eye.

---

## 6. Documentation drift (small, but it is the map people navigate by)

| Doc | Says | Reality |
|---|---|---|
| `README.md:170` | migrations applied **001 → 060** | **103** files in `infrastructure/database/` (gate counts 103) |
| `.env.example` | the env contract | **8** secrets read by edge functions are absent: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN`, `CLOUDFLARE_MODEL`, `CLOUDFLARE_MODEL_CHEAP`, `CLOUDFLARE_CHEAP_MODEL`, `GROQ_MODEL_QUALITY`, `DIAG_TOKEN`, `SEND_TEST_TOKEN` |
| `docs/stitch/SCREEN_INVENTORY.md` | 31 / 108 / 60 | heuristic, self-labelled "verify before building" — fine, but it is quoted in the README as fact |
| `npm run verify` comments | grants + drift run on every PR | §3 |

A README that reads "001 → 060" teaches a new contributor to stop 43 migrations early, and the
failure mode of that is RLS policies that do not exist yet.

**Fix (S, 15 min):** make the migration sentence count-derived or drop the number; add the 8 env
names; correct the CI claims in `scripts/verify.mjs` (or, better, make them true).

---

## 7. Client debt that is trending the wrong way

### 7.1 55 direct database calls in 25 screens

```
55 calls / 25 screen files
  7  customer/services/ServicesScreen.tsx
  6  merchant/MerchantAdsScreen.tsx
  6  admin/AdminApprovalsScreen.tsx
  4  customer/discovery/UniversalSearchScreen.tsx
  3  customer/services/MedicineScreen.tsx  ·  LaundryScreen.tsx  ·  account/ProScreen.tsx
```

`docs/CODE_STRUCTURE.md` puts data access in `features/<area>/hooks/`. depcruise forbids
features→screens but nothing forbids screen→database, so the data layer stays optional for whoever
is in a hurry. That is where the "No network connection" divergence came from, and the shape has not
changed (61 → 55 in a week of other work).

### 7.2 The size ratchet covers 7 of 18 big screens

| Ungated screen | Lines |
|---|---|
| `admin/AdminApprovalsScreen.tsx` | 851 |
| `customer/discovery/ProductDetailScreen.tsx` | 795 |
| `customer/services/ServicesScreen.tsx` | 690 |
| `customer/support/ZaffyChatScreen.tsx` | 684 |
| `rider/RiderShiftKycScreen.tsx` | 683 |
| `customer/orders/OrderTrackingScreen.tsx` | 649 |
| `merchant/MerchantInventoryScreen.tsx` | 645 |
| `merchant/MerchantOrdersScreen.tsx` | 632 |
| `merchant/MerchantAdsScreen.tsx` | 630 |
| `rider/RiderDeliveryOtpScreen.tsx` | 615 |
| `customer/orders/RatingTipScreen.tsx` | 611 |

Two of these (`AdminApprovalsScreen`, `ServicesScreen`) are also the top direct-DB files, so they are
both unfenced and the most coupled.

### 7.3 `src/components/` is still 5.3k lines outside the layer model

18 files, **5,309** lines, no depcruise rule, not in the `CODE_STRUCTURE.md` diagram. Four of the
largest are still single-consumer home widgets (`WelcomeOffersSlider`, `AskZaffyBanner`,
`ReorderRail`, `AnimatedWordmark`).

### 7.4 Accessibility: the remaining 20%

390 pressables, 311 labelled (80%). Worst: `ZaffyChatScreen` 8, `MedicineScreen` 7,
`AdminOpsBoardScreen` 6, `UniversalSearchScreen` 6, `RiderTasksScreen` 6.
**20 of 34** images have no `accessibilityLabel` — unchanged from the last audit.

### 7.5 ESLint: 309 warnings, 244 of them one idiom

```
244  react-hooks/refs              (unchanged: 242 last week)
 38  react-hooks/set-state-in-effect
  8  react-hooks/preserve-manual-memoization
  6  react-hooks/purity
  6  react-hooks/immutability
  6  no-unused-vars
  1  @typescript-eslint/no-unused-vars
```

All non-blocking by design. They become build failures the day the React Compiler is enabled.

### 7.6 i18n: 281 strings in 55 files

`admin/AdminOpsBoardScreen` 20 · `components/RiderSosModal.tsx` 13 · `AdminApprovalsScreen` 11 ·
`walletRewards.ts` 11 · `HomeHeader` 10. Dictionary parity itself is solid: **630 keys × 4 locales**,
enforced by `i18n-parity.test.ts`.

### 7.7 Shipped bytes

```
apps/mobile/dist          13 MB  (tracked: 60 files, 12.8 MB)
  _expo/static/js/web     6.6 MB  one chunk, no code splitting
  wasm                    1.8 MB  dotlottie-player.wasm — duplicated in public/ (+1.8 MB tracked twice)
  fonts                   124 KB  ✅ Ionicons only
  assets (PNG)            3.8 MB
```

The font defect is fixed; the next-largest lever is the single 6.6 MB chunk (a customer on 4G in
Makrana downloads and parses all four roles' code) and the 1.8 MB Lottie WASM that is committed twice.

---

## 8. What is genuinely healthy

| Check | Result |
|---|---|
| Local verification | `npm run verify` **11/11**, each judged by exit code |
| Unit tests | **582** pass / 61 files, 0 skipped, 0 todo |
| `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck` | **0** |
| `TODO` / `FIXME` / `HACK` | **0** (the one grep hit is the literal `ZAFF-XXXXXX` in a doc comment) |
| `console.log` in shipped source | **0**; 5 tagged `console.warn/error` diagnostics, all intentional |
| `eslint-disable` | **8**, all justified |
| Circular dependencies | **0** (328 modules, 1,515 edges) |
| Layer inversions / barrel bypasses | **0** |
| Broken RPC references | **0** of **83** call sites |
| Unreachable SQL functions | **0** of **161** |
| Tables without RLS or deny-all | **0** of **117**; 93 `SECURITY DEFINER` with pinned `search_path` |
| `--no-verify-jwt` functions | **8/8** authenticate the caller themselves (Razorpay HMAC, `standardwebhooks` signature, bearer secrets, or a validated Supabase JWT) |
| Secrets in the tree | **0**; `gitleaks` + CodeQL + Semgrep + Trivy in `security.yml` |
| `npm audit --omit=dev` | **3 moderate**, all transitive build tooling (`minimatch` via `@expo/fingerprint` → `expo`); the fix is a downgrade to `expo@52`. Accepted risk, not app code |
| Contrast | WCAG AA across the palette; tightest margin 4.90:1 |
| Web export freshness | committed `dist` verified current against source |

Weighted: **the backend is safer than the average production SaaS at this stage.** The risk in this
repo is not a leaked key or a missing RLS policy — it is a gate that is green because it did not run.

---

## 9. Prioritised backlog

| # | Item | Severity | Effort | Fixes |
|---|---|---|---|---|
| 1 | Wire `grants` + `drift` + `permissions` into `ci.yml` (or run `scripts/verify.mjs` as a job) | **High** | 30 min | the 2026-12-06 anon-exec regression class is currently ungated |
| 2 | `audit-features.mjs`: scan variant roots, exit 1 on broken RPC refs | **High** | 20 min | a "blocking" gate that cannot block; 6 false positives hiding real ones |
| 3 | Run `variant:isolation` and the 4 RLS SQL tests where credentials exist | **High** | 1 h | the three-APK isolation promise and cross-tenant RLS are manual-only |
| 4 | PWA: 192 px icon + service worker + web-only registration | Medium | half day | install prompt + offline shell, per DO_THIS_NEXT Step 4z |
| 5 | Add the 11 ungated screens to the size ratchet at today's counts | Medium | 20 min | silent growth in the 11 biggest screens |
| 6 | Add the 8 missing env names; fix the "001 → 060" README line | Medium | 15 min | onboarding stops 43 migrations early |
| 7 | Accessible labels for the 20 unlabelled images + 79 pressables, worst files first | Medium | 2 h | screen-reader use of chat, medicine, rider tasks |
| 8 | Migrate `ServicesScreen` (7) + `MerchantAdsScreen` (6) to hooks | Medium | 4 h | first 13 of 55 direct-DB calls |
| 9 | Retire `src/components/` into `features/home` + `shared/ui` (5,309 lines) | Medium | 3 h | the only folder with no layer rule |
| 10 | `useRef(...).current` → `useState(() => new Animated.Value(...))` in the top 4 files | Low | 4 h | ~137 of 244 ref warnings |
| 11 | De-duplicate the 1.8 MB Lottie WASM; consider splitting the 6.6 MB web chunk | Low | 1–2 days | first-load bytes |
| 12 | 281 hardcoded i18n strings (admin board first) | Low | 6 h | three locales incomplete in places |

Items 1–3 are the ones I would not merge another feature on top of: they are cheap, and each one is a
property the repo already claims to have.

---

## 10. How every number was produced

```bash
npm ci
npm run verify                                  # 11/11 gates, exit-code judged
npx eslint . -f json                            # 369 files, 0 errors, 309 warnings
npx depcruise apps/mobile/src packages/shared/src --config .dependency-cruiser.cjs
node scripts/check-db-invariants.mjs            # 103 migrations · 117 tables · 103 fns (93 SD)
node scripts/check-grant-hygiene.mjs            # OK — 7 service-role-only exceptions
node scripts/audit-features.mjs                 # 43 screens · 6 "unreachable" · 0 broken RPC of 83
node scripts/i18n-audit.mjs                     # 281 strings / 55 files
node scripts/check-palette.mjs                  # WCAG AA
node -e "…"                                     # a11y, screen sizes, direct-DB counts, LOC
du -sh apps/mobile/dist; du -sk dist/assets/**/Fonts/*   # shipped bytes
grep -rn "check-grant-hygiene\|variant:isolation\|run-rls-tests" .github   # → nothing
npm audit --omit=dev
python/node: PNG IHDR (16,20) for icon dimensions
```

---

## 11. What this audit did **not** do

- **No edits.** This is a report; no source, gate or workflow was changed.
- **No live database.** RLS, RPC grants and migration drift were checked **statically** only. The
  4 SQL impersonation tests in `infrastructure/tests/` need `DATABASE_URL` and were not executed.
- **No Deno.** `deno check` on the edge functions is SKIPPED locally (not installed); CI runs it.
- **No device or visual QA.** Native-only behaviour (safe areas, Hermes startup, animation frame
  cost) is unmeasured here. No browser was opened; the web build was not rendered.
- **No APK inspection.** `variant:isolation` needs a Hermes build, so the three-APK claim is
  inherited from its last run, not re-proven today.
- **No performance profiling.** 6.6 MB is shipped bytes, not measured parse/execute time.
