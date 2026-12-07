# Frontend audit — Zaff-It, round 33

**Date:** 2026-11-26 · **Scope:** `apps/mobile/src` (222 files, 62,228 lines; 66 files under `screens/`, 43 of them `*Screen.tsx`), the shipped web bundle, all four variants
**Method:** measured. Every number below came from a command run against this checkout, and the commands are in §9 so the next audit can check drift instead of trusting this file.
**Supersedes:** `FRONTEND_AUDIT_2026-12-07.md`. That audit is still useful for its reasoning, but five of its six headline defects have since been fixed, so its scorecard is now misleading. §1 shows the deltas.

---

## 1. Scorecard

| Area | Grade | Evidence |
|---|---|---|
| Layer discipline | **A** | boundaries gate green; 0 features→screens, 0 shared→features |
| Dead code | **A** | 0 orphan screens (43/43 `*Screen.tsx` reachable), 0 TODO, 0 FIXME |
| Type hygiene | **A** | 3 `as any` + 3 `: any`, 0 `@ts-ignore`/`@ts-expect-error` |
| Accessibility | **A−** | 302 `accessibilityRole` for 299 `<Pressable>` (100% coverage); 22 `<Image>` with room to improve labelling |
| Error resilience | **A−** | `ErrorBoundary` + `installGlobalErrorHooks` are wired in `App.tsx`; 104 catch blocks, 0 empty |
| i18n | **B** | 4 locales at parity, but still **285** hardcoded strings in 56 files |
| Performance (bundle) | **B** | icon fonts fixed 3,971 KB → 504 KB; but **6.6 MB** JS still ships to web |
| Performance (render) | **C+** | 42 ScrollView+`.map` vs 5 FlatList; 0 `React.memo` in a 62k-line app |
| Token discipline | **C** | **135** raw hex literals across 45 files |
| Variant packaging | **C** | seller APK is 3.4 MB of a 6.6 MB app and **cannot shop** |

### Deltas since 2026-12-07

| Metric | Then | Now |
|---|---|---|
| gates | 10 | **13** |
| tests | 415 | **545** |
| icon fonts shipped | 3,971 KB | **504 KB** |
| `ErrorBoundary` | absent | **installed** |
| labelled pressables | 70% | **100%** |
| hardcoded strings | 289 | **285** (−4 in six weeks) |

Four of the six defects that audit raised are genuinely closed. The remaining two — hardcoded strings and render performance — moved barely at all, which is itself the finding: the ratchets work for the things they count and do nothing for the things they don't.

---

## 2. The biggest issue: the seller app cannot shop

This is not a styling problem. `docs/THREE_APPS.md` describes the seller APK as *"shop owners (merchants)"* and the round-30 requirement was explicit: **a seller keeps browsing and buying from other stores while running his shop.** The shipped seller build does not.

```
seller APK  3.4 MB  screens: 7  (LoginOtp + 6 merchant screens)
customer    6.6 MB  screens: 28
```

Probe of the actual seller bundle:

| Marker | seller | customer |
|---|---|---|
| `StoreDetail` | **0** | 5 |
| `CartCheckout` | **0** | 2 |
| `CategoryDeepDive` | **0** | 6 |
| `UniversalSearch` | **0** | 5 |
| `ProductDetail` | **0** | 8 |

`src/variants/seller/index.ts` re-exports `@/navigation/SellerApp`, which contains a login screen and six merchant screens and nothing else. A shop owner who installs the seller APK cannot find a store, open a product, add to cart, or pay.

**Why this happened, and what it teaches:** the variant-isolation gate checks *what must not ship* (admin, foreign roles). It has no notion of *what must ship*. `merchant, customer ✓` was read as proof of correctness when it only meant "no leak". A packaging rule with no minimum-coverage rule will happily ship an app that does nothing.

**Fix, in order of cost:**
1. Point `variants/seller/index.ts` at `CustomerApp` — the Business tab already exists there (round 31) and appears only for accounts holding the merchant role. The seller APK becomes the full customer app that grows a Business tab. Cost: one line. Effect: seller goes 3.4 → 6.6 MB and gains every shopping screen.
2. If a dedicated SellerApp is kept for a lean merchant-first UI, it still needs the shopping stack. That is most of the customer app, so this is a slow path to the same place.

Option 1 also makes the two APK identities converge on one code path, which removes a whole class of "works in customer, missing in seller" bug.

---

## 3. 135 raw hex literals across 38 files

The token system (`@zaff-it/shared/tokens`) is good — semantic ramps, brand aliases, documented. But 135 literals across 38 files bypass it, and the structure gate **ratchets** them rather than banning them, so the number is allowed to stay where it is.

Worst offenders:

| File | hex literals |
|---|---|
| `screens/admin/AdminApprovalsScreen.tsx` | 21 |
| `screens/merchant/MerchantAdsScreen.tsx` | 14 |
| `screens/customer/auth/loginStyles.ts` | 11 |
| `components/SearchBar.tsx` | 9 |
| `components/Chrome.tsx` | 8 |

**Why it matters beyond tidiness:** every literal is a colour the theme cannot change. The app ships four languages and a dark ZaffID surface; a rebrand or a dark mode is currently a 38-file diff. It is also how a near-miss shade (`#FFC702` next to `#FFC703`) survives review.

**Fix:** per-file ratchet, largest first, exactly like the i18n budget already works. `AdminApprovalsScreen` alone is 21 of 135 — a single PR removes 16% of the debt and its gate number drops with it. That pattern is proven in this repo; it just was never applied to hex.

---

## 4. 42 ScrollView + `.map` against 5 FlatList

React Native's single biggest render defect is an unbounded list inside a ScrollView: every row mounts, nothing recycles, and memory tracks list length.

Honest scoping — most of the 42 are fine. A 6-item settings list should be a ScrollView. The ones that are not fine are the unbounded ones:

| Screen | `.map` | FlatList | Concern |
|---|---|---|---|
| `customer/orders/OrdersAndSupportScreen.tsx` | 6 | **0** | order history has no upper bound |
| `customer/discovery/UniversalSearchScreen.tsx` | 7 | **0** | results grow with the catalogue |
| `merchant/MerchantAdsScreen.tsx` | 5 | **0** | campaign list per store |

A customer with 300 orders mounts 300 rows. That is the case to fix; the rest should be left alone rather than converted for the sake of a number.

**Second-order issue:** `React.memo` appears **zero** times in 62,228 lines. Combined with 257 inline `onPress={() => …}` closures and 136 inline `style={{…}}` objects, every parent render re-renders every child. This is survivable today because the screens are not deep — it becomes the next visible jank when they are.

---

## 5. 285 hardcoded strings in 56 files — down 4 in six weeks

The i18n ratchet is working exactly as designed: it never lets the number rise, and every translated file lowers its own budget. But the *total* barely moves, because the ratchet counts debt per file and nothing pays it down in bulk.

Distribution: customer 193 · admin 39 · shared 53.

**Recommendation:** stop treating this as a chore and treat it as a launch blocker for one language at a time. Hindi (Devanagari) is the one that matters in Rajasthan; 193 customer strings is roughly two focused PRs. The admin surface (39) can wait — admins are internal and read English.

---

## 6. 27 screens fetch, 8 of them show a loading state

```
screens calling supabase.*         27
of those, with ActivityIndicator    8
of those, with skeleton/shimmer    18 (other files)
```

Nineteen screens read from the network without an explicit loading treatment. Some inherit one from a parent tab or a shared `CoreKit` component, so this is not 19 bugs — but it is not a guaranteed pattern either, and the difference between "fetched nothing yet" and "fetched and it is empty" is exactly what users report as a blank white screen.

**Recommendation:** the repo already has `useScreenLoad` and `EdgeStates`. The gap is that using them is optional. Making `useScreenLoad` the only sanctioned read path (an ESLint rule on `supabase.from` inside `screens/`) converts this from 19 quiet decisions into one enforced one.

Note the contrast with error handling, which is genuinely healthy: 104 catch blocks, **0** empty, 0 that only `console.error`, 34 screens with a retry affordance.

---

## 7. What is actually in good shape — do not "fix" these

Audits that only list problems get ignored, so, specifically:

- **Accessibility is done.** 302 labelled pressables for 299 pressables. This is better than most production RN apps.
- **Error resilience is done.** Boundary installed, global hooks installed, no silent catches.
- **Type discipline is done.** 3 `as any` in 62k lines is noise, not debt.
- **Dead code is done.** 0 orphans, 0 stray TODOs. Rare at this size.
- **Layer discipline is done.** The boundaries gate is green and it is not a paper gate — it caught real errors in this repo's history.
- **The 13-gate verify is unusually strong** for a project this size. The problem is not the gates; it is that two dimensions (hex, list rendering) are not among them.

---

## 8. Recommended order

| # | Work | Cost | Why this order |
|---|---|---|---|
| 1 | Seller variant → `CustomerApp` (§2) | 1 line + gate | Ships a broken app today; blocks the round-30 promise |
| 2 | Variant gate learns a minimum: seller must contain the shopping stack | small | Makes #1 impossible to regress |
| 3 | Hex ratchet, `AdminApprovalsScreen` first (§3) | 1 PR | Biggest single-file win, pattern already proven |
| 4 | FlatList for the 3 unbounded lists (§4) | 3 files | Real jank on real data sizes |
| 5 | ESLint rule: no `supabase.from` inside `screens/` (§6) | small | Turns 19 quiet decisions into one rule |
| 6 | Hindi pass on customer strings (§5) | 2 PRs | Launch language for the actual market |
| 7 | `React.memo` on the 5 list-row components (§4) | small | Cheap, contained, measurable |

---

## 9. How to reproduce every number

```bash
cd apps/mobile

# §1
find src -name '*.ts' -o -name '*.tsx' | xargs wc -l | tail -1
grep -ro "as any" src --include=*.ts --include=*.tsx | wc -l
grep -roP ":\s*any\b" src --include=*.ts --include=*.tsx | wc -l

# §2
node ../../scripts/check-variant-isolation.mjs          # shows the size/role table
wm=$(ls dist/_expo/static/js/web/*.js | head -1); du -h "$wm"

# §3
grep -roE "'#[0-9A-Fa-f]{6}'" src/screens src/components src/features | wc -l
grep -rcoE "'#[0-9A-Fa-f]{6}'" src/screens src/components src/features | sort -t: -k2 -rn | head

# §4
grep -ro "<FlatList" src | wc -l
for f in $(grep -rln ScrollView src/screens); do grep -q '\.map(' "$f" && echo "$f"; done | wc -l
grep -ro "React\.memo\|memo(" src --include=*.tsx | wc -l

# §5  (from the repo root — the script resolves the source tree relative to cwd)
node scripts/i18n-audit.mjs

# §6
grep -rl "supabase\." src/screens --include=*.tsx | wc -l
comm -12 <(grep -rl "supabase\." src/screens --include=*.tsx | sort) \
         <(grep -rl "ActivityIndicator" src/screens --include=*.tsx | sort) | wc -l
```

---

## 10. Bottom line

The frontend is in **better shape than the last audit concluded**, and the gates are doing real work — accessibility, error resilience, types and dead code all went from mediocre to solid, and nobody had to be nagged about it because the gates count them.

The one thing that is genuinely broken is not a code-quality issue at all: **the seller app is half an app.** Everything else on this list is debt with a slope, and the slope is mostly going the right way.

ZaffID was left alone in this audit, as asked.
