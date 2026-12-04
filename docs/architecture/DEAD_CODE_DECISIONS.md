# Dead code: what was deleted and what was deliberately kept

**Date:** 2026-11-26
**Branch:** `arena/565f9ef2-zaff-it-v2`

A reference-count sweep of `apps/mobile/src` found three modules with **zero
imports**. "Zero imports" does not mean "delete" — two of the three are a
deliberate down-payment on work that has not shipped yet. This file records the
reasoning so the next sweep does not relitigate it, and so nobody deletes the
two kept modules thinking they were forgotten.

## Deleted

### `core/navigation/components/ZaffBarGlass.tsx` (131 lines)

A `BlurView` + 26% white tint clipped to the tab bar's notch path. It was the
grey band the founder kept seeing across the top of the dock: it blurred the
product cards behind the bar and then washed them with white, so a product's
cream ground came through blue-grey. Against the bar's flat cream fill it read
as a second, dirtier surface — the dock looked doubled.

The bar does **not** want a blur now: the reference is a flat cream petal with a
feathered top edge, nothing behind it. So this is not "unused, might come back" —
it is **superseded by a design decision**, and keeping the file invites someone
to wire it up again and re-introduce the exact defect. The reasoning lives on in
the two comments in `ZaffTabBar.tsx` where the component used to render.

## Kept

### `core/security/appLock.ts` (103 lines)

Optional biometric app lock. Unwired **on purpose**, and the module says so at
the top: shipping the policy module first keeps that change reviewable, and "lock
the whole app on resume" is a UX decision that needs a real device in hand. It is
OFF by default, fails open on the lock and fails closed on the data, and the
session token protection it depends on is already in place. Documented in
`docs/security/APP_LOCK.md`. **Wiring it up is a product decision, not a cleanup
task.**

### `screens/merchant/MerchantDashboardScreen.tsx` (852 lines)

The merchant panel: catalogue, pricing, order queue, settlement. No route
reaches it yet, but the merchant role is live in the schema (merchants have
rows, RLS policies and a dashboard RPC) and the screen is the customer-side
counterpart of a backend that already exists. Deleting it would mean rewriting
852 lines of already-Hindi-translated UI; the remaining work is a route and a
role gate, not the screen.
