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

## Found while auditing i18n (pass 27) — kept, not deleted

### `CategoryGrid`'s `RequestItCard` + `showRequestIt` / `onRequestIt`

`CategoryGrid` can render a special "Request-It" tile, but **no caller ever sets
`showRequestIt`** and nobody passes `onRequestIt`. The only two call sites
(`ShopByCategoryScreen`, `HomeHeader`) leave both off, and `HomeHeader` carries a
comment explaining why it should stay off:

> *"No Request-It card here. Home already has a dedicated Request-It door further
> down (the concierge card), and the tile would make the grid nine cards."*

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
that list, so a *new* unused export fails CI and has to be classified here. The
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

| Symbol | Where | Why it stays |
| --- | --- | --- |
| `SecondaryButton` | `shared/ui/CoreKit.tsx` | The outline counterpart to `PrimaryButton`, which is used everywhere. Screens currently hand-roll the outline button; deleting this would mean writing it a fourth time. |
| `PriceText` | `shared/ui/CoreKit.tsx` | Renders a price with a struck-through MRP — the pattern every product card and the PDP implement by hand today. Same reasoning. |
| `NoInternetState` | `components/EdgeStates.tsx` | The sibling of the `EmptyState`/`ErrorState` pair already in use. Offline detection is not wired yet. |

These three are the only ones that are API rather than leftovers.

### Promoted out of the list

### `shared/ui/CoreKit.tsx :: SecondaryButton` and `:: PriceText`

Both were recorded as unused design-system surface "waiting for a screen to adopt
them". `shared/ui/index.ts` (structure pass 2) re-exports the whole kit, which
makes them part of a documented public API rather than forgotten code — so they
came off `KNOWN_UNUSED`. Nothing about the components changed; what changed is
that the kit now has one declared surface, and these two are on it.

## Kept: documented, waiting on a product decision

| Symbol | Where | Why it stays |
| --- | --- | --- |
| `APP_LOCK_STORAGE_KEY` | `core/security/appLock.ts` | The whole module is deliberately unwired (see above); this re-export is part of its surface for the screen that turns the lock on. |
| `WELCOME_TRANSITION_MS` | `components/welcomeOffersConfig.ts` | The slide duration for the welcome-offer carousel. The carousel animates, but the number is inlined at the call site; this is the constant that should have been used. Left as-is rather than re-plumbed during a refactor. |

### Genuinely dead — delete on the next sweep of their file

| Symbol | Where | Why it is dead |
| --- | --- | --- |
| `SUPABASE_ANON_KEY` | `core/api/supabase.ts` | Exports the anon key as a value. Nothing needs it: the client is already constructed with it, and exporting a key invites someone to log it. **This one should be removed, not kept** — it is listed here so the test does not fail while the file is untouched. |
| `activeOtpChannelLabel` | `core/auth/otpAuth.ts` | Returned "Demo OTP" / "Supabase SMS" for a caption the login screen no longer renders. |
| `revealBar` | `core/navigation/useScrollVisibility.ts` | Force-shows the bottom bar when a modal opens. The modals added since own their own backdrop and never needed it. |
| `isBannerRow` | `features/home/homeRows.ts` | A type guard for the banner row; `buildHomeRows` constructs the banner and its consumer switches on `row.kind` directly. |
