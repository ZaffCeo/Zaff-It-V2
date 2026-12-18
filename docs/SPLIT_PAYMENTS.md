# Split with friends — how it should work at ZAFF-IT

Worked example from the founder: **bill ₹1,000, four friends, ₹250 each.**

The arithmetic is the easy half (`features/payment/splitShares.ts`, tested). The hard half is
*who is allowed to hold whose money*, and that decides which product we can actually ship.

---

## 1. Why "collect ₹250 from four people" is not a UI problem

If four friends each pay ZAFF-IT ₹250 and we place one ₹1,000 order, then **we are holding
other people's money** until the order is placed:

- that is a **Payment Aggregator activity** under RBI rules, permitted through a licensed PA
  or through a marketplace product (Razorpay Route), not through editing an app;
- if three pay and the fourth does not, the order cannot be placed and we owe **three refunds**
  — each with its own timeline, and a customer support ticket per friend;
- GST invoices get messy: one ₹1,000 supply, four payers.

So the question is not "how do we split the button", it is "which of the three models are we
allowed to use".

---

## 2. The three models, cheapest first

### Model A — one pays, the app helps collect (no gateway work)

The customer pays ₹1,000 normally. Afterwards ZAFF-IT shows **"Split this bill"**: a card that
says *₹250 × 4*, with a **share link** per friend.

- The link is a **UPI intent**, not a ZAFF-IT payment: `upi://pay?pa=<payer's VPA>&pn=<name>&am=250.00&cu=INR&tn=ZAFF 4413`
  — the money moves **friend → payer**, never through us.
- Shared over WhatsApp as a small image + text ("Mera hissa ₹250 de de — order #4413").
- We only display it, and optionally let the payer tick "paid" per friend (local state).

**What we need:** the payer's VPA (a one-time field, saved if they allow), a share-card screen,
and a QR for the same intent (a QR of a `upi://` string is just encoded text — no Razorpay QR
Codes API, no on-demand feature, no reconciliation).

**What we do not need:** any money handling, any refund path, any new order state.

**Honest limit:** we cannot know whether a friend actually paid. That is the payer's business,
exactly like Splitwise. We must not show "3 of 4 paid" as if it were verified — it is the
payer's own tick.

### Model B — everyone pays us, order waits (needs Razorpay Route or a PA)

Each friend gets a **Razorpay Payment Link** for ₹250, tied to our order id in `notes`. The
order sits in `awaiting_split_payments`; when all four links are captured, the order is placed
and the rider is dispatched.

**What we need:** Payment Links API, a webhook that understands `payment_link.paid`, a new
order state, an **expiry sweeper** (10 minutes), and an automatic **all-or-nothing refund** if
the window closes with 1–3 paid. Plus Razorpay Route approval if we want the funds held.

**What it costs us:** a refund flow per abandoned split, and support load. This is a real
feature, not a styling change — weeks, not hours.

### Model C — friends top up the payer's ZAFF wallet

Only sane once the wallet is regulated for peer funding. Park it.

---

## 3. Recommended first ship: Model A, with the arithmetic we already have

```
Split this bill
────────────────────────────
₹1,000 ÷ 4        ₹250 each
[ WhatsApp  ]  [ QR ]  [ Copy link ]

o Ramesh   ₹250   [ tick ]
o Suresh   ₹250   [ tick ]
o Mahesh   ₹250   [ tick ]
You        ₹250   (paid)
```

- Default split is even (₹250 × 4); the sheet also allows "₹__ each" using `splitEvenly`, and
  shows the leftover rather than hiding it.
- Odd totals never lose a paisa: `splitShares` floors each share and gives the leftover paise
  to the first shares, so shares differ by at most 1 paisa and always sum to the bill.
- The tick list is labelled **"Mark paid"**, never "paid", because we did not verify it.

## 4. What must be true before Model B

1. Razorpay **Payment Links** enabled, and Route approval if funds are to be held.
2. A migration for the `awaiting_split_payments` state and a `split_payment` table
   (order_id, link_id, amount, status).
3. Webhook branch for `payment_link.paid` with the same amount/currency checks as
   `razorpay-verify-payment`.
4. A sweeper + refund path, tested with real keys, before it is shown to a customer.

Until 1–4 are done, shipping Model B's button would be a promise we cannot keep.
