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

1. ~~Per store or per merchant~~ — **decided 2026-11-26: per store.** A storefront
   is what a customer walks into, what holds a catalogue and what a plan's
   category rails apply to, so `seller_subscriptions` keys on `store_id`. A second
   counter is a second subscription, and the console must say so before an owner
   with two shops is surprised by two charges.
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
| the category leader | 2% under ₹500, 6% ₹500–700, 18% above ₹1,200 + fulfilment; **30–35% all-in** | — | + ₹25,000 **per SKU per state** listing fee, returned as ad credit |
| a close rival | 10–25% by category; take rate **22–23% of GOV** | — | ₹5–6 lakh onboarding package; "Atom" analytics ₹30,000/mo |
| the instant-grocery rival | 15–25% | — | Onboarding packages ₹4.5–9 lakh, adjusted against ads |
| a marketplace | **0% referral up to ₹1,000** in most categories (since Mar 2026), 8–23% above; closing fee ₹2–₹101; shipping ₹29–₹140 | — | 18% GST on every fee |
| a value marketplace | **0% commission**; earns on shipping + ads | — | Take ~31% *including* logistics pass-through |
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
we undercut the category leader (12–22% base), a close rival (10–25%) and a marketplace above ₹1,000
(8–23%) by a wide margin, and we are above ONDC seller apps (1–5%). That is the
right place to be: ONDC has no customers of its own, we do. On ReSha's ₹1,899
burqa, a marketplace takes ~₹285; our 5% takes ₹95, and Elite at ₹999 is cheaper still
above ₹19,980 of monthly sales.

**The two-track shape is validated by the market.** Dukaan runs exactly this
model — a ₹0 plan with a 4.99% per-order fee, or ₹299/month with 3.99% — and
a value marketplace runs 0% commission with monetisation on shipping and ads. Nobody in Indian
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
2. **Sell term prepay, on a 8 / 12 / 20% ladder.** Shopify's yearly billing saves
   ~25% and Dukaan's ~33%; 20% at twelve months is the conservative version and it
   buys a year of cash and a year without churn from the ₹199 tier. Terms and
   exact totals in §13.
3. **Say "no per-order fee, ever" out loud on every plan card.** The category leader's
   ₹25,000-per-SKU listing fee, a close rival's ₹5–6 lakh package and the instant-grocery rival's
   ₹4.5–9 lakh packages are the real competition for a shopkeeper's trust. The
   comparison that sells our ₹199 is not "cheaper than Shopify" — it is "you will
   never be charged for listing a product."

### 12.4 Two things not to copy

- **The category leader/a close rival's ad minimums** (₹2–3 lakh/month reported; ₹5–6 lakh entry
  packages). They buy short-term revenue and long-term resentment; our bundled
  credits plus a CPC floor are the honest version.
- **The marketplace's 0%-under-₹1,000 referral.** It looks generous and it is — but it is
  funded by closing fees and shipping on every order. We already charge delivery
  separately and in the open; adding a hidden closing fee to look cheaper would
  undo the one thing this brand sells.

### 12.5 Numbers kept as-is

Trial (14 days Pro), GST-exclusive pricing, 0% commission on every subscription,
and the ₹3,980/₹7,980/₹12,980/₹19,980 break-evens all survive the comparison. The
one thing worth re-testing after 90 days is **₹399 Growth**: Dukaan's equivalent
step is ₹299 and Shopify's is ₹1,994, so we sit in an empty gap — good if sellers
see the category rails as worth ₹165 more than Starter, unproven until they do.

---

## 13. Term pricing — 1, 3, 6 and 12 months

One price list, four durations, same features. **Headline totals below are
exclusive of GST** (decision D3); the charged amount adds 18% and is listed in
the last column so nobody is surprised at the bank.

### 13.1 The grid (₹, ex-GST)

| Plan | 1 month | 3 months | 6 months | 12 months |
| --- | --- | --- | --- | --- |
| **Starter** | ₹199 | **₹549** (₹183/mo · 8% off) | **₹1,049** (₹174.83/mo · 12% off) | **₹1,899** (₹158.25/mo · 20% off) |
| **Growth** | ₹399 | **₹1,099** (₹366.33/mo · 8% off) | **₹2,099** (₹349.83/mo · 12% off) | **₹3,799** (₹316.58/mo · 21% off) |
| **Pro** | ₹649 | **₹1,799** (₹599.67/mo · 8% off) | **₹3,399** (₹566.50/mo · 13% off) | **₹6,199** (₹516.58/mo · 20% off) |
| **Elite** | ₹999 | **₹2,749** (₹916.33/mo · 8% off) | **₹5,199** (₹866.50/mo · 13% off) | **₹9,499** (₹791.58/mo · 21% off) |

### 13.2 What actually leaves the bank (18% GST)

| Plan | 1 month | 3 months | 6 months | 12 months |
| --- | --- | --- | --- | --- |
| Starter | ₹234.82 | ₹647.82 | ₹1,237.82 | **₹2,240.82** |
| Growth | ₹470.82 | ₹1,296.82 | ₹2,476.82 | **₹4,482.82** |
| Pro | ₹765.82 | ₹2,122.82 | ₹4,010.82 | **₹7,314.82** |
| Elite | ₹1,178.82 | ₹3,243.82 | ₹6,134.82 | **₹11,208.82** |

### 13.3 How the ladder is sold, in the shopkeeper's language

| Term | Discount | In months free | The sentence on the card |
| --- | --- | --- | --- |
| 1 month | — | — | "₹199 mahina" |
| 3 months | ~8% | ~1 week | "₹549 / 3 mahine — ₹183 mahina" |
| 6 months | ~12% | ~3 weeks | "₹1,049 / 6 mahine — ₹175 mahina" |
| 12 months | ~20% | **~2.5 months** | "₹1,899 / saal — ₹158 mahina, 2.5 mahine free" |

The 3-month discount is deliberately modest. It is there so the ladder has a
first step, not to cannibalise the year; the jump from 8% to 20% is the whole
argument for paying annually, and it is real money (Starter: ₹1,140 saved against
twelve monthly payments, before GST).

### 13.4 Rules that have to be written into the product, not the invoice

| Situation | Rule |
| --- | --- |
| Trial + term | 14-day Pro trial runs first; **the paid term starts the day after it ends**, so no paid day is lost to the trial |
| Price lock | A 12-month term freezes that plan's price for its duration — if we raise prices mid-term, the seller is unaffected until renewal. This is the honest reason to pay early, and it must be stated on the card |
| Upgrade mid-term | Remaining days of the current term are credited at **its effective monthly rate**, and the new plan is charged from that date — no forfeiting the discount already earned |
| Downgrade | At term end only. Never mid-term, because the discount was priced for the term |
| Refund | None for early exit, except where we failed the delivery SLA twice in a cycle (one month back, as in §5) |
| Term end | Auto-renews on the same term if an autopay mandate exists, with the RBI-required pre-debit notice; otherwise the shop drops to the **5% commission track** (§2.5) — it is never silently deactivated |
| Commission track | No terms, no prepay, no discount: it is per delivered order by definition |
| Mandate size | Every total above is under ₹15,000, so a single UPI Autopay mandate covers 12 months of Elite today. If Elite's price ever crosses it, that term needs an additional-factor authentication step — check before the price changes, not after |
| Invoicing | One tax invoice per term, issued at payment: taxable value + 18% GST. A 12-month invoice is also the seller's ITC document for a year |

### 13.5 Why this shape, not "flat 20% off everything"

A shop that will not commit for a year should still be able to buy three months
without feeling punished — and a shop that commits for a year must get something
worth ₹1,140. Three rungs do that. Two would either overpay the quarterly buyer
(costing us margin on the tier most likely to churn) or underpay the annual one
(killing the only incentive that matters). The percentages are also small enough
that the commission track stays honest: at ₹3,980 of monthly sales, 5% commission
(₹199) is still exactly Starter's monthly price, and the term discount does not
distort that comparison.

### 13.6 What it does to cash

Twelve Starter sellers paying annually put ₹22,788 (ex-GST) in the bank in month
one instead of ₹2,388 spread thin — that is a month of a Makrana zone's fixed cost
from twelve shops, and it arrives before we have spent anything on their
acquisition. The trade is that the revenue is earned over the year, not booked on
day one; the accounts must show it as deferred income or the quarterly numbers
will lie.

## 14. Commission, as built (2026-11-26)

The founder's call: *"seller jo subscription nahi lete wo bhi per order charges
denge"*, with the structure left to me. It is now the charged rule — migration
134, `infrastructure/database/134_seller_commission.sql`.

### 14.1 The rule

| | |
| --- | --- |
| Base | the order's **item subtotal** — delivery, handling, taxes, tips and wrapper charges are excluded, because that money was never the seller's |
| Rate | **5%** (`500` bps), or the merchant row's `commission_bps` when an admin has set one |
| Cap | **₹250 per order** — a ₹10,000 parcel pays ₹250, not ₹500 |
| GST | **18% on the commission**, added on top and shown as its own line |
| Effective | 5.9% of item value, never above ₹295 an order |
| Paid plan | **0%** — `store_has_paid_plan()` is the only place that answers this |
| Charged on | **delivered** orders only. A cancelled or undelivered order costs the seller nothing |

What that means at the counter: a ₹30 soap pays **₹1.77**, a ₹100 order pays
**₹5.90**, ReSha's ₹2,899 suit pays **₹171.04**, and anything above ₹5,000 pays
**₹295** flat. The old flat ₹7 was 23% of the soap and 0.24% of the suit.

### 14.2 The four calls I made

| Question | Decision | Why |
| --- | --- | --- |
| Flat per order, or a percentage? | **Percentage** | The founder's own words were "₹5 per ₹100". A flat fee punishes the small seller, who is the one most likely to leave |
| Cap or no cap? | **₹250** | ReSha sells ₹2,899 suits; 5% is fair. At ₹10,000 an uncapped rate is ₹500 for one parcel the shop packed itself, and the seller starts routing expensive items around us |
| GST inside the 5% or on top? | **On top, shown separately** | It is our tax liability, not margin. Hiding it inside the rate would make the invoice wrong for the seller's ITC and ours |
| Charge immediately after changing the rule? | **No — seven days' notice, during which the flat ₹7 still applies** | Changing what a live shop pays without telling it first is the seller-side version of drip pricing |

### 14.3 How it is enforced, and where it is visible

- One row per delivered order in `seller_commission_charges` (base, rate,
  commission, GST, total, and `reversed_paise` for refunds): the invoice line.
- One `order_credit` row in `settlement_ledger` with
  `gross − commission = net`: the payout. `build_seller_settlements()` and
  `reconcile_settlements()` already read that, so batching needed no change.
- `my_seller_settlements()` returns the live rule, its start date and **this
  month's commission on this month's sales** — rendered on the Settlements card
  the merchant already opens, next to the payout figure.
- Admin changes go through `set_seller_commission_config()`, which requires
  `is_admin()` and writes both the old and new values to the audit log.

### 14.4 Refunds need no new debit

`record_seller_refund_debit` (093) reverses the seller's **net**, and net was
already net of commission — so a full refund leaves the seller at zero and the
commission with it. A half refund leaves them with half the commission on the
half they kept. Nothing was added to the money path; the new trigger only
reduces `reversed_paise` so a refunded order does not stand as taxable
commission revenue.

### 14.5 What this does not do yet

- **Paid plans still do not exist.** `store_has_paid_plan()` returns false for
  every store today and 0% the moment `seller_subscriptions` has an active row.
  When the plans are built, the commission side needs no further change.
- **No commission invoice is generated.** The rows are there for it, and the
  GST split is stored, but a printable monthly tax invoice is a document
  generator, not a money path.
- **No self-serve rate screen for sellers.** They see the rate and the month's
  total; changing it is admin work, deliberately.

---

## 15. Plans and the trial, as built (2026-11-26)

Migration **137** turned §13's grid from a document into five tables and six
functions. What is live is the *seller's* side: a trial that starts in one tap,
the ladder on a screen, and a ceiling that is enforced rather than advertised.
What is deliberately **not** live is billing — see §15.5.

### 15.1 A trial is a subscription row

`start_seller_trial(store_id)` writes one row: plan `pro`, `status='trialing'`,
`is_trial = true`, `starts_at = now()`, `ends_at = now() + 14 days`, all three
money columns zero. Then everything else in this document keeps working
unchanged: `store_has_paid_plan()` counts a trial as a plan, so commission is
**0% for fourteen days**, and the seller's console shows "13 days left in trial"
from the same row.

Why a row and not a `trial_started_at` column on `stores`:

- one question ("is this shop on a plan?") keeps one answer, so the commission
  path, the SKU ceiling and the console cannot disagree;
- the one-trial-per-shop rule is an `EXCLUDE` constraint, not an application
  check — `seller_one_trial_per_store`, and it survives every future client;
- a trial that converts becomes a new `active` row while the trial row stays for
  history, and the audit trail reads correctly afterwards.

Pro, not Starter, because the trial has to show what the seller would *keep*.
Commission is the product; a Starter trial would hide the ads and the same-day
dispatch that the ₹649 tier is sold on.

### 15.2 The ladder is data

`subscription_plans` (4 rows) and `subscription_terms` (16 rows) hold every
number on the screen: ₹199/399/649/999 a month, 1/3/6/12-month prices, 30/150/
500/unlimited items, 3/2/1/0-day dispatch, ad budgets, sponsored tiles. The app
carries **no price literal** — a test in `seller-plans-trial.test.ts` fails the
build if one appears — so a price change is an `UPDATE`, not a release.

### 15.3 The ceiling is enforced where items are created

`trg_store_products_plan_limit` (BEFORE INSERT on `store_products`) counts the
shop's items and raises `plan_sku_limit` with a hint at the plan's ceiling. Free
track: 30 items. Growth: 150. Pro: 500. Elite and any NULL limit: 1,000,000,
which is "unlimited" for a shop in Makrana.

**Existing catalogues are grandfathered.** ZAFF-IT Fresh ships with 151 items and
no plan; it keeps all of them and simply cannot add a 152nd. A stock sweep must
never delete a live catalogue because a price card says 30 — and a trigger, not
a nightly job, is what makes that true while a seller is watching.

Category limits (1/2/4/unlimited) are **shown, not blocked**, in this release:
The one live seller lists ten items across six categories, and a hard category
cap would freeze its own catalogue. They belong to home-rail placement, which is
an ops decision until the feed is worth paying for.

### 15.4 Paid plans are requests, not checkouts

`request_seller_plan(store, plan, months)` writes `seller_plan_requests` and
returns the exact GST-inclusive total (6-month Growth: ₹2,099 → ₹2,476.82). An
admin runs `activate_seller_plan(request_id)` after the money is in the bank; the
function cancels any live trial, writes the `active` row, stamps the request and
records an audit entry.

There is **no Razorpay Autopay mandate in this build** — no live key, no
subscription product, no webhook. So the button tells the truth ("we send a
payment link on WhatsApp; the plan starts the day it is paid") instead of
pretending to charge. When Autopay lands, `activate_seller_plan` is the webhook's
last step and nothing else changes.

### 15.5 What this does not do yet

- **No recurring charge and no auto-renew.** `ends_at` passes and the shop drops
  to the free track on its own, at 5% — graceful, not punitive.
- **No proration, no refunds on plan change.** Cancelling early keeps the paid
  period (the row is not truncated), which is the seller-friendly default.
- **No admin screen for the request queue** — it is a table plus an RPC. A queue
  UI is a dashboard, not a money path; it can come after the first ten requests
  are real.
- **No GST invoice for plans.** 18% is computed and stored (`gst_paise`,
  `total_paise`); printing it is the same document generator §14.5 owes.
