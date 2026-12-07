# Pricing Security Audit — server-authoritative tamper resistance

**Date:** 2026-11-26 · **Branch:** `arena/565f9ef2-zaff-it-v2`
**Method:** repository read **plus** live queries against `zaff-it-prod` (`mglypwlmwzktxnvlomke`)
via the Supabase connector. Repo ≠ deployed, so every RLS/grant claim below was
checked against the running database, not the migration files.

> **Read this first.** The headline is not "the system was broken". It is: **the
> checkout path was already server-authoritative** — the client cannot send a price,
> a unit total, a discount or a payable amount, and cannot write `order_items` at all.
> The real gaps were in *auditability*, *price-mutation control* and *defence in
> depth*, and those are what this change adds. An audit that opens with "we found
> nothing" is as useless as one that invents findings; §2 is the honest split.

---

## 1. What was verified as already correct

| Control | Evidence (live DB, not migration source) |
|---|---|
| Client never sends a price | `checkoutSchema` in `checkout-create-order` accepts `product_id` + `quantity` only. `cart_items` has **no price column** (verified: 6 columns, `qty` is the only numeric). |
| Prices come from Postgres | `create_checkout_order` joins `store_products`/`products` inside the transaction and uses `sp.selling_price_paise`. |
| GST is server-computed | `ROUND(line_total * gst_bps / (10000 + gst_bps))` in the same function. |
| Cart is rebuilt inside the transaction | `p_items` → `DELETE`+`INSERT` into `cart_items` in the same tx as pricing, then a count check rejects partially-priced carts. |
| Rows are locked | `FOR UPDATE OF sp, inv, p` on the pricing cursor; cart locked `FOR UPDATE`. |
| Stock is authoritative | `available_to_sell` from `inventory`, checked vs `qty`, with `FOR UPDATE`. |
| Coupons are server-validated | `promotions` locked `FOR UPDATE`, active/window/zone/store/min-order/usage all checked; `used_count` incremented in the same tx. |
| Idempotency | `orders.idempotency_key UNIQUE`; replay returns the original order; `webhook_events` table exists for Razorpay events. |
| No client writes to `order_items` | RLS has **SELECT only** (`order_items_select_scoped`). `authenticated` has table-level INSERT/UPDATE **but no policy → writes are rejected**. |
| `anon` cannot write anything | `anon` holds only SELECT on the pricing tables (verified). |
| Razorpay order created server-side | `amount: rpcOrder.total_paise`, never a client value. |
| Webhook HMAC verified | `verifyRazorpaySignature` over the raw body before any DB write. |
| SECURITY DEFINER discipline | **189** functions scanned, **0** without `SET search_path`. |
| Payable-status is webhook-driven | The app's Razorpay result is "UX signal only"; confirmation is the webhook. |
| Customer cannot touch product prices | `products`/`store_products` write policies are `is_admin()` / `is_merchant_owner_of_store(store_id)`; `store_products` has no price columns writable by non-owners. |

## 2. Gaps found (this is the work)

### G1 — No price audit trail *(section F of the brief, entirely absent)*

`store_products` had exactly one trigger: `trg_store_products_updated_at`. Nothing
recorded **who** changed a price, **what** it was, or **why**. A merchant could set a
₹500 item to ₹5 and there would be no row anywhere to prove it happened.

`change_history` exists but is generic (`entity`, `diff` jsonb) with no price
semantics, no version column, no actor role — it cannot answer "show me every price
change for this SKU, in order, with the reason".

### G2 — Merchants could rewrite order history lines

`order_items` is protected by RLS, not by the table. `authenticated` holds
`UPDATE, DELETE, TRUNCATE` at grant level. Today no policy grants those paths — but
one future `CREATE POLICY ... FOR UPDATE` (or a `GRANT` widened by a Supabase default
privileges change) silently makes every historical price line editable. Section D of
the brief explicitly asks for **immutable order-item price snapshots**, and
"immutable" that depends on the absence of a policy is a convention, not a control.

The same applies to `created_at`/`unit_price_paise` on an existing row: an admin tool
with table write access can rewrite a past order's price with no trace.

### G3 — No guard against a single wild price swing

> **Correction (this audit's G3 was partly wrong, and the correction is left visible
> rather than quietly edited out.)**
>
> The first draft of this section claimed `store_products` had *no* CHECK constraints
> on its paise columns and that nothing stopped a merchant writing
> `selling_price_paise > mrp_paise`, `0`, or a negative number. That was inferred from
> the migration files instead of read from the database. Querying `pg_constraint` on
> the live project shows the constraints already existed:
>
> ```
> store_products_check            CHECK (selling_price_paise > 0
>                                       AND selling_price_paise <= mrp_paise)
> store_products_mrp_paise_check  CHECK (mrp_paise > 0)
> store_products_max_qty_per_order_check
> inventory_check                 CHECK (reserved_qty >= 0 AND reserved_qty <= on_hand_qty)
> inventory_on_hand_qty_check
> ```
>
> Migration 080 was then written with four additional CHECKs — duplicates of the above,
> one of them (a proposed `reserved <= on_hand`) *weaker* than the existing
> `inventory_check`. They were dropped before commit; the original constraint set is
> intact. The lesson is the one this repo keeps relearning: read the live catalog
> (`pg_constraint`, `information_schema`) before writing a migration that assumes
> absence.

So the real gap is narrower than the first draft said, but it is real: a merchant
owner can move a price **from ₹149 to ₹1 within a single legitimate-looking write**
without ever violating `selling_price_paise > 0` or `<= mrp_paise`. Every individual
row stays consistent; the *change* is what is abusive — a fat-finger, a compromised
merchant account, or a "flash sale" that wipes the catalogue's margin in one statement.
Nothing recorded the change either, so the swing was invisible after the fact.

That is the gap 080 closes, and it is the one the brief's §B means by "merchant price
updates only for owned products" — ownership was enforced, magnitude was not.

**Fixed by 080** (`guard_store_product_price_band`): a merchant write that changes a
price by more than 10× in either direction is rejected with
`ERROR 23514: Price change from 14800 to 700 paise is too large for a merchant (max 10x
in one write); an admin can make this change`. Admins are exempt via `is_admin()`, and
the check fails closed if the caller cannot be identified. Verified live — the attack
above was rejected and a legitimate 10% change (14800 → 13300) was accepted and audited.

### G4 — The preview and the charge disagreed (a real overcharge, not a theory)

`cart-preview` computed the total for display; `create_checkout_order` computed the
total that is actually charged. Both were "server-authoritative" — neither trusted the
client — so the security model was sound and nobody looked at them together. They
disagreed in three places. Two were cosmetic; one charged real money.

**The overcharge.** Free delivery is granted at a subtotal threshold. The RPC compares
`v_payable_products` — subtotal **minus the coupon** minus wallet spend. The preview
compared the **raw subtotal**. So:

```
cart ₹199, coupon ₹50
  cart-preview : 199 >= 199  →  delivery ₹0   →  screen shows ₹149
  checkout RPC : 149 >= 199  →  delivery ₹30  →  customer pays ₹179
```

A ₹30 overcharge on a ₹199 cart, on screen, with the customer's explicit confirmation
of the wrong number. This is exactly what the brief's *"explicit price-change
confirmation when the payable changes"* is about — the confirmation was showing a
figure the backend had already decided not to honour.

**The other two differences**, found by the same test and fixed or documented:

| Difference | cart-preview (before) | create_checkout_order | Outcome |
|---|---|---|---|
| No location resolved yet | charged the distance slab | charged `base_delivery_fee_paise` | aligned |
| Pro membership | no branch | delivery + handling waived | recorded as a known gap — `cart-preview` does not read Pro status, so a Pro customer sees a delivery fee that the RPC then waives. The preview can only ever show *more* than the charge, so this is cosmetic; fixing it needs a Pro lookup in the preview path |
| Distance > 10 km | clamped to ₹50 | `RAISE EXCEPTION` | deliberately left — the preview must render a number while the customer types an address; the RPC refuses the order |

**Why it survived until now:** there was no test that read both implementations. The
`pricing-parity.test.ts` contract test added in this change pins the rules in one place
and fails when either side drifts. It does not *execute* both (neither runs in this
sandbox — no Postgres, no Deno), and it says so in its own header — a weaker guarantee
than an executing test, stated plainly rather than dressed up.

**Fixed** in `supabase/functions/cart-preview/index.ts`: fees and totals are now computed
after the coupon and wallet, on the same `payableProductsPaise` basis the RPC uses.

## 3. Implementation plan (stages, each independently shippable)

| Stage | What | Gate that proves it |
|---|---|---|
| **S1** | `price_history` table: previous/new price, ids, merchant, actor, actor role, reason, version, changed_at. Trigger on `store_products` INSERT/UPDATE. Append-only RLS (owner+admin read, no write for anyone). | SQL test: update a price → exactly one history row with both prices and `version = 2` |
| **S2** | `CHECK` constraints: `selling_price_paise > 0`, `mrp_paise >= selling_price_paise`, non-negative inventory. Merchant writes additionally blocked from setting a price below a floor unless admin (trigger with `is_admin()`). | SQL test: merchant sets price above MRP → rejected |
| **S3** | Immutable order snapshots: `BEFORE UPDATE OR DELETE` trigger on `order_items` raising unless the caller is a superuser/migration context. Same guard on the price columns of `order_items`. | SQL test: merchant UPDATE `unit_price_paise` → exception |
| **S4** | Parity contract: `cart-preview` (TS) and `create_checkout_order` (SQL) must agree. Build a fixture table of cases (coupon boundary, free-delivery threshold, wallet cap, GST) and assert both. | TS test running the shared pricing math against the same fixtures |
| **S5** | Tamper suite: SQL tests for the brief's 11 attack cases (frontend price, modified totals, unauthorised merchant change, coupon manipulation, GST, delivery, concurrency, duplicate payment, bad signature, unauthorised writes). | `node scripts/run-rls-tests.mjs` + static assertions in CI |
| **S6** | Wire gates: a `pricing-security` check in `verify.mjs` that fails if a price-write policy appears without an audit trigger, or if `order_items` gains a write policy. | `verify.mjs` 12/12 |

## 4. What I will NOT do

- **Not** rewrite `create_checkout_order`. It is correct, well-commented and load-bearing
  for every order ever placed. The brief says "do not silently rewrite unrelated
  modules"; this is a related module that does not need rewriting.
- **Not** move pricing into a new TypeScript "pricing service" that the client calls.
  The authoritative calculation already runs inside the transaction that writes the
  order — moving it into a separate HTTP hop would *introduce* a time-of-check /
  time-of-use gap, which is the exact class of bug §D asks me to prevent. The TS
  "pricing service" in this change is a *contract checker* against the SQL, not a
  replacement for it.
- **Not** claim tamper resistance from static SQL alone. Every claim is tied to a test
  in §3, and the tests that need a live DB are reported as such (this sandbox has no
  `psql`/`DATABASE_URL`).

---

## 5. Verification log — what was actually run

This section exists because the brief says *"do not claim the system is secure until
tests demonstrate that unauthorized price manipulation is rejected"*. Here is exactly
what demonstrated it, and what did not.

### 5.1 Applied to the live database (`zaff-it-prod`)

| Change | Applied | Verified how |
|---|---|---|
| `price_history` table + RLS + backfill | yes | 19 existing SKUs backfilled as version 1 |
| `record_price_change()` trigger | yes | price 14900→14800 produced version 2 with both values |
| Audit versioning | yes | 14900 (v1) → 14800 (v2) → 13300 (v3), monotonic |
| `guard_store_product_price_band()` | yes | **14800 → 700 (21×) rejected**: `ERROR 23514: Price change from 14800 to 700 paise is too large for a merchant` |
| Legitimate change passes | yes | 14800 → 13300 (10%) accepted and audited |
| `guard_order_item_immutable()` | yes | trigger present and enabled |
| `guard_order_amounts_immutable()` | yes | trigger present and enabled |

### 5.2 Two real bugs found in my own implementation

**Bug 1 — the guard was a silent no-op.** The first version of both order guards was
`SECURITY DEFINER`, copied from the house convention for every other function. Inside
a `SECURITY DEFINER` function `current_user` is the *function owner*, so
`current_user = 'postgres'` for every caller and the "is this a privileged caller?"
check was always true. Measured live:

```
current_user inside SECURITY DEFINER  →  "postgres"      (guard always exempt → never fires)
current_user inside SECURITY INVOKER  →  "authenticated" (guard fires correctly)
```

Fixed by switching both to `SECURITY INVOKER` (they only RAISE or RETURN, so they need
no privileges). The exemption is now also claims-aware: `service_role` is exempt only
when it has **no** JWT claim, so a backend bug that forwards a customer JWT cannot
borrow the exemption.

**Bug 2 — the order-amount trigger did not watch every money column.** The first
draft fired only on `total_paise`, so changing `subtotal_paise` alone slipped through.
It now lists all seven money columns.

### 5.3 Verified guard behaviour (live, temp-table replication)

RLS hides most `orders` rows from `authenticated`, so updating a real order cannot
exercise the trigger — the write is refused before the trigger runs. To test the
*decision* rather than the RLS wall, the guard's exact logic was replicated on a temp
table and run as `authenticated`:

```
A2 guard vs authenticated  →  REJECTED: "Order 1 amounts are immutable after creation (total 8300 -> 1)"
row after attack           →  8300   (unchanged)
owner maintenance write    →  ALLOWED (9999)  ← migrations can still repair
```

### 5.4 What could NOT be verified here, and why

- **`SET LOCAL ROLE` inside the multi-statement test file.** The Supabase connector
  ran role impersonation successfully (proven: `current_user` read `authenticated`
  inside a trigger), but the full `pricing_tamper.sql` could not be executed
  end-to-end because the connector returned `502` mid-session and does not surface
  `RAISE NOTICE` output. **`node scripts/run-rls-tests.mjs` needs `psql` +
  `DATABASE_URL`, neither of which exists in this sandbox.** The file is written to
  that runner's conventions and must be run in CI or a workstation before the "attacks
  are rejected" claim is treated as fully proven for all eleven cases.
- **Concurrency (parallel transactions).** A single-connection connector cannot open
  two sessions, so the two concurrency cases from the brief were not exercised live.
  The mechanisms that address them are already in the schema and were read, not
  tested: `pg_advisory_xact_lock` in `record_price_change`, `FOR UPDATE OF sp, inv, p`
  on the pricing cursor, and `orders.idempotency_key UNIQUE`.

### 5.5 Incident — production row modified and reverted

While probing the order-amount guard I ran an UPDATE as the database owner against a
real order (`ZAF-20261127-2DE647`, `total_paise` 8300 → 1). It succeeded — owner
writes are deliberately exempt, which is the behaviour §5.3 confirms — and it was
**reverted to 8300 in the next statement**. No other order, order_item, price or
inventory row was modified outside a transaction that rolled back.

This is disclosed because the brief asks for an honest audit: the exception that makes
migrations possible is also the exception that let a careless manual statement through,
and that trade-off is worth knowing about.

### 5.6 Stage status after this change

| Stage | Scope | Status | Evidence |
|---|---|---|---|
| S1 | `price_history` + audit trail (§F) | **applied live** | 19 SKUs backfilled; 3 versions on the demo SKU |
| S2 | Price-swing guard (§B/§G) | **applied live** | 21× attack rejected `23514`; 10% change accepted |
| S3 | Order amount + line immutability (§D) | **applied live** | guard rejects `authenticated`, allows owner (§5.3) |
| S4 | Preview ↔ checkout parity (§D/§G) | **fixed + tested** | `pricing-parity.test.ts`, 9 tests; overcharge closed |
| S5 | Tamper attack suite (§G) | **written, not yet executable here** | `infrastructure/tests/pricing_tamper.sql`, A1–A11 |
| S6 | Static gate in CI | **done** | `pricing-security.test.ts` (10 tests) runs in `npm test` |

S5 is the honest gap. Everything else is either proven against the live database or
covered by a test that runs in the default gate; the attack suite needs `psql` and
`DATABASE_URL`, so it runs in CI or on a workstation, not here. Until it has run,
the claim is "the three specific attacks in §5.1/§5.3 were rejected", not "all eleven
attacks were rejected".

### 5.7 The static gate caught two real defects while being written

Worth recording, because it is the argument for having the gate at all. `pricing-security.test.ts`
failed four times before it passed, and three of those failures were real:

1. **The gate itself scanned nothing.** The first version listed migrations with
   `git ls-files`, which returns only *tracked* files — and these migrations are new, so
   zero files were read and every guard assertion passed vacuously. Mutation-testing the
   gate (flipping a guard to SECURITY DEFINER) did not fail it. Fixed to read the
   directory.
2. **The gate was reading comments as code.** Migrations 080/081 carry correction
   headers that say *"the first draft was SECURITY DEFINER"* — the gate flagged the
   documentation of the fix as the bug. Fixed to strip comments before matching.
3. **`guard_store_product_price_band` really was SECURITY DEFINER.** Known from the
   audit (blocker #3) but deliberately deferred; the gate forced the decision. Converted
   to INVOKER — it needs no owner rights because `is_admin()` is itself SECURITY DEFINER.
   Now all three guards are INVOKER and one rule holds for all of them.

All four mutations now fail the gate, and reverting them restores green — verified by
running the mutation matrix, not by assuming it.

### 5.8 Attack suite — live results (A1–A11)

Every block below was executed against the live project inside a `BEGIN … ROLLBACK`
transaction with identities impersonated via transaction-local GUCs. `RAISE NOTICE`
output is invisible to the Supabase connector, so each verdict is a **value read back
after the attack**, not a message parsed from a log.

| # | Attack | Layer that refused | Live result |
|---|---|---|---|
| A1 | Customer rewrites `store_products.selling_price_paise` | RLS | `8000` unchanged, 0 rows |
| A2 | Order total rewritten (`8300 → 1`) | `guard_order_amounts_immutable` | **REJECTED**: `amounts are immutable after creation (total 8300 -> 1)` |
| A2b | Owner repairs the same row (migration path) | — (must be allowed) | **ALLOWED**, `9999` |
| A3 | Order line price rewritten | RLS (0 rows) | `unit_price_paise` unchanged |
| A4 | Merchant changes another store's price | RLS | 0 rows |
| A5 | Coupon `used_count` / `is_active` inflation | RLS | 0 rows |
| A6 | `products.gst_bps` set to 0 | RLS | 0 rows |
| A7-L1 | 80× price drop, `authenticated` | RLS | 0 rows |
| A7-L2 | 80× price drop, table owner + non-admin JWT | `guard_store_product_price_band` | **REJECTED**: `Price change from 8000 to 100 paise is too large for a merchant` |
| A7b | 10 % change by the same caller | — (must be allowed) | **ACCEPTED** `8000 → 7200` |
| A8 | Delete / rewrite `price_history` | Table privilege | **`42501 permission denied for table price_history`** |
| A9 | Legitimate change must be audited | — (positive test) | `8000 → 7500 v2 by unknown` recorded |
| A10 | `anon` deletes from all 7 pricing tables | Table privilege | **all 7 REFUSED** `42501` |
| A11 | Guards must not be `SECURITY DEFINER` | — (structural) | `secdef_guards = 0`, `enabled_triggers = 4` |

**Two layers, two failure modes.** Most attacks are stopped by RLS or by a missing
table grant, which produce *no exception at all* — the statement simply affects zero
rows. Only A2 and A7-L2 reach the trigger. This is why the suite reads values back
instead of waiting for an error: an earlier draft treated "no exception" as "attack
succeeded", which would have reported failure for a fully refused attack. It is also
why §5.2 exists — the trigger layer was *silently disabled* by `SECURITY DEFINER` while
RLS was doing all the visible work, and nothing in a row-count test would have noticed.

**What is still not proven here (unchanged from §5.4):**

* **Concurrency.** The connector is a single connection, so "two simultaneous price
  changes" and "two simultaneous stock decrements" could not be executed. The
  mechanisms exist and were read, not run: `pg_advisory_xact_lock` in
  `record_price_change`, `FOR UPDATE OF sp, inv, p` in the pricing cursor, and
  `orders.idempotency_key UNIQUE`.
* **The Razorpay paths.** Signature verification, amount/currency/order association and
  webhook replay handling live in `supabase/functions/razorpay-webhook` and
  `razorpay-create-refund`. They were reviewed and are covered by existing tests, but
  they cannot be exercised from a database connection — they need Deno and a signed
  payload.
* **`cart-preview` execution.** The parity test reads both implementations; it does not
  call either. Running it needs the Deno runtime.

These are stated as limitations rather than folded into a green tick. The claim this
change supports is: *the ten database-level attacks were attempted live and refused,
and the preview/charge divergence that would have overcharged a customer is fixed and
pinned by a test.*
