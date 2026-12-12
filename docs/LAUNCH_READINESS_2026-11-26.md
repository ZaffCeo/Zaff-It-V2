# Launch readiness — customer-facing, 2026-11-26

Verdict first: **not ready to put in a customer's hands today**, and the reasons are
small, specific and mostly not about code quality. Everything below was read from
the repository at `647a8d9`; nothing is inferred from optimism.

## What is genuinely solid

- **374 tests** (974 node assertions + 77 component) and 12 structural guards, all
  green, all blocking in CI.
- **Money paths are server-side**: prices, fees, stock and totals come from
  `cart-preview` / `checkout-create-order`; the client never computes a payable.
- **RLS + grant hygiene + idempotent checkout** are enforced by the SQL tamper
  suites against a disposable Postgres 16, every PR.
- **Four languages** with an English-in-Hindi smoke test that fails the build.
- **Honest empty states and error copy** across the feed, cart and orders.

## P0 — blocks a real customer (fix before launch)

| #   | Blocker                                                                                                                                              | Evidence                                          | Work                                                               |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | **Login needs a real OTP channel.** Demo OTP is fail-closed and production deliberately omits it; no SMS provider is wired.                          | `apps/mobile/.env.example` header; `__DEV__` gate | Pick MSG91/Firebase, wire `send-sms-hook`, test one real number    |
| 2   | **Online payment is off.** `EXPO_PUBLIC_RAZORPAY_KEY_ID` is intentionally unset in production, so checkout refuses rather than takes a fake payment. | `.env.production` comment                         | Razorpay KYC → live key → rebuild                                  |
| 3   | **The installed app is stale.** `main` has months of work; the APK on a phone does not.                                                              | —                                                 | One EAS build per release candidate, version bumped                |
| 4   | **Crash visibility is zero.** No Sentry; a release crash is invisible.                                                                               | ecosystem audit                                   | `@sentry/react-native` behind an env flag, `beforeSend` strips PII |

## P1 — blocks the promise we are making

| #   | Item                                                                                                                                              | Status                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 5   | **One basket, several shops.** The planner and `checkout_groups` exist; the cart is still one-store and the "another store" dialog still appears. | wiring: cart state → `cart-preview` → group checkout |
| 6   | **Banner art for every category.** Only Fruits & Veggies has a creative; welcome banners still carry baked English.                               | founder art                                          |
| 7   | **SMS/notification template check on a real device** (OTP, order placed, out for delivery).                                                       | manual pass                                          |

## P2 — makes it feel finished

- Price per unit (₹/100g, ₹/L) — the single biggest trust gap in a local grocery app.
- Free-delivery progress nudge, Recently viewed, named rails that need sales data
  (`docs/HOME_RAILS_PLAN.md`).
- Centre tab = Zaff; Account into the header.
- Services depth in Explore (gated on operations, per the founder).

## What shipped today toward this

`under99()` and `dailyEssentials()` — the two named rails that can be built
truthfully from already-loaded products, with six node tests. They are pure
functions; the header wiring is the next small PR, because `HomeHeader.tsx` sits at
zero line slack and that budget has to be raised in the same commit as the rows.

## The honest sequencing

1. OTP + payments + crash reporting (P0 1, 2, 4) — a week of wiring, no redesign.
2. Multi-store cart wiring (5) — the promise the founder cares most about.
3. One EAS release build, tested on a low-end Android, in Makrana.
4. Then the P2 polish, with real customers on the current build.
