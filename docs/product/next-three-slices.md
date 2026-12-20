# The next three slices — and the eleven I would not build

Fourteen items came in. Nine of them are already shipped, wrong for this stack, or a
convenience the codebase deliberately does not have; three are worth building now; two
belong a month out. This file is the decision, the evidence for it, and a spec + code
plan for the three.

Everything here was checked against the code, not against the pitch: every "already
there" below names the file and line it is already in.

---

## 1. The list, judged

| #   | Item                                     | Verdict                                       | Evidence                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1 | 45-second "Forgot Something?" add-on     | **Half-built already — do not add the timer** | `ForgotRail` is a live cross-sell rail on checkout: `apps/mobile/src/screens/customer/cart/ForgotRail.tsx`, mounted at `CartCheckoutScreen.tsx:734`. Adding items _after_ the order is placed means mutating a signed total and re-tokenising a payment. The rail already catches the intent at the only moment the price is still fixed. |
| 1.2 | WhatsApp "Ghar ka Cart" link             | **Right idea, wrong cost estimate — month 2** | `carts`/`cart_items` are RLS'd to `user_id = auth.uid()`. A share link means anonymous writers, so it needs a `cart_token` model, new RLS, and abuse limits. That is not "a simple Worker/D1 cart"; it is an auth change to the most money-adjacent table we have.                                                                        |
| 1.3 | Wrong-address soft nudge                 | **Build now — Slice A**                       | `addresses` has `lat`/`lng`; `expo-location` is already a dependency (`useNearbyOrigin.ts:18`, `useSavedAddresses.ts:37`). Pure client maths, no schema.                                                                                                                                                                                  |
| 1.4 | Kachcha / Theek / Pakka produce chips    | **Month 2**                                   | Nothing exists: no `produce_note`, no ripeness anywhere. Needs a column, a vendor ticket line, and per-item catalogue curation first.                                                                                                                                                                                                     |
| 1.5 | After-hours 7–9 AM morning slot          | **Copy today, slot later**                    | `StorePausedCard.tsx` and the 06:00–21:00 zone guard (024) already handle closed shops. A _scheduled_ morning slot needs order-scheduling columns and a dispatch change — not a copy tweak.                                                                                                                                               |
| 2.1 | Strict ₹0 default tip                    | **Already true — nothing to build**           | `RatingTipScreen.tsx:71` — `useState(0)`. There is no checkout tip prompt at all, so nobody is opted into anything. Keep it with a test.                                                                                                                                                                                                  |
| 2.2 | UPI Lite-first + calm error copy         | **Build now — Slice B**                       | Real gap: `RazorpayCheckoutScreen.tsx:113` sets a fixed English string regardless of why the bank said no.                                                                                                                                                                                                                                |
| 2.3 | Playful Zaffy only on happy screens      | **Fold into Slice B**                         | Not a project; it is a copy audit of the failure/refund surfaces, and Slice B touches the worst of them.                                                                                                                                                                                                                                  |
| 2.4 | Snap Parchi privacy line                 | **Build now — Slice C**                       | The photo is _already_ never persisted: `useParchi.ts:144` reads base64 in memory, sends it to `parchi-ocr`, and `supabase/functions/parchi-ocr/index.ts` contains no storage, insert or log call. The work is one honest sentence — plus disclosing the processor.                                                                       |
| 2.5 | Honest free-delivery nudge               | **Already honest**                            | `core/cart/pill/pillCopy.ts:45` — "Add ₹40 for free delivery"; suggestions come from `forgotItems`, not candy.                                                                                                                                                                                                                            |
| 3.1 | Play Store "Feb 15, 2027 / R8 ≥25% DEX"  | **Deadline real, numbers wrong**              | See §2.                                                                                                                                                                                                                                                                                                                                   |
| 3.2 | Razorpay Route refund safety             | **Not applicable yet**                        | No `transfers`/Route call exists in any edge function; refunds go through `razorpay-create-refund`.                                                                                                                                                                                                                                       |
| 3.3 | D1 / Durable Objects for cart and orders | **Reject**                                    | See §2.                                                                                                                                                                                                                                                                                                                                   |
| 3.4 | Mini-packs + ReUse 3-photo rule          | **Split: one is data, one is an hour**        | ReUse already has `condition` + `image_paths` (`ReUseScreen.tsx:87`) and a condition pill (`:338`). The _rule_ (front/back/flaw mandatory) is a small validation change. ₹30/₹50 packs are catalogue rows, not code.                                                                                                                      |

---

## 2. Three corrections that save money

**The Play Store date is wrong, and the real ones are two different problems.**
There is no "Feb 15, 2027" and no "R8 shrinking with ≥25% DEX coverage" — that metric does
not exist. What is actually scheduled:

- **31 August 2026 (already past)** — new apps and updates must target API 36. We do:
  `app.config.ts:228` and `app.json:16` both say `targetSdkVersion: 36`. Nothing to do.
- **1 February 2027** — updates whose native libraries are not 16 KB-page aligned cannot be
  released. This is the real February deadline, and it is about `lib*.so` alignment, not R8.
- **February 2027** — Google's app-quality programme starts enforcing thresholds for
  _memory (Anonymous RSS + Swap), bitmap memory and DEX optimisation_; missing them means
  reduced visibility and publishing capability. This is the honest version of "P90 memory
  budget", and it is a measurement task, not a gradle flag.
- **August 2027** — API 37. **April 2027** — Zero-Tap sign-in / restore credentials.

So the one-day audit is worth doing, but it audits _page alignment on our native libs and
a memory baseline on a cheap Android device_, not a number someone invented.

**Route's refund order is right and irrelevant today.** "Reverse the transfer, then refund
the payment, and match on `event.account_id`" is correct guidance for Razorpay Route. We do
not use Route: no edge function references transfers, so every refund is a plain payment
refund. Keep it as the first line of the checklist for the day split payouts are adopted —
which is also the day `seller_payouts` (145) finally gets a provider.

**D1 and KV are the wrong tool, and the reason is the codebase.** Carts and orders already
live in Postgres with RLS and server-side pricing (`compute_checkout_pricing`, `cart-preview`);
stock is held by `inventory_reservations` with expiry and drift checks (121). Putting cart
state in D1 or KV would create a second source of truth for the exact rows money is computed
from, and KV is eventually consistent — the advice against KV is right, and the fix is "do
not add a second store", not "add D1".

---

## 3. Slice A — Wrong-address soft nudge

**Why this one first.** Wrong addresses are the most expensive mistake in grocery: a rider
arrives at the shop when the customer meant home, the order is refused, and we eat the
delivery plus a refund plus a support ticket. The data to prevent it is already in the row.

### UI spec

Placement: directly above the pay button, inside `CheckoutFooter`'s column, **under** the
address card and **above** the total. Never a modal, never blocking.

States (exactly one is visible at a time, and only when the condition holds):

| Condition                                       | UI                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| no location permission, or no saved `lat`/`lng` | nothing at all — silence is the default                                                    |
| distance ≤ 300 m                                | nothing                                                                                    |
| distance > 300 m                                | soft bar, `warning` tint (`BRAND_COLORS.goldenYellow` at 12% fill), one line + two actions |
| distance > 5 km                                 | same bar, sentence changes: it is very likely the wrong place                              |

Copy (en / hi-Latn / hi — `mwr` inherits en):

- Title, >300 m: `"You're about 1.2 km from this address"` / `"Aap is address se ~1.2 km door hain"` / `"आप इस पते से लगभग 1.2 किमी दूर हैं"`
- Title, >5 km: `"This looks like a different place"` / `"Yeh koi doosri jagah lagti hai"` / `"यह कोई दूसरी जगह लगती है"`
- Action 1: the address labels the customer already saved, as chips — `Ghar`, `Dukaan`, … (only if they have more than one)
- Action 2: `"It's correct, continue"` — a plain text button, not a checkbox
- Dismiss: tapping anywhere on the bar hides it for this checkout session only

What it must never do: block payment, change the address silently, or appear on every
checkout. It is a nudge, so a customer who ignores it pays in one tap, exactly as today.

### Code plan

1. `apps/mobile/src/features/address/distance.ts` — pure `distanceMeters(a, b)` (haversine,
   integers, no dependency). Unit-tested: same point = 0, one degree of latitude ≈ 111_195 m,
   antimeridian and pole cases return finite numbers.
2. `apps/mobile/src/features/address/useOriginDrift.ts` — takes the selected address and
   returns `{ state: 'unknown' | 'near' | 'far' | 'wrong-place', metres }`. One
   `Location.getCurrentPositionAsync({ accuracy: Balanced })` on checkout mount, wrapped in
   a 3-second timeout; any denial, timeout or error resolves to `'unknown'` (no UI).
3. `AddressDriftBar.tsx` in `screens/customer/cart/` — presentational only, like `AddressCard`
   and `ForgotRail`; props: `tone`, `metres`, `alternatives`, `onPick`, `onDismiss`.
   `CartCheckoutScreen` stays under its line budget by mounting it, not by growing.
4. Strings through `t`, in the 199 catalogue: `checkout.drift.far`, `checkout.drift.wrongPlace`,
   `checkout.drift.correct`, with `{km}` as the only interpolation. No JSX literals (budget 0).
5. Tests: a `distance.test.ts` for the maths, plus a component test that renders the bar at
   301 m and 5_001 m and asserts the exact strings, and one that renders nothing at 250 m.

**Rollback:** delete the mount line in `CartCheckoutScreen`; the hook and bar are additive and
unreferenced. No schema, no RPC, nothing to migrate.

---

## 4. Slice B — Calm payment errors (and UPI limits by name)

**Status: built.** `core/errors/paymentErrors.ts`, both checkout surfaces, both
dictionaries' worth of copy and eleven classifier tests. What follows is the spec as it
shipped, with the two places the plan was wrong called out.

**Why.** Every bank refusal became one sentence, and that sentence blamed the customer:
_"Payment failed — the order is saved, retry from Orders."_ Two of the most common Indian
failure modes are not failures at all — a UPI per-day limit and a new account's ₹5,000/24h
cap. Telling someone their payment failed when their bank simply said "not today" is how a
cart is abandoned at the last step.

### UI spec

Same surface as now (`RazorpayCheckoutScreen`, where the icon and heading already are).
What changes is the _sub-line_ and the one action under it.

| Detected                          | Heading (`paymentFailedTitle` unless noted) | Sub-line                                                                                                                      | Primary action       |
| --------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| UPI daily / per-transaction limit | `Payment didn't go through`                 | `Your bank may have hit today's UPI limit. Nothing was charged — a card or netbanking will go through right now.`             | `Try another method` |
| insufficient funds                | `Payment didn't go through`                 | `The bank said the balance is short. Nothing was charged — another account or a card will work.`                              | `Try another method` |
| customer dismissed the sheet      | `Payment window closed` (existing key)      | `Nothing was charged. Your order is saved, so pay whenever you are ready.`                                                    | `Pay again`          |
| network / timeout                 | `We couldn't confirm the payment`           | `Nothing is charged twice — we check with the bank before asking again. The order status updates as soon as it is confirmed.` | `Check status`       |
| anything else                     | `Payment didn't go through`                 | `Nothing was charged. Your order is saved — retry the payment from Orders, and its status updates once the bank confirms.`    | `Try again`          |

Rules, all enforced by tests: never the bare word "failed" as a heading; never a joke on
this screen (Zaffy stays on the empty cart and the confirmation); always say whether money
moved. When the primary action is `Check status`, the "View order" button is hidden — it
would be the same tap twice.

### Two corrections to the plan

**"Pay cash on delivery" cannot be offered here, and the plan was wrong to promise it.**
The order already exists when this screen appears, with a Razorpay payment row attached, and
nothing in the schema can switch an existing order to COD — there is no
`switch_payment_method` RPC anywhere in `infrastructure/database` or `supabase/functions`.
Promising it would be a button that cannot work. The honest fix is one step out: "Try another
method" reopens checkout, where Razorpay's own sheet lets the customer pick a card, and that
works today. Making COD switchable is a real follow-up — it needs a migration and a money
path — not a copy change.

**`provider_failed` alone could not tell a limit from a decline.** The verifier reduced
Razorpay's answer to a `reason` and dropped `error.description` on the floor, so the client
had to guess. `razorpay-verify-payment` now returns the bank's own `provider_error_code` and
`provider_error_description` (bounded to 64/200 chars — an unbounded provider string is a
log-injection surface, not a message), and `payments.ts` carries them through.

### What was built

1. `apps/mobile/src/core/errors/paymentErrors.ts` — pure.
   `describePaymentError({ stage, code, reason, description }) → { kind, primary }` where
   `kind ∈ 'upi_limit' | 'insufficient' | 'cancelled' | 'unconfirmed' | 'unknown'` and
   `primary ∈ 'retry' | 'status'`; `paymentErrorCopy(info, t) → { title, body, primaryLabel }`
   with an exhaustive switch, so a new kind cannot compile without deciding what it says.
   Ordered matching, first match wins. No network, no React, no clock.
   It lives under `core/errors/` rather than `core/api/` because it is the same concern as
   `userFacingErrors.ts` — and because `core/api/` is at its eight-file ceiling.
2. `RazorpayCheckoutScreen.tsx` — `setFailureText` is gone; the screen holds a
   `PaymentErrorInfo | null` and renders the copy. The `payment.failed` bridge in the WebView
   now posts `code` and `reason` alongside `description`.
3. `integrations/razorpay/checkout.ts` + `placeOrderFlow.ts` — the **web popup** path
   (`Platform.OS === 'web'`) had the same hardcoded English strings. It now uses the same
   classifier, so a browser and an Android device explain the same refusal the same way.
4. Strings — eight new dictionary keys (`payUnconfirmedTitle`, five bodies, three action
   labels) in all four locales; `paymentFailedTitle`'s English value becomes "Payment didn't
   go through" (the three other languages already said that); `paymentSavedBody` becomes the
   "we do not know why" body and leads with the money fact.
5. `apps/mobile/__tests__/payment-errors.test.ts` — eleven real Razorpay descriptions, a case
   per rule, the money-honesty assertion in all four languages, and a no-state check.

**Rollback:** the classifier is additive. Restoring the two `setFailureText` calls in the
screen and the four `setErrorMsg` strings in `placeOrderFlow.ts` returns today's behaviour
exactly; the dictionary keys can stay.

## 5. Slice C — The Parchi photo line (and telling the truth about the processor)

**Why so cheap.** The photo is never stored — so the promise is already kept, and the only
thing missing is saying so. That is rare enough to do immediately.

### UI spec

One line, under the Parchi preview, in 11 pt muted — not a badge, not an icon, not a banner:
`"The photo is used to read your list and is not saved."` /
`"Photo sirf list padhne ke liye — save nahi hoti."` /
`"फ़ोटो सिर्फ़ लिस्ट पढ़ने के लिए है — सेव नहीं होती।"`

It appears only after a photo has been chosen and disappears when the sheet closes, because a
privacy note on a screen with no photo is noise.

### Code plan

1. Copy in the 199 catalogue under `parchi.photoPrivacy`; render from `useParchi`'s
   `phase === 'reading' | 'matched'` state, not a local boolean.
2. `PARCHI_PRIVACY.md` (or the section in `docs/`) states the two facts a DPDP notice needs:
   the image is processed by **Gemini** (Google) as a sub-processor, and it is not written to
   storage, logs or the database. This is a legally load-bearing sentence, so it lives in the
   privacy policy text too — not only in the app.
3. A test that guards the claim: `parchi-ocr` source is grepped for `.storage`, `.from(`,
   `insert`, `console.log` — zero hits, or the test fails and the line must change. The copy
   is only allowed to stay if the code keeps making it true.

**Rollback:** delete one line of copy.

---

## 6. What I would do the week after

1. **ReUse 3-photo rule** (an hour): require `image_paths` to hold front/back/flaw before a
   listing publishes, and keep the existing condition pill mandatory. Pure validation on an
   insert path that already carries the array.
2. **Memory + page-alignment audit** (a day, per §2) — because February 2027 is the one
   deadline with a real consequence and no workaround.
3. **Ghar ka Cart**, month 2, in Postgres: `cart_token` + a read-only share view, never a
   second store.

Not on any list: a checkout tip prompt (2.1 is already correct), a post-order 45-second
upsell (the rail already catches it), or anything on D1.
