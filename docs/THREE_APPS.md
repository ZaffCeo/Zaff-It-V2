# Three apps, one codebase

How ZAFF-IT ships a Customer app, a Seller app and a Rider app from one
repository, and why admin is not one of them.

> **What is still missing before either new app can ship** — measured against
> production on 2026-11-26 — is in
> [`SELLER_RIDER_APP_GAPS_2026-11-26.md`](SELLER_RIDER_APP_GAPS_2026-11-26.md).
> Scale options and the app-count decision are in
[`INFRA_SCALE_OPTIONS.md`](INFRA_SCALE_OPTIONS.md) and
[`APP_COUNT_DECISION.md`](APP_COUNT_DECISION.md).
Short version: the packaging below is done; production is missing migrations
> 089/091/092 (rider accept → pickup) and 095–097 (seller product photos), there
> is no Expo project for either new app yet, and the seller APK still cannot shop
> (§5 of that document is a product decision, not a patch).

## What ships

| App | Where it goes | Package id | Role |
|---|---|---|---|
| **ZAFF-IT** (customer) | Play Store | `com.zafftechnology.zaffit.customer` | shoppers |
| **ZAFF-IT Seller** | Play Store | `com.zafftechnology.zaffit.seller` | shop owners (merchants) |
| **ZAFF-IT Rider** | sideload / direct APK | `com.zafftechnology.zaffit.rider` | delivery partners |
| **admin console** | the web app | — | ZAFF staff |
| **customer web** | PWA, installable | — | shoppers on a browser |

Rider is an APK rather than a Play listing on purpose: there are a handful of
riders in Makrana, they are onboarded by us, and the app is three screens. A Play
review cycle for a 1,800-line app would cost more than it protects. Customer and
Seller go to Play because they are the two public-facing products.

Admin is **not** an app. It is the existing web console served by the Cloudflare
Worker, and it stays there until `apps/admin` exists (see *The admin exception*).

## The rule

> A customer's APK does not contain the merchant, rider or admin screens —
> **absent, not hidden**.

A runtime check (`if (role === 'admin')`) hides code. The code is still there to
read, a mistake in the check exposes it, and it doubles the download. A
build-time variant removes it.

## How it works

The variant is chosen by **module path**, not by a value:

```
APP_VARIANT=customer npm run build:android
        │
        ▼
metro.config.js  ──►  resolve('variant-root')  ──►  src/variants/customer/index.ts
                                                          │
                                                          └─► src/navigation/CustomerApp
```

- `metro.config.js` maps the bare specifier `variant-root` to
  `src/variants/<APP_VARIANT>/index.<ts|tsx>` before resolution.
- `App.tsx` imports `variant-root` and nothing else from the navigator tree.
- Each `src/variants/<v>/index.ts` re-exports exactly one navigator.
- An unknown `APP_VARIANT` **throws** — a typo fails the build in the first
  second instead of producing a customer APK under the seller's package name.

### This used to be wrong, and the wrong version looked fine

The first implementation imported all three roots and selected between them:

```tsx
// WRONG — this shipped all three trees
{APP_VARIANT === 'seller' ? <SellerApp /> : APP_VARIANT === 'rider' ? <RiderApp /> : <CustomerApp />}
```

It reads like a build-time switch, and the bundler does fold the branch — but it
folds it *after* resolving imports. A probe of the built customer Hermes bundle
found `RiderDeliveryOtpScreen`, `MerchantDashboardScreen` and the deposit reason
codes inside it: 3 of 3 foreign-role markers present. The bundle built,
typechecked and rendered perfectly.

Hence the gate below. A source review cannot see this; only the artifact can.

## The gate

```bash
npm run variant:isolation         # build all three APKs' JS and check them
npm run variant:isolation:fast    # reuse the last build
```

`scripts/check-variant-isolation.mjs` exports each variant for Android and greps
the **Hermes bytecode** for markers that exist only in one role's screens (UI
copy and screen identifiers, not symbols — symbols get minified away, copy does
not). A variant that contains a foreign role's screens fails with the role named.

It is wired into `npm run verify` as the `variants` gate (gate 13) and into
`apps/mobile/__tests__/variant-isolation.test.ts` as fast structural tests. Both
were verified to fail on an injected leak before being trusted.

Current state:

```
variant   size    present                  verdict
customer  10.0 MB customer                 ok
seller    6.5 MB  merchant, customer       ok
rider     6.5 MB  rider, customer          ok
```

`seller` contains `customer` because `LoginOtpScreen` lives under
`screens/customer/auth` and all three apps sign in through it, and the seller
app renders customer-facing copy in shared UI. What must never appear is another
role's *console*. `admin` appears in none of them.

### The `ok` in that table was wrong (found in the 2026-11-26 audit)

The gate checks what must **not** ship. It has no notion of what must. So
`merchant, customer  ok` only ever meant "no foreign console leaked" — it did
not mean the seller app works.

Measured on the actual seller bundle:

| Marker | seller | customer |
|---|---|---|
| `StoreDetail` | **0** | 5 |
| `CartCheckout` | **0** | 2 |
| `CategoryDeepDive` | **0** | 6 |
| `UniversalSearch` | **0** | 5 |
| `ProductDetail` | **0** | 8 |

`src/navigation/SellerApp.tsx` registers `LoginOtp` and one tab navigator with
six merchant screens (`MerchantDashboard`, `MerchantOrders`, `MerchantCatalog`,
`MerchantKhata`, `MerchantAds`, `MerchantStore`). There is no store, no product,
no cart, no checkout, no search.

That contradicts the round-30 requirement directly: *a seller keeps browsing and
buying from other stores while running his shop.* A shop owner who installs the
seller APK today cannot buy anything.

The `customer` markers in the seller bundle come from `LoginOtpScreen` and
shared copy, not from a shopping stack — which is exactly why a substring probe
of the bundle said `customer ✓` while the app was missing every shopping screen.

**Fix:** point `src/variants/seller/index.ts` at `CustomerApp`. The Business tab
already exists there (round 31, conditional on the merchant role), so the seller
APK becomes the full customer app that grows a Business tab — one line, and the
round-30 promise is kept. See `FRONTEND_AUDIT_2026-11-26.md` §2.

## The admin exception

`src/variants/web/index.tsx` is the one variant that is deliberately multi-role.
It selects a root by signed-in role at runtime, which is acceptable there for a
reason recorded in that file: there is nothing to remove from a bundle served to
browsers, and every admin read and write is gated by `is_admin()` in Postgres
(probed: an anonymous caller gets `Admin access required`, and 0 admin functions
are ungated). When `apps/admin` ships, that file is deleted and web becomes
customer-only.

This is a recorded intentional exception, which the boundary policy requires
(step 8) rather than permits silently.

## Build commands

```bash
# Android (EAS profiles set APP_VARIANT themselves — you cannot pick the wrong one)
eas build --platform android --profile customer-preview
eas build --platform android --profile seller-production
eas build --platform android --profile rider-production   # APK, not AAB

# Web (Cloudflare Worker serves apps/mobile/dist)
npm run build

# Verify everything
npm run verify
```

EAS profiles are in `apps/mobile/eas.json`:

| Profile | Output | Variant |
|---|---|---|
| `customer-preview` | APK | customer |
| `seller-preview` | APK | seller |
| `rider-preview` | APK | rider |
| `customer-production` | AAB (Play) | customer |
| `seller-production` | AAB (Play) | seller |
| `rider-production` | APK (sideload) | rider |
| `development` | APK, dev client | customer |

Each profile sets `APP_VARIANT` in its own `env`, so the variant is a property of
the profile, not of whoever runs the command.

## Version codes

`versionCode` bases keep the three apps from colliding in a Play account or on a
tester's phone:

| Variant | Base | Next build |
|---|---|---|
| customer | 1,000,000 | 1,000,001 |
| seller | 2,000,000 | 2,000,001 |
| rider | 3,000,000 | 3,000,001 |

`APP_VERSION_CODE` overrides the computed value; `autoIncrement` is on for the
two Play profiles. The bases are spaced by a million so no variant can ever
exhaust its range into another's.

## OTA updates

`expo-updates` is installed and each variant has its own runtime channel
(`runtimeVersion: { policy: 'appVersion' }`), so an OTA reaches only clients whose
native shell is compatible. JS fixes ship without a Play review; a change to
native modules still needs a new build, which is what `appVersion` enforces.

## iOS

Not built yet, and nothing here blocks it: the variants are platform-agnostic
(`app.config.ts` sets `ios.bundleIdentifier` from the same id), and the only
Android-specific config is the rider's background-location permission, which has
an iOS counterpart (`UIBackgroundModes: ['location']`) already declared.

## Files

| Path | Role |
|---|---|
| `apps/mobile/app.config.ts` | identity per variant: name, package id, versionCode, permissions |
| `apps/mobile/app.json` | everything that does **not** vary (plugins, build properties) |
| `apps/mobile/metro.config.js` | resolves `variant-root` per `APP_VARIANT` |
| `apps/mobile/src/core/config/variant.ts` | the constant, the labels, the throw |
| `apps/mobile/src/variants/<v>/index.ts` | the only file that names a variant root (APKs) |
| `apps/mobile/src/variants/web/index.tsx` | the multi-role web root |
| `apps/mobile/eas.json` | one profile per variant |
| `scripts/check-variant-isolation.mjs` | the bundle gate |
| `apps/mobile/__tests__/variant-isolation.test.ts` | the structural tests |
