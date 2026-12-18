# Handling fee — design (v1, for approval)

**What this designs.** A customer-side "handling fee": the packing material, the
pick-and-pack labour in the shop, and the platform's per-order operating cost. It
sits beside the delivery fee (paid to the rider) and is **not** a commission and
**not** a seller charge — sellers already pay a subscription or 5% of sales
(`docs/product/seller-subscriptions.md`), and charging both sides for the same
order is the fastest way to lose a shop.

**Where we are today.** The fee exists and is wrong in three ways:

| Today | Problem |
| --- | --- |
| `CASE WHEN subtotal < ₹199 THEN 500 ELSE 1000` — ₹5 small cart, ₹10 big cart | **Inverted.** Handling cost is per order, not per rupee: a ₹499 cart costs the same to pack as a ₹150 one. Charging more for the bigger basket punishes the behaviour we want |
| Hardcoded in **three** pricing functions (`023`, `025`, `027`) | A price change is three edits and a chance to miss one; `cart-preview` and `place_order` can disagree |
| Not configurable per zone, no kill switch | Makrana and a future Jaipur zone cannot differ, and a bad number cannot be turned off without a deploy |

---

## 1. What the market charges (checked 2026-11-26)

| Platform | Handling | Small-cart fee | Delivery | Platform fee |
| --- | --- | --- | --- | --- |
| **Category leader** | ₹4 (Nov 2025) → **₹9–₹13** (Nov 2026) | ₹20 (2025) → **₹30 below ₹99** | ₹30 below ₹199 → ₹35 | **None**, deliberately |
| **Instant-grocery rival** | ₹9.80 (2025) → **₹13** (Nov 2026) | ₹15 below ₹99 | ₹30 → ₹36 | ₹2–₹10 |
| **Close rival** | ₹2 platform fee (2024) → scrapped Nov 2025 → **₹13 handling back** by Nov 2026 | — | ₹30 below ₹199 | rolled back |
| **Marketplace quick arm** | — | — | free above ₹99 | none |
| All four | **+18% GST** on every fee | | | |

Three things that matter in that table:

1. **Handling is a real line item, not a gimmick.** Every major player charges it,
   and it has roughly doubled through 2026 (the category leader ₹5 → ₹13 in ten months).
2. **The small-cart fee is the one that protects margin**, not handling. The category leader
   charges ₹30 below ₹99 precisely because a ₹79 basket loses money.
3. **"Platform fee" is the unpopular one.** A close rival introduced it, rolled it back in
   Nov 2025 and never brought it back in that form. The category leader's zero-platform-fee
   stance is a marketing asset. We should not invent one.

---

## 2. The legal floor (this is not optional)

- **CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023** name
  *drip pricing* — "elements of prices are not revealed upfront or are revealed
  surreptitiously within the user experience" — as a prohibited dark pattern, and
  separately prohibit *basket sneaking* while expressly exempting "necessary fees
  explicitly disclosed to the user at the time of purchase, such as delivery
  charges".
- **E-commerce Rules 2020, Rule 7(1)(e)**: the platform must show the **total
  price in a single figure** with a breakup of all compulsory charges.
- **Precedent**: CCPA fined **a close rival ₹7 lakh in December 2025** for drip pricing
  and basket sneaking after mandatory fees surfaced late in the purchase flow, and
  directed disclosure at the *start* of the journey. From **1 January 2027** every
  e-commerce entity must comply with the 2023 guidelines and file a yearly
  self-audit with a compliance certificate.

So the design constraint is not "be nice"; it is: **the fee appears on the price
the customer sees first, in the same amount they pay, and in the invoice and the
courier record.**

---

## 3. The design

### 3.1 Fee structure (customer side, GST-inclusive display)

| Line | Amount | When | Why this number |
| --- | --- | --- | --- |
| **Handling fee** | **₹9** | every order | Mid-market: under the instant-grocery rival's ₹13, above a close rival's old ₹2. Covers a bag, tape, a label and a minute of pick time |
| **Small-cart fee** | **₹15** | cart below **₹149** | Below the category leader's ₹30/₹99, above zero. It is the fee that actually stops a ₹79 basket losing money |
| **Delivery fee** | ₹0–₹69 | by distance, free above the zone threshold | unchanged (`023` slabs); paid to the rider, not to us |
| **COD fee** | **₹0 at launch** | — | Do not add two new fees in one month; revisit with real RTO data |
| **Platform fee** | **₹0, permanently** | — | the category leader's zero stance is worth more than ₹2 an order |
| **Rain / peak surcharge** | **off** | flag exists, capped ₹20, never on by default | Fee fatigue is real; we are not the fastest delivery in India and cannot charge for it |

**Zaff Pro members**: handling and small-cart waived (today's code already zeroes
handling for Pro). Delivery is **not** waived — that is a real rider cost, and
pretending otherwise is how delivery businesses die.

### 3.2 Why ₹9 flat and not 2% of the cart

A percentage would charge ₹5 on a ₹249 basket and ₹58 on a ₹2,899 one. The second
number is indefensible — the packing is one bag. Flat is the only honest shape,
and it keeps the fee off the top of ReSha's ₹2,899 suit, which is exactly the
order where a customer compares us to the shop's own WhatsApp price.

### 3.3 Where it must appear

| Surface | What it says |
| --- | --- |
| Product / store page | "₹1,899 · +₹9 handling · delivery at checkout" — the fee is visible before the cart |
| Cart (before address) | full breakdown: items, handling, small-cart, delivery (or "free above ₹X"), total |
| Checkout | the same lines, the same numbers, one total figure |
| Order confirmation + invoice | identical amounts, handling as its own GST line |
| COD courier record | the exact total the rider collects — no rounding, no cash difference |

The rule: **a number may appear earlier than the cart, never later.**

### 3.4 Refunds and edge cases

| Case | Rule |
| --- | --- |
| Customer cancels before pickup | handling + small-cart refunded with the order |
| We or the shop cancel | full refund including fees |
| One item short-shipped, rest delivered | fee stays (the order was still picked and packed) — stated in the policy, not silently |
| Order rejected at the door (COD) | fees are not refunded, but no new delivery fee is charged for a retry |
| GST | fees are GST-inclusive on the customer's invoice; the platform remits 18% on its own supply |

### 3.5 Configuration, not code

One row per zone, read by **one** fee function:

```
service_zones.handling_fee_paise            -- 900
service_zones.small_cart_threshold_paise    -- 14900
service_zones.small_cart_fee_paise          -- 1500
service_zones.handling_waived_for_pro       -- true
service_zones.peak_surcharge_paise          -- 0 (flag, off)
```

`023`, `025` and `027` each carry their own copy of the pricing body today. Any
change has to collapse them into a single `compute_order_fees(...)` that both
`cart-preview` and `place_order` call — otherwise the preview and the charge will
drift, and that drift is precisely what the CCPA fined a close rival for.

---

## 4. Numbers

Assumptions: 500 orders/day, 20% of them below ₹149, Pro waivers at 8% of orders.

| Line | Per day | Per month |
| --- | --- | --- |
| Handling ₹9 × 500, minus Pro waivers | ~₹4,140 | **~₹1.24 lakh** |
| Small-cart ₹15 × 100 | ₹1,500 | **~₹45,000** |
| Total fees collected (GST-inclusive) | ₹5,640 | **~₹1.69 lakh** |
| of which GST at 18% (remitted) | ~₹860 | **~₹25,800** |
| Platform revenue, ex-GST | ~₹4,780 | **~₹1.43 lakh** |

That is roughly the fixed cost of one zone. It is also small enough to be
switchable off if conversion falls — which is the point of building it as a zone
number with a kill switch rather than a constant in a SQL function.

**The risk to watch:** a ₹9 fee on a ₹79 basket is 11% of the order. If
small-basket orders fall faster than margin improves, the fee is mistimed — the
answer is to raise the free-delivery threshold or bundle a ₹99 minimum, not to
discount the fee quietly into a subsidy nobody can see.

---

## 5. Rollout

1. **Shadow week.** Compute and log the fee on every cart, charge nothing. Compare
   preview vs `place_order` to prove the single function is used everywhere.
2. **10% of customers** for seven days: watch order conversion, average basket,
   small-basket share, support tickets mentioning "fee".
3. **100%** with an in-app explainer: "₹9 handling — packing, picking and
   platform cost. Free on Zaff Pro."
4. Any increase: **7 days' notice in-app**, and never mid-cart.

## 6. What we deliberately will not do

- **No platform fee** on top. Two flat fees on one order is how a ₹79 purchase
  becomes ₹103 and the customer stops opening the app.
- **No rain/peak fee at launch** — the flag exists so it can be turned on when
  there is real evidence, not to have the option quietly enabled.
- **No fee revealed at payment.** A fee that first appears after the address step
  is a dark pattern under the 2023 guidelines and a ₹7 lakh precedent.
- **No fee on the seller side.** Handling is the customer's line; the seller's
  line is the subscription or 5% of sales.
- **No hidden round-up.** The courier collects exactly the total shown.

## 7. Decisions — approved 2026-11-26

All four calls were delegated ("apne hisaab se best approval do") and are now
locked. Each one is a judgement with a cost, not a preference.

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| H1 | ₹9 flat, or degressive (₹9 below ₹299 / ₹5 above)? | **₹9 flat, every order** | One number a shopkeeper and a customer can both repeat. Degressive invites "why is it cheaper for the expensive cart", and it saves ₹4 on the basket that can most afford ₹9. The small-cart fee already does the work the tier was meant to do |
| H2 | Small-cart threshold ₹149, or match the free-delivery threshold? | **₹149**, with free delivery at the zone threshold shown on the same line | The two fees have different jobs: ₹15 protects the pick-and-pack cost of a tiny basket, free delivery is a basket-building nudge. Matching both at ₹199 would leave a ₹160 cart paying delivery *and* a full pick cost with no small-cart fee. Displayed together they read as a ladder: "₹149 tak small-cart ₹15 · ₹199 se delivery free" |
| H3 | Does Pro waive the small-cart fee too? | **Yes — Pro waives handling and small-cart, never delivery** | Pro's promise is "no annoyance fees". Delivery is a real distance cost paid to a rider; waiving it would make the membership a subsidy on our costliest line, and the first month with heavy Pro adoption would show it |
| H4 | COD fee now or later? | **Later** — after 30 days of RTO data, and only if COD RTO stays above ~25% | Two new fees in one month is a conversion experiment no one can read. The display path is built now so the fee, when it comes, is disclosed from the cart and not at payment |
| H5 | Platform fee? | **Never** | the category leader's zero stance is worth more than ₹2 an order; a close rival introduced one and rolled it back |
| H6 | Rain / peak surcharge? | **Flag exists, stays off at launch** | We are not the fastest delivery in India and cannot charge a premium for weather we cannot beat |

### What is built now, and what waits

- **Live (migration 133):** the six numbers above as `service_zones` columns, and
  a **shadow log** — every order records what the approved rule *would* have
  charged beside what it actually charged. Customers pay exactly what they paid
  before; not one rupee changed.
- **Waits for the shadow week + the client work:** flipping the charge on. The fee
  has to be visible from the product page and the cart first, in the same amount
  that is charged, invoiced and collected by the rider. A fee that first appears
  at payment is a dark pattern under the CCPA 2023 guidelines (a close rival: ₹7 lakh,
  December 2025).
- **Waits for the one-function refactor:** `023`, `025` and `027` each carry their
  own copy of the fee block. The charge must not flip until `cart-preview` and
  `place_order` call the same `compute_order_fees()` — the shadow log is designed
  to expose exactly that drift before a customer does.
