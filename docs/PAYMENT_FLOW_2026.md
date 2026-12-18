# Checkout payment flow — the spec I will build against

Status: **spec, not code.** The reasons are at the bottom under "Why this is a document
and not a commit this round". Everything above is verified against the tree unless it is
marked *needs building*.

---

## 1. What changes on the checkout page

**Removed.** `PaymentSelector` (`PaymentSelector.tsx`, mounted at
`CartCheckoutScreen.tsx:896`) — the two-card COD / Razorpay picker above the footer. The
customer no longer chooses a method before sliding.

**Kept.** The Infinity-Z "slide to pay" plate (`CheckoutFooter.tsx:106`, component
`features/checkout/components/InfinityZSplitLoopSlider`), which is the only control that
starts an order.

**New copy on the plate**

| state | label |
|---|---|
| idle | **Slide to pay ₹{amount}** |
| idle, secondary line | *UPI · Card · QR · Cash on delivery* |
| after slide, before sheet | **Waiting for payment confirmation…** |
| chosen + in flight | **Sending request to your UPI app…** (or **Opening card payment…**) |
| confirmed | **Payment received** |
| declined / timeout | **Payment not completed — try again** |

Hinglish / Hindi / Marwari variants for the i18n catalogue:

- `slideToPay`: "Slide to pay ₹{x}" · "भुगतान के लिए स्लाइड करें ₹{x}" · "पेमेंट खातर स्लाइड करो ₹{x}" · "Payment ke liye slide karo ₹{x}"
- `waitingForPayment`: "Waiting for payment confirmation…" · "भुगतान की पुष्टि का इंतज़ार…" · "पेमेंट कन्फर्मेशन री आस…" · "Payment confirm hone ka wait…"
- `chooseHowToPay`: "How would you like to pay?" · "आप कैसे भुगतान करना चाहेंगे?" · "थे कियां पेमेंट करसो?" · "Aap kaise pay karna chahoge?"

---

## 1b. A page, not a popup (round 137)

The sheet became a full-screen page — payment is a decision worth a page, and a page has
room for wallets and a bank list without a scrolling trap. It is presented as a full-screen
modal rather than a navigator route on purpose: a route would need a back-stack entry, and a
stack that can return to "checkout" after an order exists is how duplicate orders happen.
The page's back arrow returns to the basket with the choice untouched.

### What the page shows, in order (round 147)

Gold hero with Zaffy and the amount on a white card → Zaff Coins row → **UPI block** (gold
border, "Most Popular" badge, four tiles: GPay, PhonePe, Paytm, BHIM, then the `name@upi`
field) → **Cash on Delivery** → **More Payment Options**, collapsed. Cards & EMI, Wallets,
Pay Later and Net Banking live inside that accordion, in fee order, because a customer who
has already decided "UPI" should not have to scroll past four things they are not choosing.
The trust strip ("Your payment is 100% secure / Powered by Razorpay · Fast & Reliable") sits
directly above the `Pay ₹amount` button, which is fixed to the bottom of the page.

**All four tiles carry their real mark**, and each has a named source rather than a trace:

| Tile | Mark | Source | Licence of the path data |
|---|---|---|---|
| GPay | Google Pay "G" | `simple-icons` | CC0 |
| PhonePe | app icon (पे in purple) | `simple-icons` (`icons/phonepe.svg`) | CC0 |
| Paytm | wordmark | `simple-icons` | CC0 |
| BHIM | orange/green chevrons | Wikimedia Commons `File:BHIM_logo.svg` | public domain (simple geometric logo) |

Each mark is still its owner's trademark; showing it to say "you can pay with this app" is
nominative use, and the app makes no other claim. PhonePe and BHIM still route through the
system UPI chooser (`app: 'other'`) because we do not bundle their SDKs — the mark says which
app to pick, it does not promise a deep link we cannot make. Brand colours live in
`upiMarksTheme.ts` (the one file the hex-literal rule allows), never in the page.

### Wallets

wallet instruments, MobiKwik, Freecharge and Airtel Money are listed from a single array
(`WALLETS` in `PaymentMethodsPage.tsx`) with their tints in `upiMarksTheme.ts`.

**This list is a claim about our Razorpay account, not about the app.** A wallet that is not
enabled in the dashboard will fail at the gateway however good the tile looks, and the app
cannot detect that from its own side. Before launch, someone must open Razorpay → Payment
methods → Wallets and either enable each one or delete its line from `WALLETS`. Nothing else
in the app branches on a wallet name.

## 1b-ii. The founder's asset kit (round 152)

`zaff_it_payment_ui_assets (1).zip` from Drive is the source of every bitmap on the page now.
It is unpacked outside the repo and only the shrunk derivatives are committed, in
`apps/mobile/assets/payment/` (12 webp, 88 KB total, under the 96 KB-per-image budget).

Three things about the kit are worth writing down, because each one cost a rebuild:

1. **The hero is a bitmap with empty holes.** `hero_zaffy_v1_yellow_blank.png` (1344×756) has a
   blank speech bubble and a blank board; the words and the amount are live views on top.
   The committed crop is `1344×656` (50 px off the top and bottom, aspect 2.05) so Zaffy is
   not cropped by a phone-width container. Overlay boxes, measured off that crop with
   connected components rather than eyeballed:
   bubble `left 50.1% · top 3% · w 43.2% · h 24%`, board `left 42.3% · top 39.7% · w 54% · h 59%`.
2. **`brand_provided/*.png` have no alpha channel.** They are 2048² with a white background,
   so dropping one on a dark CTA paints a white tile. `-fuzz 6% -transparent white -trim`
   before resizing is not optional.
3. **The provider logos are deliberately not in the kit.** Its README says a UPI mark must not
   be baked into a banner we then ship; the four tiles keep the `simple-icons` / Wikimedia
   paths from §1b.

The Zaffy line in the bubble comes from the same zip (`code_and_copy`), via
`apps/mobile/src/features/payment/zaffyPaymentLines.ts` — see round 145.

Rendered check: `docs/design/shots/payment-page-kit-393.png` (393×852, Chromium via the
temporary preview harness, then compared against the kit's own
`references/payment_screen_v1_1000152478.png`).

## 1c. Prefill (round 138)

The customer's choice now reaches the gateway instead of being thrown away at the door.

`paymentPrefill.ts` maps our five rails to Razorpay's `prefill` keys and is pure, so it is
tested (4 cases): a UPI tile -> `{method:'upi'}`, a typed handle -> `{method:'upi', vpa}`,
card -> `{method:'card'}`, wallet -> `{method:'wallet', wallet}`, and QR/COD -> nothing.

The value travels the same road as the order: `usePaymentSheetChoice` keeps it in a ref,
`CartCheckoutScreen` passes it into the place-order deps, `placeOrderFlow` hands it to both
paths — `openRazorpayCheckout` on web, `onNativeRazorpay` -> `RazorpayCheckout` route ->
The WebView payload on native. One value, two engines, no second place to keep in sync.

**What this buys, exactly:** checkout opens on the tab the customer picked, with the wallet
named and a typed VPA filled in. **What it does not:** pick the UPI *app*. Razorpay's
`prefill` has no app key — the app choice is Razorpay's UPI screen (and the OS intent on a
phone). A Paytm tap opens UPI, not Paytm. Only a `razorpay-create-order` + native intent
integration could skip that screen, and that is a different, server-side piece of work.

## 1d. What each rail costs us (checked 2026-11)

Razorpay's published retail pricing is a flat platform fee, **not** MDR-only — the RBI's zero
MDR on UPI/RuPay debit does not remove Razorpay's own charge:

| Rail | Razorpay platform fee (+18% GST on the fee) | Note |
|---|---|---|
| UPI (bank-to-bank), RuPay debit | **2%** (MDR itself 0% by RBI mandate) | cheapest for us in practice, fewest steps for the customer |
| Cards (Visa/MC/RuPay), net banking, wallets | 2% | |
| RuPay credit card on UPI | 2.15% | |
| Corporate / business cards, Amex, Diners | 3% | |
| EMI (card + cardless), Pay Later | 3% | |
| International cards | up to 3% + FX | |

New-merchant welcome offer waives the platform fee on the first ₹5 lakh of domestic volume
within 90 days (EMI, Amex/Diners, corporate and international excluded). GST is not waived.

**So there is no truly 0%-fee rail on Razorpay** once the welcome offer is used up — ordering
by cost is the honest version of "zero fee on top": UPI, then 2% rails, then 3% rails. And
none of this is shown as a customer-facing percentage, because we do not surcharge anyone.

## 2. The state machine

```text
checkout
  │  (no method picker; totals, address, drift banner as today)
  ▼
plate: idle ──slide ≥85%──► plate: "Waiting for payment confirmation…"
  │                              │
  │                              ▼
  │                    payment sheet (modal)
  │                    ┌──────────┬──────────┬────────┬──────┬─────┐
  │                    │ UPI apps │ UPI ID   │ Card   │  QR  │ COD │
  │                    └────┬─────┴────┬─────┴───┬────┴──┬───┴──┬──┘
  │                         │          │         │       │      │
  │              intent deep-link   collect    card    QR scan  place_order
  │              into chosen app    request    flow    + poll   (cod)
  │                         │          │         │       │      │
  └─────────────────────────┴──────────┴─────────┴───────┴──────┴──► verify
                                       │
                             paid?  ── yes ─► order paid, plate locked, receipt
                                       └ no  ─► plate unlocks, "not completed"
```

Two rules that are not negotiable:

1. **The plate never claims payment.** `paid` comes from the screen, which gets it from
   the server (`razorpay-verify-payment`, or the `razorpay-webhook` for asynchronous
   methods like collect and QR). A client that believes the browser will say so.
2. **The order is created before the payment attempt, not after.** `place_order` already
   mints the order and the Razorpay order id (`placeOrderFlow.ts:197`), so an interrupted
   payment leaves a real, reconcilable order rather than a lost cart.

---

## 3. The five options, and what each actually calls

### UPI apps — Paytm, PhonePe, GPay, "other UPI app"

Razorpay Checkout already owns the app-switch: on a phone it hands the intent to the
chosen app, the customer enters their UPI PIN there, and the payment returns to us. Our
job is to *preselect* the app so the customer does not re-choose inside the SDK.

- client: `integrations/razorpay/checkout.ts` gains a prefill:
  `{ method: 'upi', upi: { flow: 'intent' } }`, plus `config: { display: { preferences: { show_default_blocks: false } } }`.
- on web there is no app switch; the same option falls back to the UPI-ID collect flow
  and the sheet says so instead of failing silently.
- verification: `razorpay-verify-payment` (exists) → then `razorpay-webhook` `payment.captured`.

### Own UPI ID (collect)

- client: `{ method: 'upi', upi: { flow: 'collect', vpa } }`, VPA validated locally for
  shape (`name@bank`, 3–30 chars) and **always** re-validated by Razorpay.
- the sheet then shows the waiting state with a 5-minute countdown, because a collect
  request expires; nothing is "pending forever".
- verification: webhook `payment.captured` → same verify function.

### Card

- client: `{ method: 'card' }` prefill; card data never touches our code or DB — Razorpay's
  SDK handles it, which is also what keeps us out of PCI scope.
- verification: identical to above.

### QR — dropped (round 146)

Removed from the app on the founder's call. The reason is not effort, it is the mapping:
Razorpay's QR endpoint has no `order_id` field, so a QR payment arrives with nothing that
points at our order, and `razorpay-webhook` only understands `payment.captured` /
`payment.failed` / `refund.*` — no `qr_code.credited`. Making it safe needs a stored
`qr_code_id`, a new webhook branch and a migration, plus Razorpay enabling the (on-demand) QR
Codes API on the account. Single-use QRs do prevent a double payment; they do not link a
payment to an order. Cash on delivery already covers the "pay at the door" case, and UPI
covers the phone case.

### QR (original note, kept for the record)

*Needs building.* Razorpay QR codes are created server-side (Payments QR Codes API) against
The existing Razorpay order, and polled/confirmed by webhook. Required endpoint (new edge
function, service-role only, never callable by `anon`):

```text
POST /functions/v1/razorpay-create-qr
  in : { order_id }                      # our order id
  out: { qr_id, image_url, vpa, expires_at }
```

Constraints I will implement: amount comes from the server's own order row (never from the
request), one live QR per order (idempotent on `order_id`), `close` called on success or
expiry, and the webhook is the only thing that marks it paid.

### COD

Unchanged underneath: `place_order` with `payment_method: 'cod'`, the `payments.cod` kill
switch and the `shield_config` high-value confirmation stay exactly where they are. COD is
now simply the last row of the sheet instead of a card above the footer.

---

## 4. What already exists, verified

| piece | where |
|---|---|
| order + Razorpay order id at placement | `placeOrderFlow.ts:197`, `place_order` RPC (migration 124) |
| Razorpay checkout open | `integrations/razorpay/checkout.ts` |
| signature verification | edge `razorpay-verify-payment`, `core/api/payments.ts:53` |
| authoritative confirmation | edge `razorpay-webhook` |
| reconciliation / refunds | edges `razorpay-reconcile`, `razorpay-create-refund` |
| COD availability + kill switch | `payments.cod` flag read in `CartCheckoutScreen.tsx:100-118` |
| coupon → cart | `useWelcomeSelect` sets `promoCode` + `couponCode`; server reprices |

## 5. What must be built

1. `PaymentSheet.tsx` — the modal (UPI apps, UPI ID, card, QR, COD), with the copy above
   in all four languages (new keys in `apps/mobile/src/i18n`; the coverage gate has a
   baseline of 6 English strings and will not accept literals in JSX).
2. Prefill support in `integrations/razorpay/checkout.ts` (`method` + `upi.flow`).
3. `razorpay-create-qr` edge function + its verify path (service-role only).
4. `place_order` / `razorpay-verify-payment` to accept the chosen method so the sheet's
   choice is the one that is recorded (today `paymentMethod` state is the source).
5. Tests: the sheet's option → method mapping, VPA shape validation, the QR idempotency
   key, and "a failed payment unlocks the plate" (the rule in §2).

## 6. Why this is a document and not a commit this round

Three of the five options end in money. Two of them (collect, QR) depend on endpoints that
do not exist yet, and every one of them has to be proven against Razorpay with live keys —
which this sandbox cannot reach. Writing the sheet UI now would produce a screen that
*looks* finished and cannot complete a payment, which is the single worst state for a
checkout: a customer trusts it, money does not move, and nothing is logged.

The next commit is `PaymentSheet.tsx` + the i18n keys + prefill (all testable offline),
and the one after that is the QR endpoint with its tests. Splitting it that way keeps each
step reviewable, and keeps the money paths out of blind code.
