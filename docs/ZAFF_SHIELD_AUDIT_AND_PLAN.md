# Zaff Shield — COD Anti-Fraud: Repository Audit & Implementation Plan

**Round 16 · branch `arena/565f9ef2-zaff-it-v2`**
**Live project:** `mglypwlmwzktxnvlomke` (`zaff-it-prod`)

The brief asks for a repository audit before implementation. This is that audit, and it
concludes that **a large part of Zaff Shield already exists** — built across migrations
005, 032 and 045 — and that the correct move is to extend it, not to add a parallel COD
system. It also concludes that the most dangerous gap is not a missing fraud score. It
is that **there is no way to record a failed delivery**, which makes the entire
anti-RTO half of this project unreachable.

---

## 1. What already exists (audited, not assumed)

Read from the migration source *and* confirmed against `pg_policies`, `pg_proc` and live
row counts.

| Capability the brief asks for | Status | Where |
|---|---|---|
| COD as a payment method on `orders` | **exists** | `001` — `payment_method IN ('razorpay','cod')`, `CHECK` at DB level |
| COD offered in customer checkout | **exists** | `PaymentSelector.tsx`, `CartCheckoutScreen.tsx` |
| Server-generated COD payable | **exists** | `create_checkout_order` prices it; client never sends a total |
| Delivery OTP vault, rider cannot read it | **exists, strong** | `005` — `delivery_handover_otps`, RLS enabled with **zero policies** |
| OTP shown to the customer only | **exists** | `get_my_delivery_otp(order_id)`, ownership-checked |
| OTP attempt limit + lockout | **exists** | `failed_attempts`, `locked`; 5 attempts then `423` |
| No delivery completion from a rider-side button | **exists** | `005` dropped the rider UPDATE policy; states move only through `order-lifecycle` |
| Rider cannot edit the COD amount | **exists** | rider UI is a read-only display + explicit "collected" checkbox |
| COD cash ledger per order | **partially** | `rider_cod_deposits` batches `order_ids[]` with `amount_paise` |
| Duplicate cash deposit prevention | **exists, strong** | `submit_cod_deposit` + advisory lock + overlap check (044/045) |
| Server recomputes deposit amount | **exists** | `p_amount_paise` must equal the server sum, else raises |
| Deposit approval gated to admin | **exists** | `verify_cod_deposit` → `IF NOT public.is_admin() THEN RAISE` |
| Rider auto-pause on undeposited cash | **exists** | `rider_has_overdue_cod()` excluded from `auto_assign_delivery_task` |
| Cash never counted as revenue until verified | **exists** | deposit must reach `verified`; `payments.status='captured'` only on `verified` |
| Rider risk signals — GPS trail | **exists** | `rider_locations` with `accuracy_meters`, `recorded_at`, task linkage |

**Live data check:** 6 COD orders, 5 prepaid, 3 COD delivered, 1 deposit (verified),
1 active rider, 1 OTP row, 0 failed tasks.

So the brief's Phase 1 ("COD lifecycle, server validation, ledger") and most of Phase 2
("OTP, delivery proof, cash reconciliation") are **already shipped**. Re-implementing
them would be exactly the "duplicate order or payment systems" the brief forbids.

---

## 2. What is actually broken

### S1 — CRITICAL: an RTO can never be recorded, so no RTO feature can ever work

`delivery_tasks.status` has a `'failed'` value in its CHECK constraint. **Nothing in the
codebase ever writes it.** Verified by grepping every Edge Function and every screen:
the only `'failed'` writes are payment rows, webhook rows and OCR jobs.

Consequences, all of them downstream of this one hole:

* The RTO reason taxonomy in §6 of the brief has nowhere to live.
* Customer-caused RTO history — the single most important input to the risk engine —
  can never accumulate. A risk engine built today would score every customer 0 forever.
* `rider_has_overdue_cod` and other analytics count `delivered` only, so a stale task
  sits open indefinitely and the order is stranded.
* Merchant and rider failure attribution (§7) is impossible.

This is the highest-value fix in the whole project, and it is not a fraud feature — it is
the missing half of the delivery state machine.

### S2 — CRITICAL: the COD cash gate accepts a rider assertion as proof

`order-lifecycle`, `delivered` handler:

```ts
const codConfirmed =
  payload.cod_cash_collected === true ||        // ← rider sent `true`
  payload.cash_collected_paise === order.total_paise;
```

`cod_cash_collected: true` alone satisfies the gate. The rider never has to state an
amount, and the amount they *do* state is never compared to anything except equality
with the expected total. There is no shortfall path, therefore **no way to record that a
rider collected ₹800 on an ₹850 order** — which is precisely the reconciliation
exception the brief's §9 is built around. `submit_cod_deposit` then refuses the shortfall
(`amount != server sum`), so the system can only model "paid in full" or nothing.

To its credit the flag is compared against a value the server already knows, so a rider
cannot inflate the amount. The defect is that a *shortfall* is unrepresentable.

### S3 — HIGH: nothing constrains COD exposure

No code anywhere references COD limits. A brand-new customer can place unlimited
concurrent COD orders of unlimited value. The brief's launch configuration (₹1,500
high-value threshold, max 2 simultaneous COD orders) has no home.

### S4 — HIGH: no risk assessment of any kind

Grepping for `risk_score`, `risk_profiles`, `risk_decisions` returns only unrelated
hits (an ad-fraud comment, a Zaffy keyword filter). There is no scoring, no threshold,
no review queue, no appeal path.

### S5 — MEDIUM: OTPs are stored in plaintext

`delivery_handover_otps` holds `pickup_otp` and `delivery_otp` as `TEXT`. Access is
already tightly controlled (deny-all RLS + service-role only), so this is **not**
currently exploitable by a customer or rider. But the brief explicitly requires hashed
OTP verification, and a single support-screen query or a `SELECT *` in an admin tool
would dump every live OTP. 4-digit space is only 10,000, so the hash needs a salt and
an attempt cap that is independent of the hash — which the existing lockout already
provides.

### S6 — MEDIUM: no order status history

`orders.status` is a single mutable column. The audit log records transitions, but there
is no queryable, ordered timeline per order, which the brief requires ("keep complete
order status history") and which the RTO appeal flow needs.

### S7 — LOW: post-confirmation rider reassignment resets the OTP with no trace

`assign` regenerates both OTPs when a task is re-assigned. Combined with S2, a
colluding rider + customer could complete an undelivered order. Low likelihood, but
the reset is unlogged and unrate-limited.

---

## 3. What I will NOT build, and why

Being explicit so the plan is not padded out later.

| Not building | Reason |
|---|---|
| A second order or payment system | The brief forbids it; `orders` and `payments` already model COD correctly |
| A new OTP vault | `005` is better than what a rewrite would produce; I will hash-in-place instead |
| ML / anomaly detection (Phase 5) | Brief says explicitly not now. No labelled outcomes exist yet — 6 COD orders total |
| Redis/Valkey, Turnstile | Brief says no unnecessary paid infra. Postgres advisory locks and a table-backed rate limiter cover pilot volume |
| Merchant/rider *scoring* (§8) as a live blocker | Depends on S1 producing failure data. I will build the event spine and the profiles, but leave scoring advisory-only until there is data to calibrate on |
| Device fingerprinting | No SDK in the stack; `expo-device` gives an install id at best. I will record what exists and label it a weak signal |
| A React admin dashboard (§10) | Out of scope for a verified backend stage, and the repo has no web admin surface. I will ship the **RPCs** the dashboard needs plus a documented contract |

**One deliberate deviation from the brief:** it asks for weights like
"previous successful COD deliveries −20". I will implement *configurable* weights, but
**not** apply a negative weight for new customers, and I will **cap the contribution of
any single signal** so one bad event cannot cross a threshold. The brief's own fairness
rules (§7: "never classify one cancellation as fraud") outrank its illustrative table.

---

## 4. Architecture decision

Extend the existing tables. New objects are additive and namespaced under `shield_`.

```
orders ─────────────┐
  │                 │
  ├─ delivery_tasks ─┤ (existing)          ← S1 adds a failure path here
  │     └─ delivery_handover_otps (005)    ← S5 hashes in place
  │                                       
  ├─ rider_cod_deposits (032)              ← S2 adds per-order cash lines
  │
  └─ shield_* (new)
        ├─ shield_config          singleton policy: thresholds, limits, OTP ttl
        ├─ shield_risk_profiles   one row per (subject_type, subject_id)
        ├─ shield_fraud_events    append-only signal log, weighted
        ├─ shield_risk_decisions  why an order got its verdict
        ├─ shield_rto_events      S1 — classified delivery failure + attribution
        ├─ shield_cod_collections S2 — per-order expected vs collected
        ├─ shield_reviews         human review queue + appeals
        └─ shield_order_events    S6 — ordered status timeline
```

**Money:** every paise column is `INTEGER` (matching the existing schema's convention —
`orders.total_paise` is `INTEGER`, not `BIGINT`; I will not diverge mid-table). The
brief says integer paise, which this is.

**Scores** are computed in SQL, server-side, and the inputs are stored, so a decision can
be replayed after calibration. No score is ever stored without its contributing events.

---

## 5. Staged plan

Each stage is independently shippable and independently verifiable. I do not proceed
until the gate for the previous stage is green.

| Stage | Scope | Gate |
|---|---|---|
| **S1** | `shield_order_events`, RTO reason taxonomy, `shield_rto_events`, and the missing `delivery_tasks → 'failed'` write path with attribution | An RTO can be recorded with a reason; the 10 reasons exist; a failed delivery does not penalise the customer |
| **S2** | Per-order COD collection (`shield_cod_collections`), shortfall modelling, reconciliation views; wire the `delivered` handler to it | A rider reporting ₹800 on ₹850 creates a ₹50 exception instead of being refused or silently accepted |
| **S3** | `shield_config` + COD exposure limits + idempotent order velocity check, enforced server-side | 3rd simultaneous COD order refused; ₹1,600 first order flagged; thresholds changeable without a deploy |
| **S4** | Risk engine: `shield_risk_profiles`, `shield_fraud_events`, `shield_risk_decisions`, `compute_cod_risk()` | Score 0–100 with band; new customer is Low; a single genuine cancellation stays Low; every point traceable to an event |
| **S5** | Hashed OTP storage with migration of the existing row; server-side verification RPC replaces plaintext comparison | Correct OTP verifies; wrong OTP rejects; raw OTP is not readable from the table |
| **S6** | Review queue + appeals + time-bound restrictions that expire | A restriction auto-expires; an appeal is recordable and resolvable |
| **S7** | Attack suite `shield_tamper.sql` + static gate test, mirroring the Round 15 pattern | Unauthorized writes refused live; static invariants pinned in `npm test` |

### Why this order

S1 before S4, because a risk engine with no failure data is a scoring function that
returns 0. S2 before S3, because a COD limit is only meaningful once a rider can report
a shortfall. S5 is independent and can slip without blocking anything else.

---

## 6. Test plan (mapped to the brief's §12)

| Brief's test | Stage | How |
|---|---|---|
| Fake accounts | S4 | profile age + shared-address signal, capped |
| Duplicate orders | S3 | existing `idempotency_key` UNIQUE + active-COD cap |
| Manipulated COD amount | S2 | collection RPC ignores client amount, recomputes |
| Unauthorized COD updates | S2 | RLS: no write policy for rider; `verify_cod_deposit` is admin-only |
| OTP replay | S5 | OTP consumed/nullified on success |
| OTP brute-force | S5 | existing 5-attempt lock, asserted |
| Fake delivery completion | S1/S5 | `delivered` without OTP raises; without collection raises |
| GPS spoofing indicators | S7 | `accuracy_meters` + impossible-velocity check recorded as a *signal*, never auto-penalty |
| False customer refusal | S1 | attribution matrix test: rider-reported failure ≠ customer RTO |
| Merchant stock failures | S1 | `merchant_stock_unavailable` reason must not touch customer score |
| Rider cash discrepancies | S2 | shortfall produces `shield_cod_collections.status='shortfall'` |
| Duplicate cash deposits | S2 | existing advisory lock + new per-order idempotency |
| Concurrent order updates | S3 | `FOR UPDATE` on exposure count |
| Unauthorized admin operations | S6 | `is_admin()` gate on every review/config RPC |
| Appeals + restriction expiry | S6 | expiry test with a past timestamp |

---

## 7. Remaining risks I am accepting

1. **Phone number verification** is assumed from auth; the repo has no OTP-on-signup for
   mobile ownership beyond Supabase auth. I will record `phone_verified` as a signal
   only if it exists, and not invent one.
2. **No device identity.** Install-level id is weak and resettable. Shared-address and
   shared-device signals will be labelled low-confidence.
3. **Single-rider pilot.** With one rider, collusion detection has no statistical power.
   I will build the event capture and leave the detection rule for when N > 5.
4. **The ₹1,500 / 2-order numbers are the brief's pilot guesses**, not validated. They
   ship as config rows, not constants, and the audit says so.
5. **`payments.status='captured'` on COD `delivered`** conflates "cash in rider's hand"
   with "cash reconciled". S2 will keep them distinct; changing the existing meaning of
   `captured` would break the merchant khata, so I will add the distinction rather than
   rewrite it.

---

## 8. Approval points

I will implement S1 → S7 in that order. I will **stop and report** after S2 (the point
where the money model changes) and after S4 (the point where customer-facing behaviour
changes), because those are the two stages where a wrong decision is expensive to
reverse.

I will not delete or rewrite any existing COD, OTP or deposit code. Where existing code
must change — the `delivered` handler, the OTP comparison — the change is additive with
the old behaviour preserved as a fallback, and the reason is written at the call site.

---

## 9. Implementation record — what shipped, and what testing changed

Written after S1–S7 were applied to the live project `mglypwlmwzktxnvlomke` and
probed. Every claim below is backed by a query that ran, not by the migration
text. Where a live probe contradicted the file, the file was fixed and the
discovery is recorded — those are the entries worth reading.

### 9.1 Migrations

| File | Stage | Applied live | Probed |
|---|---|---|---|
| `082_shield_rto_spine.sql` | S1 | yes | RTO attribution, config, timeline |
| `083_shield_cod_collections.sql` | S2 | yes | ledger append-only, shortfall, expected-from-order |
| `084_shield_risk_engine.sql` | S3+S4 | yes | scoring, bands, caps, restriction lifecycle |
| `085_shield_otp_hash.sql` | S5 | yes | hash-only compare, replay, lock, expiry, disclosure |
| `086_shield_reviews_appeals.sql` | S6 | yes | appeal dedupe, admin gate, control center |
| `087_shield_cod_deposit_reconcile.sql` | S2 close-out | yes | shortfall deposit, verify, backfill |

### 9.2 Bugs that only the live database revealed

1. **`get_my_delivery_otp` disclosed an expired OTP.** The file had been updated;
   the *live function* was still the 005 body. Editing a migration changes nothing
   until it is re-applied. Every migration since has been re-applied and re-probed
   after editing.

2. **`shield_control_center` was readable by `anon`.** `grant select … to
   authenticated` only *adds* a grant; PUBLIC's default SELECT survived. Fixed by
   `revoke all … from public, anon, authenticated` and re-granting to
   `authenticated` alone.

3. **A projected gate column does not gate.** The first admin gate was
   `shield_assert_admin() as _admin_gate` in the select list. A plain customer read
   the view anyway, because `select count(*)` prunes unused columns and the planner
   dropped the call. It is now a `WHERE` predicate. This is rule `BND-7`.

4. **Postgres cannot put RLS on a view.** Both `alter view … enable row level
   security` and `create policy … on <view>` were attempted against the live
   project and rejected. A view must gate itself.

5. **`create or replace view` cannot drop or reorder columns.** Changing the gate
   required `drop view` first.

6. **`::date = current_date` is a UTC day.** `placed_at` is `timestamptz`; the
   server runs UTC, so "today" began at 05:30 IST and every order between
   midnight and 05:30 was counted against the previous day. The repo already had
   the right convention in 024/031/032/033/069; 086 now follows it. This is rule
   `BND-6`.

7. **`submit_cod_deposit` demanded the exact order total.** Once shortfalls became
   recordable (083), the only way to clear a ₹800-on-₹850 delivery was to overstate
   the cash. Expected deposit is now the ledger's `collected_paise`, with the order
   total as an explicit fallback for pre-Shield orders. `shortfall` stays OPEN on
   verification — only an admin waiver or recovery closes it.

8. **A verified deposit left its ledger row `pending`.** `verify_cod_deposit` did
   not touch the ledger before 087. 087 closes `pending`/`overage` rows on
   verification and backfilled the one deposit already verified.

9. **The OTP expiry test failed for a fixture reason.** Backdating `generated_at`
   in the same `UPDATE` that changed `delivery_otp` was overwritten by
   `trg_shield_otp_stamp`, which correctly re-stamps on reissue. The fixture now
   backdates in a second statement. Worth recording because the first instinct was
   to suspect the expiry check.

10. **The OTP-replay mutation was not caught by the static suite.** Both
    `verify_delivery_otp` and `get_my_delivery_otp` test `consumed_at`, so a loose
    regex matched the disclosure function even with the verification guard
    disabled. The assertion is now anchored to the verification function and its
    `OTP_CONSUMED` payload. Found by mutation testing, not by reading the test.

### 9.3 Test evidence

- **Static:** `apps/mobile/__tests__/shield-invariants.test.ts` — 21 assertions.
  Mutation-tested: 7 injected defects (attribution flip, removed cap, caller-supplied
  expected amount, dropped admin gate, removed replay protection, writable ledger,
  cap moved inside band case) — **7/7 caught**, baseline green.
- **Boundary policy:** `apps/mobile/__tests__/architecture-boundaries.test.ts` — 20
  tests. Every `BND-*` rule is driven against a probe tree that repeats the
  violation, plus negative cases (admin screens may call admin RPCs; cash reports
  are not money assertions; comments must not trip the gate).
- **Live tamper:** `infrastructure/tests/shield_tamper.sql` — S1–S11, all **PASS**
  against the live project, transaction-wrapped and rolled back:
  - S1 under-reported cash → expected stayed 85000, ₹849 recorded as shortfall
  - S2 retry to erase the shortfall → refused (23505)
  - S3 foreign rider records a collection → refused (42501)
  - S4 wrong OTP → `OTP_INVALID`, 4 attempts remaining
  - S5 replay of the correct OTP → first OK, second `OTP_CONSUMED`
  - S6 six wrong guesses → `OTP_LOCKED`
  - S7 expired OTP → `OTP_EXPIRED`
  - S8 `customer_unreachable` → `unverified`, `counts_against_customer = false`
  - S9 invented reason → refused
  - S10 customer resolves own review / lifts own restriction / turns off enforcement → all refused
  - S11 every admin function still contains an `is_admin()` gate
- **Deposit loop (live, rolled back):** deposit at the shortfall amount accepted;
  wrong amount refused; duplicate refused; rider self-verify refused; admin verify
  left the shortfall OPEN; `resolve_cod_shortfall('waived')` closed it with the
  discrepancy preserved.

### 9.4 Gate status

`npm run verify` — **12/12 green** (tsc, tests, structure, lint, security, db,
grants, drift, features, permissions, export, boundaries). Full suite: **530 tests,
530 pass**.

### 9.5 Deliberately deferred

- **Merchant/rider collusion detection** — event capture exists (`shield_fraud_events`
  with per-role profiles); the detection rule needs N > 5 riders to have any power.
- **Admin React dashboard** — RPCs, the guarded view and the review queue read are
  in the app; charts are not. A half-built dashboard showing stale numbers is worse
  than a working view.
- **Device fingerprinting** — rejected as an input; resettable, so it cannot carry
  weight, and collecting it would create a privacy liability for no detection gain.
- **ML scoring** — out of scope by the brief, and there is not yet the labelled data
  it would need.
