# Seller settlement, financial ledger, GST, COD cash & wallet

Status: **built and proven against a real Postgres locally (425 SQL checks across
12 suites). Migrations 144–146 are written, committed and staged locally; they are
NOT applied to production yet — they are a financial schema change and are waiting
for explicit approval. Production is at 143.**
Scope: Part 5 of the money work. It extends the tables and functions that already
owned settlement (031, 093, 122, 134) and adds the three things they could not
answer: _when is a seller's money payable_, _what happened to a transfer that
failed_, and _which of the four numbers called "money" am I looking at_.

Central rule, unchanged from the payment engine: **the database is the only
authority for any financial value.** No client writes an amount, a balance, a
tax rate, a commission, a payable or a payout. The app reads. The RPCs decide.

---

## 0. What already existed (and was reused, not rebuilt)

| Piece                                                                                                                    | Where              | Verdict                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------ | --------------------------------------------------------------------------------------------------------- |
| Seller ledger `settlement_ledger` (`order_credit` / `commission_debit` / `refund_debit` / `payout_debit` / `adjustment`) | 001, 031           | Correct shape; **no append-only guard** and no discount split — fixed in 145                              |
| Accrual on delivery `trg_seller_earnings_on_delivered`                                                                   | 031, rewritten 134 | Correct, idempotent, commission 5% capped ₹250 + 18% GST, 7-day notice window                             |
| Commission rule `seller_commission_config`                                                                               | 134                | Correct; live from `charged_from`                                                                         |
| Refund reversal `record_seller_refund_debit`                                                                             | 093                | Correct: one row per refund, pro-rata on **net**, capped at the claim                                     |
| Batches `seller_settlements` + `build_seller_settlements`                                                                | 031, 093           | Worked, but batched immediately after delivery — **no return window**, statuses `pending`/`settled` only  |
| Manual settle `settle_seller_batch`                                                                                      | 031                | UTR format + IST window + audit — a good manual path, but no payout record, no approval, no failure state |
| Wallet / coins / referrals (`wallet_ledger`, `coin_*`, `referrals`, expiry)                                              | 021–030, 089       | Server-authoritative already, with a chained ledger and break detector                                    |
| COD shields (`record_cod_collection`, `compute_cod_risk`, restriction)                                                   | 083, 084           | Correct; COD cash was still invisible to accounting                                                       |
| Balance invariants `seller_payable_paise`, `ledger_health`, `settlement_ledger_breaks`                                   | 122                | Correct — reused verbatim                                                                                 |
| Audit `record_audit_log`, `is_admin`, `has_role`                                                                         | 001, 002           | Correct — every new money RPC writes an audit row                                                         |

Missing before Part 5: a hold/eligibility rule, a payout lifecycle with failure
and retry, beneficiary verification, two-person control, an append-only guard on
the seller ledger, a platform-level cash/accrual ledger, COD reconciliation, and
any admin report that keeps revenue / cash / payable / paid apart.

---

## 1. The ledger (requirement 1)

Two books, both append-only, both idempotent by construction.

### 1.1 Seller book — `settlement_ledger` (031, hardened in 145)

```
order_credit    gross = item subtotal, commission = 5% + 18% GST, net = gross − commission
refund_debit    −(pro-rata share of net), one row per refund (093)
adjustment      the only way to correct a mistake
payout_debit    written by the payout path once money actually leaves
```

145 adds a `BEFORE UPDATE OR DELETE` trigger:

- `DELETE` is refused outright.
- Money columns (`gross_amount_paise`, `commission_paise`, `net_amount_paise`),
  identity columns (`merchant_id`, `store_id`, `order_id`, `entry_type`) and
  `created_at` are immutable.
- Only lifecycle fields may change: `status`, `settlement_id`,
  `payout_reference`, `settled_at`.
- A `settled` or `reversed` row can never return to `pending`.

So a correction is a **new row**, never an edit. `scripts/test-sql-ledger.mjs`
proves both the immutability and that the break detector still sees forged rows
(the forgery checks now run inside a transaction that is rolled back, because the
row genuinely cannot be deleted any more).

### 1.2 Platform book — `finance_ledger` (146)

| Class          | Entry types                                                                                                                                                                                    | Meaning                                        |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| cash `in`      | `payment_captured`, `cod_deposit_verified`                                                                                                                                                     | money that reached the platform account        |
| cash `out`     | `refund_paid`, `gateway_fee`, `seller_payout_paid`                                                                                                                                             | money that left it                             |
| accrual `memo` | `commission_earned`, `commission_gst`, `delivery_fee_earned`, `handling_fee_earned`, `discount_seller_funded`, `discount_platform_funded`, `seller_payable_accrued`, `seller_payable_reversed` | recognised amounts that are not cash movements |
| `adjustment`   | either class                                                                                                                                                                                   | the only manual correction, with a reason      |

- Amounts are always **non-negative**; `direction` carries the sign. A negative
  row makes "did we add or subtract?" a matter of opinion.
- Rows are written by triggers on the tables that own the truth (`payments`,
  `refunds`, `settlement_ledger`, `seller_payouts`, `rider_cod_deposits`), with
  `UNIQUE (source_table, source_id, entry_type)`. A webhook replay cannot create a
  second `payment_captured`; the test asserts one row after re-updating the same
  payment to `captured`.
- `UPDATE`/`DELETE` raise. The only correction is an `adjustment` row.
- `finance_ledger_health()` compares each mirrored table with its ledger rows and
  returns the drift; the test asserts every drift is 0.
- Gateway fees come from `ops_payment_fee_config` (bps per method, default **0**).
  At 0 the report says in words that net revenue is overstated by the real MDR —
  a rate we have not been given is not a rate we guess.

### 1.3 Discounts — who paid for it

`discount_seller_funded` is derived from the order: the discount line minus the
wallet-funded part minus any subtotal/line mismatch (i.e. platform-funded
coupons). `discount_platform_funded` is only written by an explicit adjustment,
because only a policy saying "the platform pays this" can make it true. The
default is the conservative one: if nothing says the platform funded it, the
seller's money is what was reduced — and because the commission base is item
subtotal, a seller-funded discount also lowers the commission, which is the fair
outcome.

---

## 2. Payable and eligibility (requirement 2)

`seller_balance_breakdown(store_id)` returns four separate numbers, because
"₹40,000 payable" means something different in each:

| Key                      | Meaning                                                   |
| ------------------------ | --------------------------------------------------------- |
| `held_paise`             | earned, still inside the return window                    |
| `eligible_paise`         | earned, past the window, not yet batched                  |
| `batched_pending_paise`  | in a batch that is `pending`/`processing`/`payout_failed` |
| `paid_paise`             | in ledger rows with status `settled`                      |
| `pending_clawback_paise` | `refund_debit` rows not yet netted by a batch             |

Eligibility is policy, not code: `ops_seller_fee_config.payout_hold_hours`
(default **72**) and an open return/dispute check. `build_seller_settlements()`
(145) now skips:

- credits younger than the hold,
- orders with a `return_requests` row in `requested`, `approved` or
  `refund_initiated` (`rejected`, `completed` release the order).

Consequences worth stating plainly:

- a credit is batched **once** — `settlement_id IS NULL` plus the idempotent
  trigger; the test runs the builder twice and asserts `batches_created = 0` the
  second time;
- a return filed on day two is netted **before** the money leaves, not chased
  afterwards;
- nothing in this path treats "collected from the customer" as "payable to the
  seller". They are different rows in different books.

---

## 3. Settlement execution (requirement 3)

### 3.1 Which Razorpay mechanism — and what we did _not_ assume

Razorpay offers two genuinely different things, and the difference matters:

| Mechanism                           | What it is                                                                                                             | Fits us?                                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Route** (marketplace settlements) | the split is decided **at payment time**; Razorpay settles each seller's share to their linked account                 | Only for _future_ orders, on an account that has completed marketplace onboarding; it cannot pay money already collected |
| **RazorpayX Payouts**               | a separate API to transfer money **from our balance to a verified beneficiary** (bank/UPI/fund account) after the fact | The source of truth for "settle a batch", once the account and product are activated                                     |

What this repo does **not** do: invent an escrow, assume a split gateway is
present, or treat a captured payment as a payout. `checkout-create-order` sends
the whole amount to the platform's Razorpay account; the seller's share is a
liability in our books until a transfer is recorded.

Both mechanisms are out of reach until the business completes them, so the seam
is explicit:

- `ops_seller_fee_config.payout_provider` = `manual_bank` (today) or `razorpayx`;
- `ops_seller_fee_config.payouts_enabled` = **false** by default.
  `request_seller_payout` refuses to run while it is false, with a message that
  names the prerequisites. A silent "manual transfer" is exactly what this flag
  makes impossible.
- `seller_payouts.provider_payout_id` / `provider_status` are where a RazorpayX
  payout id and status land when an adapter exists.

**Activation prerequisites (not done, cannot be done from code):**

1. RazorpayX (or Payouts) product enabled on the merchant account; current
   account/KYC status verified with Razorpay — we have not checked it, and this
   document does not claim it is ready.
2. A platform bank account / nodal arrangement as Razorpay requires for payouts.
3. Each seller's beneficiary details verified (name match on the bank account).
   We store only the **last four digits** and the provider's own handle; the full
   number belongs to the bank or to RazorpayX.
4. Written confirmation of the settlement model with a CA (marketplace
   collection vs. payment aggregation changes the GST and RBI position).
5. Only then: `payout_provider = 'razorpayx'`, `payouts_enabled = true`, and a
   provider adapter that calls `mark_seller_payout_paid` /
   `fail_seller_payout` from verified provider responses.

### 3.2 The lifecycle (145)

```
request_seller_payout(settlement_id, idempotency_key)
        │  payouts_enabled? beneficiary verified? batch live? amount = batch net?
        ├── amount ≤ payout_approval_threshold_paise → status 'approved'
        └── amount >  threshold                      → status 'awaiting_approval'
                    approve_seller_payout(id)  ← a DIFFERENT admin (CHECK + code)
        ▼
   mark_seller_payout_paid(id, utr, provider_payout_id)   → batch settled, ledger settled, cash-out row
   fail_seller_payout(id, reason)                          → batch payout_failed, ledger pending, no cash row
        ▲                                     │
        └────── retry with a NEW idempotency key ┘
```

The controls, each proved by a test:

| Control                   | How                                                                                                                                                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No double payout          | partial unique index `uq_seller_payout_live_per_settlement` over the live statuses, plus an explicit check with a message that says "would pay the seller twice"                                                                        |
| Idempotent request        | unique `idempotency_key` + a **fingerprint** of (batch, amount, store); the same key with a different payload is an error, not a retry                                                                                                  |
| Someone else must approve | `CHECK (approved_by <> requested_by)` **and** an explicit refusal in `approve_seller_payout`                                                                                                                                            |
| Beneficiary verified      | `seller_payout_accounts.status = 'verified'`; any change of name/number/IFSC/UPI resets it to `pending`                                                                                                                                 |
| Amount cannot be typed    | the amount is `seller_settlements.net_paise`, computed from ledger rows                                                                                                                                                                 |
| UTR is evidence           | format-checked, unique across batches/payouts, cannot overwrite an existing paid UTR                                                                                                                                                    |
| Failure ≠ payment         | `fail_seller_payout` leaves the ledger `pending` and writes no `seller_payout_paid` row                                                                                                                                                 |
| Reconciliation            | `reconcile_seller_payouts(jsonb)` matches provider rows by id then UTR; unknown ids, amount mismatches and status flips are audited, and a `paid` provider row routes through `mark_seller_payout_paid` so there is one settlement path |

Seller-visible: `my_seller_payouts()` (own shop only) and a read policy on
`seller_payouts`/`seller_payout_accounts`. Admin: `seller_payout_queue()`.
Nothing is insertable directly — the test proves a hand-written payout row is
refused by RLS.

`settle_seller_batch` still exists for the manual path and is unchanged; the new
path supersedes it and records more. The old one is kept because removing an
audited admin tool mid-flight is its own risk.

---

## 4. COD accounting (requirement 4)

COD is **cash that must arrive**, never revenue and never a payable until it has.

```
order delivered (payment_method='cod')
   └─ expected cash: an order-level fact, visible in cod_reconciliation()
rider submits deposit (submit_cod_deposit, 032 — server recomputes the total)
   └─ pending: declared, not yet counted
admin verifies the handover (verify_cod_deposit)
   └─ confirmed cash: finance_ledger 'cod_deposit_verified' (cash in)
```

- `cod_unmatched_orders(limit)` names every delivered COD order with no deposit
  (or a rejected one), with the rider and the age in hours.
- `cod_reconciliation(from, to)` gives, per rider: orders delivered, expected
  paise, orders/paise deposited (pending + verified), verified paise, pending
  paise, and the **shortfall** = expected − verified.
- A delivered COD order is **not** in the prepaid cash figure, and it is not
  counted in `cash.online_collected_paise`.
- A shortfall is not written as a ledger row; it is a query result, because a
  shortfall is a question ("where is ₹250?"), not a movement.

The test proves the gap both ways: the order appears in `cod_unmatched_orders`
and in `shortfall_paise` until the deposit is verified, then disappears from the
first and reduces the second to zero.

---

## 5. GST and invoices (requirement 5)

`144_gst_invoice_engine.sql`. Everything here is configuration; **no rate is
invented, and nothing is hardcoded**.

| Table / function                                                                         | Purpose                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ops_tax_config` (singleton)                                                             | `prices_include_tax` (default **true** — the shelf price is the price), `default_gst_bps` 500, `allowed_gst_bps` `{0,500,1200,1800,2800}`, `enforce_allowed_slabs`, invoice prefix `ZF`, credit-note prefix `CN`, `platform_gstin`, `place_of_supply_default` |
| `ops_tax_config` guard                                                                   | `prices_include_tax = false` is **refused** unless a named approver and date are recorded (`exclusive_pricing_approved_by/on`) — flipping to exclusive re-prices the entire catalogue                                                                         |
| `hsn_codes` + `products.hsn_code`                                                        | empty by design, until an accountant supplies the classification; `products_needing_hsn()` lists what is missing                                                                                                                                              |
| `assert_approved_gst_rate()`                                                             | a trigger on `products.gst_bps` and `hsn_codes.gst_bps`: outside the approved slabs ⇒ rejected. The test tries 7% and is refused                                                                                                                              |
| `gst_line_tax_paise(line, bps, inclusive)`                                               | the single rounding rule. Inclusive: `round(line × bps / (10000 + bps))`; exclusive: `round(line × bps / 10000)`                                                                                                                                              |
| `finance_document_counters`, `finance_fy()`, `next_finance_document(kind)`               | `ZF/2026-27/000001`, per kind, financial year in **IST** (Apr–Mar). One number, issued once                                                                                                                                                                   |
| `orders.invoice_number`, `invoice_issued_at`, `invoice_tax_breakdown`, `place_of_supply` | the snapshot: an invoice is a fact about a moment, not a join against today's products                                                                                                                                                                        |
| `credit_notes`, `credit_note_lines`                                                      | one per processed refund; the refund is apportioned across the invoice's rate buckets, each bucket rounded, **the last bucket absorbing the remainder** so the slices sum to the refund to the paisa                                                          |
| `tax_config_readiness()`                                                                 | what is still missing before the platform can invoice (GSTIN, HSN coverage, unapproved rates)                                                                                                                                                                 |
| `gst_pricing_matches()`                                                                  | drift between 139's checkout arithmetic and `gst_line_tax_paise`, over real `order_items`. Must be 0; the test asserts it                                                                                                                                     |

**Why line-level and inclusive:** 139 already prices each line inclusive and
stores `tax_paise` per line; `order_items.taxable_value_paise` is a generated
column (`line_total − tax`). The invoice breakdown groups those same lines by
rate, so a GSTR-1 line can be filled from `invoice_tax_breakdown` without
re-deriving anything. Two independent implementations of the same rounding is
how a return ends up one rupee off a receipt — hence the drift check rather than a
third copy of the formula.

**Rounding is per line, and visible.** Two ₹499.50 halves at 18% give
₹76.20 + ₹76.20 = ₹152.40 against ₹152.39 for one ₹999 line: a one-paisa
difference that the code shows rather than smears across the invoice.

**Credit notes reverse proportionally.** 40% refund on a ₹2,000 order ⇒ credit
note ₹800 = ₹761.90 taxable + ₹38.10 tax; the second refund of ₹1,200 issues its
own note; the two together equal the order. A refund that has not been
`processed` issues nothing (`skipped: refund not processed`) — a pending refund
has not returned money, so there is nothing to credit.

**e-invoice / IRP:** not implemented. Prerequisites: a GSTIN for the platform and
each seller, IRP credentials (client id/secret + username/password per GSTIN),
a signed JSON payload and QR, the 30-day IRN reporting window, and B2B/B2C
threshold rules. Until every seller has a GSTIN (see
`tax_config_readiness().merchants_without_gstin`), invoices are documents we
issue, not e-invoices.

---

## 6. Wallet, coins and referrals (requirement 6)

Already server-authoritative before Part 5, and re-proved rather than rebuilt:

- `wallet_ledger` is chained (`balance_after`, `seq`), append-only in practice,
  and `wallet_ledger_breaks()` names a forged row (`balance_chain`,
  `negative_balance`, `sign_mismatch`, `credit_without_funding_lot`);
- coins are granted, expired and reversed by RPCs only
  (`award_coins`, `spend_coins`, expiry job), with `wallet_coins_used` /
  `wallet_discount_paise` on the order as the only client-visible numbers;
- referral grants are recorded in `referral_tier_grants` and `wallet_first500_grants`
  (internal-only, deny-all), so a coin has a funding story;
- Part 5 touches this only in one place: coin-funded discounts are **excluded**
  from `discount_seller_funded`, because the platform funded those rupees.

Command: `npm run test:sql` — the wallet, coin-funding and expiry suites are part
of the same run.

---

## 7. The admin report (requirement 7)

`admin_money_report(from, to)` → JSONB, admin only, with a `notes` array that
says what each block does and does not mean.

| Block            | Contains                                                                                                                                  | The question it answers                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `revenue`        | `commission_paise`, `commission_gst_paise`, `delivery_fee_paise`, `handling_fee_paise`, `gateway_fee_paise`, `net_revenue_paise`, `basis` | _what did we earn?_ (recognised, not received) |
| `cash`           | `online_collected_paise`, `cod_collected_paise`, `refunded_paise`, `gateway_fees_paise`, `net_cash_in_paise`, `basis`                     | _what money moved through the account?_        |
| `seller_payable` | `accrued_not_batched_paise`, `batched_pending_paise`, `clawback_pending_paise`, `paid_paise`, `basis`                                     | _what do we owe?_                              |
| `payouts`        | `paid_count`, `paid_paise`, `failed_count`, `awaiting_approval_count/_paise`, `payouts_enabled`, `basis`                                  | _what did we actually transfer?_               |
| `tax`            | `invoices_issued`, `output_gst_paise`, `credit_notes_issued`, `credit_note_paise`, `commission_gst_paise`                                 | _what do we owe the government?_               |
| `discounts`      | `seller_funded_paise`, `platform_funded_paise`                                                                                            | _who paid for the offer?_                      |
| `orders`         | `delivered`, `cancelled`, `cod_delivered`                                                                                                 | volume context                                 |
| `reconciliation` | `ledger_health`, `cod_unmatched_orders`, `settlement_breaks`, `wallet_breaks`                                                             | _does anything disagree?_                      |

`net_cash_in_paise` is arithmetic over the ledger (collected + COD − refunds −
fees), and the test asserts exactly that sum, so the block cannot drift from the
book it summarises.

---

## 8. Tests — what is proved, and how to run it

```
node scripts/test-sql-settlement-gst.mjs     # 97 checks
npm run test:sql                             # 425 checks across 12 suites
```

`test-sql-settlement-gst.mjs` covers, in money order:

1. **Tax rounding** — inclusive/exclusive, 0%, per-line rounding and the ±1 paisa
   of splitting a line; a 7% rate refused; the drift check at 0.
2. **Invoices** — numbered at placement, `ZF/<FY>/<n>`, re-issue deduplicated,
   next number in series, IST financial year.
3. **Eligibility** — held inside 72h, batched after the hold, batched once only,
   four balances separate, a shop cannot read another shop's balances.
4. **Payout controls** — disabled by default; no beneficiary; unverified
   beneficiary; verification; a changed account resets verification.
5. **Lifecycle** — approved below threshold, idempotent replay, second live
   payout refused, batch processing, paid settles batch + ledger + one cash row,
   same-UTR replay is a no-op, a different UTR cannot overwrite.
6. **Four eyes / failure / retry** — threshold sends it to `awaiting_approval`,
   the requester cannot approve, an unapproved payout cannot be paid, a second
   admin can, failure leaves the ledger pending and writes no cash row, retry is
   a new row, two attempts → one paid.
7. **Refunds / credit notes** — note issued with taxable+tax = refund, lines sum
   to the note, second refund = second note, the pair equals the order,
   re-issue deduplicated, unprocessed refund issues nothing, seller debited once
   per refund to the net (±1 paisa).
8. **COD** — unmatched list, exact deposit, wrong-rider deposit refused, verified
   cash is cash-in, order leaves the unmatched list, undeposited order is the
   shortfall.
9. **Ledger integrity** — both books refuse UPDATE/DELETE, a replayed capture
   does not duplicate, all five drifts are 0.
10. **Report** — four blocks present, COD only once verified, net cash = the
    ledger, payouts counted as transfers, caveats present, non-admin refused.
11. **RLS** — owner reads own payouts/beneficiary, stranger sees none, direct
    insert refused.

Known limits of the harness: PGlite runs real Postgres, but `010_operations_integrity`
fails there because `pg_cron` is not available (pre-existing, ignored); there is
no HTTP layer, so the edge functions are not in these tests (they are probed
separately — see `RAZORPAY_PAYMENT_ENGINE.md`).

---

## 9. Applying it, and turning payouts on

Do these **by hand, with explicit approval** — nothing about this is automatic, and
no CI job applies these files.

Migrations, in order, on a database with a fresh backup:

```
144_gst_invoice_engine.sql   -- tax config, HSN, invoices, credit notes
145_seller_payouts.sql       -- hold, append-only guard, beneficiaries, payouts
146_finance_ledger.sql       -- platform ledger, COD recon, admin report
```

Post-migration probes (read-only):

```sql
select public.tax_config_readiness();
select public.gst_pricing_matches();          -- must be 0
select public.finance_ledger_health();        -- every drift must be 0
select public.settlement_ledger_breaks();     -- must be empty
select public.wallet_ledger_breaks();         -- must be empty
select public.admin_money_report(now() - interval '30 days', now());
select count(*) from public.ops_seller_fee_config where payouts_enabled;  -- 0
```

A pre-migration snapshot of the money rows taken on 2026-11-26 is at
`infrastructure/audit/backups/2026-11-26-part5-pre.json` (3 settlement_ledger rows,
3 batches, 1 COD deposit, 11 payments, 2 config rows; the rest of the database
relies on the provider's daily backup).

Staging note: Supabase database branching was attempted for this project; the
branch reported itself as the default branch of the same project (no separate
database), so it was **not** used as a staging target. Staging for these
migrations is the local PGlite harness, which applies all 146 files in order, plus
verification on the target database _before_ the next file is applied.

Then, and only then, in this order:

1. Register and verify each seller's beneficiary
   (`register_seller_payout_account` → `verify_seller_payout_account`).
2. Set `ops_seller_fee_config.payout_hold_hours` to the agreed return window.
3. Set `ops_seller_fee_config.payout_approval_threshold_paise`.
4. Run the builder and read `seller_payout_queue()` — the amounts must match the
   sellers' own statements.
5. Flip `payouts_enabled = true` (and `payout_provider` when an adapter exists).

Rollback for each file is in its header. The append-only trigger is dropped by
`drop trigger trg_settlement_ledger_append_only`; the payout tables are additive
and can be dropped without touching existing money.

---

## 10. What is _not_ claimed

- RazorpayX/Route is **not** integrated, the merchant account is **not** verified
  as payout-enabled, and no live transfer has been made from this code. The
  `manual_bank` provider means a human made a transfer and recorded its UTR.
- No GSTIN is configured, so `tax_config_readiness().invoiceable` is `false`;
  invoices are issued documents, not e-invoices, and no GST rate was assumed
  beyond the configured default 5% for the seed catalogue.
- `hsn_codes` is empty: no HSN classification was invented.
- The gateway fee rate is 0 until the contractual MDR is entered, and the report
  says so in its own notes.
- No load, performance or penetration test has been run for these endpoints;
  `npx autocannon` / `npx lighthouse` / `gitleaks` are run in the surrounding
  rounds, not here, and their results belong in the round report.
