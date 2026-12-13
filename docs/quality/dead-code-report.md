# Dead-code report — knip 5

Tool installed: `knip@5` (dev dependency) with `knip.json` at the repo root.
Run with `npm run deadcode:report`.

**Why v5 and not v6:** knip 6 parses with `oxc-parser`, which fails in this environment
with `RangeError: Array buffer allocation failed`. That is a tooling incompatibility, not a
code problem, and it is recorded here so nobody spends an afternoon on it.

## The numbers

```
33 unused files
294 unused exports / types / dependencies
```

## Read the numbers before acting on them

**Most of the 33 are false positives, and the reason is architectural.** This app has three
runtime variants (customer, seller, rider) selected by `metro.config.js` through the
`variant-root` module specifier, plus screens mounted through dynamic imports and
`React.lazy`. knip builds a static graph, so anything reached that way looks dead:

| Pattern             | Example                                                                                       | knip sees |
| ------------------- | --------------------------------------------------------------------------------------------- | --------- |
| Variant roots       | `src/variants/seller/index.ts`, `variants/rider/index.ts`                                     | unused    |
| Whole role surfaces | every file in `screens/admin`, `screens/rider`, `navigation/RiderApp`, `navigation/SellerApp` | unused    |
| `React.lazy` splits | `features/rider/components/LiveRouteMap.tsx` (imported lazily in `RiderTasksScreen:32`)       | unused    |
| Platform files      | `LocalLottie.web.tsx`, `indicFontAssets.web.ts` (resolved by extension)                       | unused    |

**Deleting any of those would delete the seller app, the rider app or the admin HQ.** This
document exists so that the next person does not do it.

## Genuinely unreferenced (verified by grep, not by knip)

| File                       | Finding                                                                                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/security/appLock.ts` | **An app-lock feature that was never wired.** Nothing imports it. Either it becomes a real feature (biometric/PIN lock, a genuine security win for a payments app) or it goes. Not deleted here: deleting a security module without a decision is worse than leaving it |
| `core/auth/otpAuth.ts`     | Superseded — auth now goes through `supabase.auth` from the login screens                                                                                                                                                                                               |

Both are flagged for a decision, not silently removed. That is the difference between a
report and a cleanup.

## What knip is good for in this repo

Not deletion — **exports**. The 294 export findings are mostly internal aliases
(`formatPaise` re-exported as `formatRupees`, `THEME` as `APP_THEME`, `escapeHtml` as
`escHtml`), which are cheap to confirm and cheap to remove one at a time when that file is
next touched.

So the honest status: **installed, runnable, non-blocking, and mainly a rename-detector
until the variant/nav wiring is modelled in `knip.json`.**
