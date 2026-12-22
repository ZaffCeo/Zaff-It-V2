# Dead code: what was deleted and what was deliberately kept

**Date:** 2026-11-26 · **updated** same day (Phase A: A3, A4)
**Branch:** `arena/565f9ef2-zaff-it-v2`

---

## Phase A (A3/A4) — what changed in this file

### Deleted: the substitution policy control

Three radio options ("Call me", "Best substitute", "Refund item") in
`ProductDetailScreen`'s info panel. They persisted to local component state and
nothing else — no column in `orders` or `order_items`, no parameter on
`create_checkout_order`, no merchant-side action that could read them. A customer
could choose "Refund item" on every product and the choice reached nothing.

The panel now states the rule the backend **does** enforce: stock is checked inside
the pricing transaction, and a short item fails the order with
`Insufficient stock for <item> (available: N, requested: M)` rather than being
silently swapped or shrunk. Six dictionary keys per locale were deleted with the
control (`pdPolicyCallMe`, `pdPolicyCallMeSub`, `pdPolicyBestTitle`,
`pdPolicyBestSub`, `pdPolicyRefundTitle`, `pdPolicyRefundSub`), and one added
(`pdUnavailableNote`) — a net loss of 20 translated strings across four locales.

### Promoted out of `KNOWN_UNUSED`: `EdgeStates.tsx :: NoInternetState`

It is mounted now — `OfflineBanner` (above the customer stack) renders its new
`compact` form whenever `useNetworkStatus` says the OS is certain the device is
offline. Its entry came off the pinned list in `dead-exports.test.ts` in the same
commit, which is what the stale-entry half of that test demands.

While wiring it, one promise had to go: the component ended with a chip reading
"Delivery in 25–30 min in Makrana" — a hardcoded delivery promise, on the offline
screen, where the app cannot know store status, rider pool or traffic. Removed
rather than mounted. It is one of the occurrences audit §6.2 counted.

### Kept, with the reason now explicit: `AskZaffyBanner.tsx`

606 lines, exported, and imported by nothing. The live feed renders
`AskZaffyBreak` from `FeedSlots.tsx` instead — a smaller component whose copy comes
from the dictionary (`askZaffyTitle` / `askZaffySubtitle` / `askZaffyCta`), so it is
already translated in all four locales.

`AskZaffyBanner` is **not** the same design: it is the founder's original card with
the mascot art, three required PNG assets, and a reduce-motion resting frame. Its
own test file pins all of that. It is kept because deleting it is not a cleanup —
it is discarding a finished design and the test that specifies it, and the feed's
`askZaffy` slot is the obvious place it would land if the founder prefers the
richer card. `dead-exports.test.ts` does not flag it (its constants are used inside
the file and by the test), so nothing forces the decision.

**If you decide to use it:** replace the `AskZaffyBreak` call in
`FeedSlotView.tsx:140` with `<AskZaffyBanner onPress={onAskZaffy} />`. The slot,
the density rule and the once-only guarantee already exist; no other change is
needed.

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

## Found while auditing i18n (pass 27) — kept, not deleted

### `CategoryGrid`'s `RequestItCard` + `showRequestIt` / `onRequestIt`

`CategoryGrid` can render a special "Request-It" tile, but **no caller ever sets
`showRequestIt`** and nobody passes `onRequestIt`. The only two call sites
(`ShopByCategoryScreen`, `HomeHeader`) leave both off, and `HomeHeader` carries a
comment explaining why it should stay off:

> _"No Request-It card here. Home already has a dedicated Request-It door further
> down (the concierge card), and the tile would make the grid nine cards."_

So the tile is a **dormant code path**, not forgotten code: the grid keeps the
ability, and the product decision is to not use it yet. `ShopByCategoryScreen` may
want it later — its own comment says the tile "is the only door" on that screen.

**Why it is recorded:** it is the one place the i18n audit still reports a string
(`'Request-It'` in `categoryMeta.ts`). Translating it now would mean adding a
dictionary key for a tile nobody renders; deleting the tile would remove a
capability the grid documents. Neither is right while the path is dormant, so the
string stays and this note exists so the next person does not "fix" it blindly.

**If you decide to show the tile**, the change is three lines: pass `showRequestIt`,
pass `onRequestIt`, and add a `catRequestIt` dictionary key — the grid already
accepts a translated label through `t`.

### `DELIVERY_TIER_META`'s `title` / `badge` / `blurb`

Also found by the same audit. Those three fields are **never read**: the tier
panel in `ShopByCategoryScreen` takes its name, promise and badge from the
dictionary (`tierKwick`, `tierKwickBadge`, `tierKwickBlurb`, …). Only `id` and
`icon` are used, to pair the panel with the right tier.

So the English copy in `DELIVERY_TIER_META` is a **stale duplicate** of strings
that live, correctly translated, in all four dictionaries — not a missing
translation. It is left as-is because removing fields from a published constant is
a shape change, and the correct cleanup is a one-line PR that nobody needs to
hurry.

---

## Promoted out of the list

### `shared/ui/CoreKit.tsx :: SecondaryButton` and `:: PriceText`

Both were recorded as unused design-system surface "waiting for a screen to adopt
them". `shared/ui/index.ts` (structure pass 2) re-exports the whole kit, which
makes them part of a documented public API rather than forgotten code — so they
came off `KNOWN_UNUSED`. Nothing about the components changed; what changed is
that the kit now has one declared surface, and these two are on it.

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

## Accepted unused exports (pinned by a test)

A repeatable sweep of exported values — not types, not modules — found nine
symbols nothing imports. `apps/mobile/__tests__/dead-exports.test.ts` now pins
that list, so a _new_ unused export fails CI and has to be classified here. The
test also fails when an entry stops being unused, so this list cannot rot.

One sweep result was wrong and is worth remembering: `useIndicFonts` and
`configureDotLottieWasm` looked unused because the first version of the sweep
did not read `apps/mobile/App.tsx`, which imports and calls both. Anything the
app entry point uses is live; the test now includes it.

### Promoted out of the list

### `shared/ui/CoreKit.tsx :: SecondaryButton` and `:: PriceText`

Both were recorded as unused design-system surface "waiting for a screen to adopt
them". `shared/ui/index.ts` (structure pass 2) re-exports the whole kit, which
makes them part of a documented public API rather than forgotten code — so they
came off `KNOWN_UNUSED`. Nothing about the components changed; what changed is
that the kit now has one declared surface, and these two are on it.

## Kept: design-system surface

| Symbol                | Where                       | Why it stays                                                                                                                                                             |
| --------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SecondaryButton`     | `shared/ui/CoreKit.tsx`     | The outline counterpart to `PrimaryButton`, which is used everywhere. Screens currently hand-roll the outline button; deleting this would mean writing it a fourth time. |
| `PriceText`           | `shared/ui/CoreKit.tsx`     | Renders a price with a struck-through MRP — the pattern every product card and the PDP implement by hand today. Same reasoning.                                          |
| ~~`NoInternetState`~~ | `components/EdgeStates.tsx` | **Mounted in Phase A (A4)** via `OfflineBanner`; entry removed from `KNOWN_UNUSED`.                                                                                      |

These three are the only ones that are API rather than leftovers.

### Promoted out of the list

### `shared/ui/CoreKit.tsx :: SecondaryButton` and `:: PriceText`

Both were recorded as unused design-system surface "waiting for a screen to adopt
them". `shared/ui/index.ts` (structure pass 2) re-exports the whole kit, which
makes them part of a documented public API rather than forgotten code — so they
came off `KNOWN_UNUSED`. Nothing about the components changed; what changed is
that the kit now has one declared surface, and these two are on it.

## Kept: documented, waiting on a product decision

| Symbol                  | Where                               | Why it stays                                                                                                                                                                                                                                         |
| ----------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_LOCK_STORAGE_KEY`  | `core/security/appLock.ts`          | The whole module is deliberately unwired (see above); this re-export is part of its surface for the screen that turns the lock on.                                                                                                                   |
| `WELCOME_TRANSITION_MS` | `components/welcomeOffersConfig.ts` | The slide duration for the welcome-offer carousel. The carousel animates, but the number is inlined at the call site; this is the constant that should have been used. Left as-is rather than re-plumbed during a refactor.                          |
| `FRESH_VOCABULARY`      | `features/fresh/freshArtIndex.ts`   | The full word list behind the Zaff Fresh counter, exported "for the legend and for tests". The explore hub ships the counter without the legend, so nothing imports it yet. Delete it or mount the legend; either is a product call, not a refactor. |

### Genuinely dead — delete on the next sweep of their file

| Symbol              | Where                                    | Why it is dead                                                                                                                                                                                                                                                   |
| ------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `revealBar`         | `core/navigation/useScrollVisibility.ts` | Force-shows the bottom bar when a modal opens. The modals added since own their own backdrop and never needed it.                                                                                                                                                |
| `isBannerRow`       | `features/home/homeRows.ts`              | A type guard for the banner row; `buildHomeRows` constructs the banner and its consumer switches on `row.kind` directly.                                                                                                                                         |

| `FRESH_VOCABULARY` | `features/fresh/freshArtIndex.ts` | An alias for `VOCABULARY` added in the Explore rewrite (`2471abb`) as the intended public name for the Fresh artwork vocabulary. Its consumer is the category deep-dive screen reading `VOCABULARY` directly. Kept so the intended name survives until that call site is switched over. |

### Added 2026-12-19 (pass 36): `SUPABASE_ANON_KEY`

Deleted, as this file said it should be. The client is already constructed with
the key, so the named export served no reader and made the credential easy to log;
`scripts/security-check.mjs` now fails on any `export … ANON_KEY` under `src`
(proved with a planted probe), so it cannot come back as a convenience.

### Added 2026-12-19 (pass 35): the orphan sweep

`no-orphans` in `.dependency-cruiser.cjs` used to be `severity: 'info'`, so four
modules nothing imports sat in the report where nobody reads them. The file that
was genuinely dead is gone, the three that are not dead are declared, and the rule
is now **blocking** — a new module that nothing imports fails CI instead of
appearing as a line of output.

| Symbol / module          | Where                    | Why it stays                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeOtpChannelLabel`  | `core/auth/otpAuth.ts`   | **Deleted.** It was the last export in the file, and the login caption it fed stopped being rendered when the channel became a fact rather than a choice. `scripts/security-check.mjs` used to read _that file_ for AUTH-1 (no demo OTP); it now scans every source file for `DEMO_OTP_ENABLED`, `generateDemoOtp`, `DEMO_LOGIN_*` and `EXPO_PUBLIC_DEMO_OTP`, which is the wider rule the old one was standing in for. |
| `indicFontAssets.web.ts` | `i18n/fonts/`            | Metro resolves it for the web platform; no file imports it by name and none should. Deleting it puts the 374 KB of Devanagari TTFs into the web bundle. Its native twin is imported normally.                                                                                                                                                                                                                           |
| `splitShares.ts`         | `features/payment/`      | The split-payment arithmetic, shelved with its UI ("abhi nahi banate"). Tested, and deleted together with `InfinityZSplitLoopSlider` if the spec is ever dropped — not one without the other.                                                                                                                                                                                                                           |
| `substitution.ts`        | `features/orders/logic/` | The substitution engine: it produces _offers_ with an exact price difference and never applies one, because the founder's rule is "never substitute without consent". Gated by the `orders.substitutions` flag and its kill switch, which is why no screen calls it yet.                                                                                                                                                |

### Added 2026-11-26 (app-wide sweep)

| Symbol                     | Where                                                       | Why it stays                                                                                                                                                                                                                          |
| -------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `InfinityZSplitLoopSlider` | `features/checkout/components/InfinityZSplitLoopSlider.tsx` | The split-payment UI was explicitly shelved ("abhi nahi banate"). Its arithmetic (`features/payment/splitShares.ts`) is tested, so the component is the presentation half of a decision already made — delete both together, not one. |
| `AnyUpiMark`               | `screens/customer/cart/upiAppMarks.tsx`                     | The generic "UPI app" glyph from before the four real per-app marks (GPay, PhonePe, Paytm, BHIM). Nothing renders it today; it is the fallback the fifth rail will need, and redrawing it is more work than keeping it.               |

Both were failing the dead-export ratchet as _unrecorded_ debt. Recording them is the
decision, not a way around the test: the list is where a deliberate keep is written down.
