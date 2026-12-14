# Seller subscriptions — plan design (v1, for approval)

**Decision this replaces.** ZAFF-IT has been charging merchants a commission
(`merchants.commission_bps`, currently 8% on the seeded shops, 10% schema
default). That model is being dropped: **0% commission, sellers pay a monthly
subscription instead.** Their own store stays theirs, their products also appear
on the ZAFF-IT home feed category-by-category, and the plan decides *how
prominently* and *with what tools* — never *whether* they exist.

Status: **design approved in shape, not built.** The four decisions were
answered on 2026-11-26 (§9) and are locked in. A fifth arrived with them — a
no-subscription track that pays 5% of sales (§2.5) — which changes the entry
point of the whole model and is designed here. No migration, no billing code, no
plan card exists yet: implementation starts only on an explicit go-ahead.

---

## 1. The principle the whole ladder hangs on

> **Being findable is not a paid feature. Being seen first is.**

Every subscribed seller's products go into the same master catalogue
(`products` + `store_products`), so they are searchable, appear in category
listing and inside their own store page on every plan — including ₹199. What
higher plans buy is **position, tools and speed**: category rails, sponsored
slots, trial bookings, payout T+0, catalogue help, ad credits.

This is not decoration. If the cheap plan hid a shop from the home feed, ₹199
would be "protection money for visibility" — the thing that makes sellers leave
platforms. If every plan bought maximum placement, the home feed becomes an ad
wall and customers stop trusting any of it (and we would be selling the same
tile twice).

**And nobody is turned away for ₹234.82.** A shop that will not or cannot pay a
monthly fee is onboarded on the commission track (§2.5): no fixed cost, 5% of
sales. The subscription is then a *price*, not a toll gate — which is also the
only way the ₹199 plan can be sold honestly in a market where a shopkeeper's
first question is "kitna dena padega mahine ka?".

---

## 2. The ladder

Four plans, one store each, monthly, cancel any time. **Prices are exclusive of
GST** (decision D3): ₹199 is the taxable value, the bank debit is ₹234.82. Prices
are per **store**, not per merchant (a merchant with two counters pays twice,
because they are two storefronts, two catalogues and two delivery origins).

| | **Starter** | **Growth** | **Pro** | **Elite** |
| --- | --- | --- | --- | --- |
| | **₹199 / mo** | **₹399 / mo** | **₹649 / mo** | **₹999 / mo** |
| Billed monthly (+18% GST) | **₹234.82** | **₹470.82** | **₹765.82** | **₹1,178.82** |
| Who it is for | a new shop testing us | the working shop | the busy shop that wants volume | the anchor shop of a zone |
| Live SKUs | 30 | 150 | 500 | unlimited |
| Own store page + shareable link + QR | ✅ | ✅ | ✅ | ✅ |
| Search & category listing | ✅ | ✅ | ✅ | ✅ |
| **Home feed — category rails** | appears in *All* only | **2 categories** | **4 categories** | **all categories** |
| Sponsored tiles in category feed | — | — | 1 / day / category | 3 / day / category, all categories |
| Home hero banner | — | — | — | **2 days / month** |
| Pinned products on home | — | 2 | 5 | 10 (and pinned first in category) |
| Home trial (Makrana, rider) | — | ✅ up to 4 outfits/day | ✅ up to 10/day | ✅ unlimited + next-day slot |
| Product photos hosted | 20 | 60 | 200 | 500 |
| Bulk catalogue upload (CSV) + catalogue studio help | — | — | ✅ | ✅ quarterly shoot |
| Payout speed (T+ days after delivery) | T+3 | T+2 | T+1 | **T+0 same day** |
| Zaff Ads credit included | — | ₹200 | ₹600 | ₹1,500 |
| Flash sale / festive windows | — | — | 2 / month | unlimited (fair-use cap) |
| Coupons the shop can create | — | 2 active | 6 active | unlimited |
| WhatsApp broadcast to past customers | — | — | 2 / month (opt-in, capped) | 6 / month |
| Analytics | today + 7-day | + 30-day, top SKUs | + category benchmark, repeat buyers | + cohort, lost-search, zone share |
| Support | WhatsApp, 24h | WhatsApp, 8h | named manager, 4h | dedicated manager, 1h + monthly review |
| Verified-partner badge | ✅ (KYC) | ✅ | ✅ | ✅ + "Anchor store" chip |
| Commission | **0%** | **0%** | **0%** | **0%** |

Add-ons priced separately for **any** plan (they are metered, so they cannot be
flat): extra SKU packs (₹49 / 50 SKUs), Zaff Ads top-ups, extra hero days
(₹149/day), extra photo storage.

---

## 2.5 The second track: no subscription, 5% of sales

Not every shop will commit to a monthly fee, and a marketplace that asks for one
before a shop has sold anything loses the shop. So there are two ways in:

| | **Pay-as-you-grow** (default for new shops) | **Subscription** (Starter → Elite) |
| --- | --- | --- |
| Monthly fee | **₹0** | ₹199 – ₹999 + GST (§2) |
| Platform charge | **5% of the item subtotal** on delivered orders ("₹5 per ₹100") | **0%** |
| Findable in search + own store page + QR | ✅ | ✅ |
| Home feed | *All* rail only | 2 → all categories by plan (§2) |
| Sponsored tiles / hero | buy as add-on | Pro / Elite include them |
| Home trial bookings | not included | Growth and above |
| SKU cap | 30 | 30 → unlimited |
| Payout | T+3 | T+3 → T+0 |
| Ads credit | — | ₹200 – ₹1,500 |
| Support | WhatsApp, 24h | 8h → 1h |

**What 5% is charged on.** The item subtotal after seller discounts, excluding
delivery fees, platform charges, tips, and taxes. ₹5 per ₹100 is exactly
`commission_bps = 500` — the column that already exists, which is why this track
needs no new money plumbing: `settlement_ledger` already knows how to deduct a
commission line, and this track simply leaves it switched on at 5% instead of 0.

**When it is charged.** On **delivered** orders only. Cancelled, returned or
fully refunded orders carry no commission; a partial refund recomputes it on what
the customer kept. Rounding is to the paisa per order (₹249 → ₹12.45), summed
monthly on the settlement, never rounded up per line.

**The switch point.** 5% of a month's sales equals a plan's fee at:

| Plan | Break-even monthly sales | In words |
| --- | --- | --- |
| Starter ₹199 | **₹3,980** | sell more than ~₹4,000 a month and ₹199 is cheaper |
| Growth ₹399 | **₹7,980** | …₹8,000 |
| Pro ₹649 | **₹12,980** | …₹13,000 |
| Elite ₹999 | **₹19,980** | …₹20,000 |

The console must show this as a fact, not a pitch: *"Is mahine aapne ₹3,240 sale
ki, commission ₹162. Agla mahina Starter (₹199 + GST) lene se ₹29 bachta hai."*
The nudge fires only when the arithmetic actually favours it — a shop selling
₹2,000 a month should never be told to subscribe.

**Moving between tracks.** Commission → subscription: any time, effective
immediately, commission stops at that moment. Subscription → commission: at cycle
end by choice, or automatically when a payment lapses (§5) — a shop that falls
behind on ₹234.82 goes back to 5% on what it sells, which is both fairer and far
cheaper for us than chasing a debt. **The reverse never happens silently:**
nobody is upgraded into a monthly fee without asking.

**Why 5% and not 8%.** Today's `commission_bps` is 8% (800) on the seeded shops
and 10% (1000) by schema default. Both drop to 5% for this track: it is the
number a shopkeeper can do in his head, it sits below every competitor's commission
band, and it makes the ₹199 plan look like what it is — a bulk discount on the
platform fee, not a separate product.

**GST.** Commission is a service, so each monthly commission invoice carries 18%
GST on top of the 5% (₹500 of commission → ₹590 invoiced, of which ₹90 is tax a
registered seller claims back). We deduct the commission from the settlement and
issue the tax invoice for it in the same cycle — never net-of-tax, never without a
document.

---

## 3. What the customer sees, and what must be labelled

The three surfaces the plans actually touch:

1. **Category feed** (`/category/:slug` and the home rails). Paid position is a
   *slot* in a capped set: max **3 sponsored tiles per rail**, always the last
   tile of the first screen and always labelled **"Sponsored"**.
2. **Home hero banner.** Elite buys *days*, not the slot — max 2 sellers rotate
   a week, labelled **"Featured partner"**.
3. **Store page.** Same for all plans except the "Anchor store" chip; the page
   never shows how much the shop pays.

**Eligibility floor (applies to every paid position).** A shop cannot buy its way
past these; they are checked before a sponsored slot is filled:

- KYC `verified` and store `is_active`
- ≥ 10 live SKUs with stock (`available_to_sell > 0`)
- rating ≥ 3.5 (or fewer than 5 ratings), cancellation < 10% over 30 days
- COD-shield flags clear (`shield_*` risk score within band)
- zero unresolved refund disputes older than 7 days

If it fails, the slot goes to the next eligible shop — we do not fill it with
the highest payer. That rule is the difference between a marketplace and a
billboard.

---

## 4. Why these four prices

| | ₹199 | ₹399 | ₹649 | ₹999 |
| --- | --- | --- | --- | --- |
| Roughly | cost of a chai per day | one delivery order's margin | a day's electricity | a staff member's daily wage |
| Compared to 8% commission on ₹25,000 monthly sales | ₹2,000 | ₹2,000 | ₹2,000 | ₹2,000 |

The honest pitch to ReSha-style shops: *at ₹25,000 a month of sales, 8%
commission costs ₹2,000. Elite costs ₹999 and includes ₹1,500 of ads you would
otherwise buy.* Above ₹12,500 monthly sales every plan is cheaper than the
commission it replaces. Below that, ₹199 is a real cost — which is why the
trial in §6 exists and why Starter is not crippled.

Revenue mix assumption (to be checked, not believed): subscriptions are the
floor, ads the growth, delivery fees cost-recovery only. A zone with 40 paying
shops at an average ₹399 is ₹15,960/month — the target is that this covers the
zone's fixed ops cost before any commission argument returns.

---

## 5. Lapse, upgrade, downgrade

| Situation | Rule |
| --- | --- |
| Payment fails | 5-day grace, full features kept; reminder on day 1 and day 3 |
| Grace ends | The shop drops to the **commission track (§2.5)** — catalog, store page and search listing stay live, 5% applies to new delivered orders, paid features pause |
| 30 days unpaid | Still listed and still selling on 5%; nothing is hidden and nothing is deleted. The console keeps nudging the switch-back only when the maths favours it |
| Downgrade | Takes effect at cycle end, never mid-cycle; SKU cap enforced by making the excess read-only, never by deleting products |
| Upgrade | Immediate, prorated by day, new features on instantly |
| Refund | Not pro-rated except where we failed (delivery SLA breach twice in a cycle) — then one month back |

Nothing is deleted on lapse. A shop's catalogue is its capital; holding it
hostage is how a platform loses a seller permanently.

---

## 6. Trial and onboarding

- **14 days of Pro free** — not Starter (decision D2, confirmed). A seller who tries the plan with the
  least features concludes the platform is weak, not that they chose wrong.
- No card required to start; autopay mandate (UPI Autopay / Razorpay
  Subscriptions) set up on day 10 with a pre-debit notice 24h before the first
  charge, as the RBI e-mandate rules require.
- Day 13: "your trial ends in 24h, you can stay on Starter for ₹199" — an
  explicit downgrade, never a silent charge.
- Manual fallback: UPI QR + admin activation, because half of Makrana's shops
  will not complete an autopay mandate on the first try.

---

## 7. Money, tax, and the accounting that will bite later

- **Prices are quoted exclusive of GST and charged with it** (decision D3).
  Every plan screen shows both numbers — "₹199 + GST = ₹234.82/month" — because
  a seller who reads ₹199 and sees ₹234.82 leave the account files a complaint,
  not an invoice query. The tax invoice shows ₹199.00 taxable + ₹35.82 GST at
  18% (SAC 9983 — "other professional/technical services"; **confirm the SAC with
  the CA before the first invoice is issued**). Sellers who are GST-registered
  claim the ₹35.82 back, so the effective cost is the headline.

| Plan | Taxable | GST 18% | Charged |
| --- | --- | --- | --- |
| Starter | ₹199.00 | ₹35.82 | ₹234.82 |
| Growth | ₹399.00 | ₹71.82 | ₹470.82 |
| Pro | ₹649.00 | ₹116.82 | ₹765.82 |
| Elite | ₹999.00 | ₹179.82 | ₹1,178.82 |
- One invoice per store per cycle, generated server-side, downloadable from the
  console, emailed to the registered address.
- **0% commission is permanent** (decision D4). `commission_bps` is 800 on
  today's merchants and 1000 by schema default; both become 0 for every store,
  on every plan, forever. Lapsing pauses features (§5) and **never** restores a
  commission — a shop that fell behind on ₹234.82 and then paid 8% on ₹40,000 of
  orders would be a dispute, not revenue. The settlement engine has to be walked
  end to end anyway, because 8% of every delivered order currently moves through
  `settlement_ledger` and that line must read zero.
- Delivery fee, payment-gateway fee and COD risk stay as they are — the
  subscription replaces commission only, and saying so on the checkout screen
  prevents a very expensive misunderstanding.

---

## 8. What has to be built (not built now)

| Area | Work |
| --- | --- |
| Schema | `seller_plans` (code, price, limits as jsonb), `seller_subscriptions` (merchant/store, plan, status, period, mandate ref), `plan_entitlements` view; `stores.plan_code` denormalised for the feed queries |
| Enforcement | one `plan_allows(store, capability)` function used by the home-rail query, SKU cap trigger, trial-booking RPC, ads-credit ledger — never scattered `if plan == elite` in the client |
| Placement | sponsored slot allocator: eligibility floor (§3), per-rail cap, rotation, `is_sponsored` flag returned by the catalogue RPC so the tile label is data, not a hardcoded guess |
| Billing | Razorpay Subscriptions + UPI Autopay, webhook → `seller_subscriptions`, dunning (grace → pause → hide), invoices, GST fields on the merchant row |
| Seller console | plan card, usage meters (SKUs, photos, trial bookings), upgrade/downgrade, invoice list, "why am I not featured" explainer that reads the eligibility floor |
| Admin | plan editor, manual activation (UPI), comp/discount, placement audit log, revenue dashboard per zone |
| Legal copy | plan terms, auto-renewal disclosure, cancellation, GST invoice template, "Sponsored" label policy |

Estimated shape: one migration for plans + entitlements + placement, one for
billing state; two console screens; one webhook function. Deliberately not
estimated in days until §9 is answered.

---

## 9. Decisions locked (2026-11-26)

| # | Decision | Answer | What it pins down |
| --- | --- | --- | --- |
| D1 | Ladder shape | **4 tiers — ₹199 / ₹399 / ₹649 / ₹999** | §2 stays as designed; every tier needs a real reason to exist, so no tier may differ only by quota |
| D2 | Trial | **14 days of Pro, no card required** | §6; autopay mandate set up on day 10, pre-debit notice 24h before the first charge |
| D3 | GST | **Exclusive** — ₹199 + 18% = ₹234.82 | every plan surface shows both figures; invoices carry taxable + tax separately; CA to confirm SAC 9983 |
| D4 | Commission | **Permanent 0% on every plan** | `commission_bps = 0` for all stores; lapse pauses placement and tools only; settlement must never compute a commission line |

### Still open (small, but they change the schema)

1. **Per store or per merchant** for owners of two counters. This document
   assumes **per store**, which is what a storefront actually is — but it means a
   merchant row can hold several subscriptions, so `seller_subscriptions` keys on
   `store_id`, not `merchant_id`.
2. ~~A free "listed only" tier~~ — **resolved by §2.5.** The commission track *is*
   the free tier (₹0/month, 5% of sales), so the long tail is onboarded without a
   monthly fee and ₹199 still has something to be better than.
3. **Annual prepay** — e.g. ₹1,990 + GST for Starter with two months free. Cheap
   to design now, expensive to retrofit after autopay mandates are live.

### Build order once approved

0. `commission_bps = 500` for the commission track (no new plumbing — the
   settlement line already exists), plus the break-even nudge in the console.
1. `seller_plans` + `seller_subscriptions` + `plan_allows(store, capability)`,
   with `commission_bps = 0` while a subscription is active and the entitlement
   checks reading one function.
2. Placement: eligibility floor (§3), sponsored slot allocator, `is_sponsored` on
   the catalogue RPC so the tile label comes from data.
3. Seller console: plan card, usage meters, upgrade/downgrade, invoices.
4. Billing: Razorpay Subscriptions + UPI Autopay, webhook, dunning ladder (§5),
   GST invoices.
5. Admin: plan editor, manual UPI activation, placement audit log, zone revenue.

---

## 12. Market check — what everyone else charges (checked 2026-11-26)

Sources are public pricing pages and 2026 trade reporting; where a platform does
not publish a rate, that is said so. Rates move — re-check before quoting a seller.

### 12.1 The rate card landscape

| Platform | What a seller pays | Monthly fee | Notes |
| --- | --- | --- | --- |
| Blinkit | 2% under ₹500, 6% ₹500–700, 18% above ₹1,200 + fulfilment; **30–35% all-in** | — | + ₹25,000 **per SKU per state** listing fee, returned as ad credit |
| Zepto | 10–25% by category; take rate **22–23% of GOV** | — | ₹5–6 lakh onboarding package; "Atom" analytics ₹30,000/mo |
| Swiggy Instamart | 15–25% | — | Onboarding packages ₹4.5–9 lakh, adjusted against ads |
| Amazon India | **0% referral up to ₹1,000** in most categories (since Mar 2026), 8–23% above; closing fee ₹2–₹101; shipping ₹29–₹140 | — | 18% GST on every fee |
| Meesho | **0% commission**; earns on shipping + ads | — | Take ~31% *including* logistics pass-through |
| ONDC seller apps | **1–5% of a delivered order** (Vikra 1%, Kaarobari 2%, Mystore 2–5%) | ₹0 | + ONDC network fee ₹1.50 per txn > ₹250 (repeatedly deferred) |
| Shopify India | 2% third-party txn fee + gateway ~2% | **₹1,994** monthly / ₹1,499 yearly | + 18% GST on top |
| Dukaan | 4.99% → 0.99% per order, **capped ₹200/order** | **₹0 / ₹299 / ₹999 / ₹5,999** | GST included in the price |
| IndiaMART | — (lead-gen, not a sale) | **₹35,000–40,000/yr** minimum | free listing exists, ranks below paid |

### 12.2 What this says about our ladder

**The prices are in the right band.** ₹199–₹999 sits inside the Indian small-shop
SaaS range (Dukaan ₹299–₹999, Shopify ₹1,994) and *below* the point where a
shopkeeper has to think about it. ₹199 + GST = ₹234.82 is cheaper than Dukaan's
₹299 Starter, with no per-order fee attached — that is a defensible headline.

**The commission track is priced below every marketplace and above ONDC.** At 5%
we undercut Blinkit (12–22% base), Zepto (10–25%) and Amazon above ₹1,000
(8–23%) by a wide margin, and we are above ONDC seller apps (1–5%). That is the
right place to be: ONDC has no customers of its own, we do. On ReSha's ₹1,899
burqa, Amazon takes ~₹285; our 5% takes ₹95, and Elite at ₹999 is cheaper still
above ₹19,980 of monthly sales.

**The two-track shape is validated by the market.** Dukaan runs exactly this
model — a ₹0 plan with a 4.99% per-order fee, or ₹299/month with 3.99% — and
Meesho runs 0% commission with monetisation on shipping and ads. Nobody in Indian
hyperlocal offers *subscription with 0% commission*; that is genuinely our
differentiator, and it is only credible because the commission track exists for
shops that will not prepay.

### 12.3 Three changes the benchmarks argue for

1. **Cap the commission per order — ₹250.** Dukaan caps its per-order fee at
   ₹200, and every marketplace caps something. Without a cap, a shop selling one
   ₹25,000 bridal order on the commission track pays ₹1,250 for a single delivery
   — it will leave, and it will tell other shops. The cap costs us almost nothing
   (those baskets are rare) and removes the only objection a high-ticket seller
   has to the entry track.
2. **Sell annual prepay at 2 months free (~17%), not a token discount.** Shopify's
   yearly billing saves ~25% and Dukaan's ~33%; 17% is the conservative version
   and it buys a year of cash and a year without churn from the ₹199 tier. Show it
   as "₹1,990 for 12 months" beside "₹234.82/month", GST extra.
3. **Say "no per-order fee, ever" out loud on every plan card.** Blinkit's
   ₹25,000-per-SKU listing fee, Zepto's ₹5–6 lakh package and Instamart's
   ₹4.5–9 lakh packages are the real competition for a shopkeeper's trust. The
   comparison that sells our ₹199 is not "cheaper than Shopify" — it is "you will
   never be charged for listing a product."

### 12.4 Two things not to copy

- **Blinkit/Zepto's ad minimums** (₹2–3 lakh/month reported; ₹5–6 lakh entry
  packages). They buy short-term revenue and long-term resentment; our bundled
  credits plus a CPC floor are the honest version.
- **Amazon's 0%-under-₹1,000 referral.** It looks generous and it is — but it is
  funded by closing fees and shipping on every order. We already charge delivery
  separately and in the open; adding a hidden closing fee to look cheaper would
  undo the one thing this brand sells.

### 12.5 Numbers kept as-is

Trial (14 days Pro), GST-exclusive pricing, 0% commission on every subscription,
and the ₹3,980/₹7,980/₹12,980/₹19,980 break-evens all survive the comparison. The
one thing worth re-testing after 90 days is **₹399 Growth**: Dukaan's equivalent
step is ₹299 and Shopify's is ₹1,994, so we sit in an empty gap — good if sellers
see the category rails as worth ₹165 more than Starter, unproven until they do.
