# Zaff-It V2 — completion programme, final report

**Date:** 2026-12-14 · **Branch:** `arena/565f9ef2-zaff-it-v2` · **Head:** `709f11a`
**Production:** `mglypwlmwzktxnvlomke`, schema at migration **143**.

Two things are true at once, and the rest of this document is detail on both:

1. **Everything in Parts 1–6 that can be built and proven without moving
   production money is built, tested and pushed.** The proof is executable, not
   prose: 14 SQL suites (492 checks), a 20-case end-to-end run (30 checks), a
   static DB-invariant gate over 149 migrations, and a parity file regenerated from
   the real schema.
2. **The money batch (144, 145, 146) and the dashboard (148) are not in
   production.** 147 (live coupons), 149 (settlement break signs) and 150
   (security-audit reconciliation) **are** — applied 2026-12-14 after a snapshot,
   with their probes recorded in `docs/DEPLOY_LOG_2026-12-14.md`. The held four are
   the ones that move money; they need the explicit approval the programme's own
   rule requires.

---

## 1. Scoreboard

| Part | Delivered                                                                                                                                                                        | Evidence                                                                                                                                                            | State                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1–4  | Seller rails, pricing/checkout/payments hardening, Shield COD blocks and appeals, audit docs — landed over the earlier commits on this branch (`871e146` … `c36bd63`, `d74d746`) | `npm run test:sql` suites for inventory, ledger, RLS, place-order, kill-switch, coin funding, wallet expiry, seller plans, money authority, checkout quote, refunds | **In production** (≤143) except where noted |
| 5    | Settlement eligibility, seller payouts with two-person control, GST invoice engine, COD cash reconciliation, platform ledger — migrations **144–146**                            | `scripts/test-sql-settlement-gst.mjs` (97), `scripts/test-sql-ledger.mjs` (30), `docs/security/SELLER_SETTLEMENT_AND_TAX.md`                                        | **Staged, not applied**                     |
| 5.5  | The gap report the founder sent: verified bug by bug, and the two real money bugs fixed — **147**                                                                                | `docs/qa/BACKEND_FRONTEND_GAP_2026-12-14.md` (verdict table), `scripts/test-sql-coupon-path.mjs` (33)                                                               | **Staged, not applied**                     |
| 6    | Risk rules for the money paths, review queue, dashboard call — **148**; settlement-break sign fix — **149**; 20-case E2E; security audit; deploy rules; this report              | `scripts/test-sql-risk-rules.mjs` (34), `scripts/e2e-20-cases.mjs` (30), `docs/security/DB_API_SECURITY_AUDIT_2026-12-14.md`                                        | **Staged, not applied**                     |

Exact gate results at head `709f11a`:

```
npm run test:sql        14 suites · 492 checks · 0 failed · exit 0
npm run test:e2e        20 cases · 30 checks · 0 failed · exit 0
npm run check:db        149 migrations · 155 tables · 174 functions (155 SECURITY DEFINER) · OK
npm run parity:sql:check up to date (286 functions, 153 tables)
npm run typecheck       clean
```

---

## 2. Part 5 — settlement, payouts, tax, cash

What was actually wrong, in the founder's terms: a delivered order credited the
seller immediately with no return window; a batch could be "settled" by typing a
UTR, with no payout record and no second pair of eyes; invoices were numbers
without a tax basis; COD cash was tracked in the same bucket as gateway money; and
no single ledger could answer "what does the platform earn, and what does it owe?"

144–146 answer each:

- **144** — `ops_tax_config`, `hsn_codes`, per-line tax arithmetic
  (`gst_line_tax_paise`, inclusive and exclusive, rounded once per line),
  `issue_invoice_for_order` with the breakdown taken from the order's own lines,
  credit notes on refund, and a readiness probe that says `invoiceable = false`
  while there is no seller GSTIN. There is no e-invoice/IRP integration, and the
  docs say so rather than implying compliance.
- **145** — `seller_payout_accounts` (last four digits only; a change of details
  resets verification), `seller_payouts` (idempotency, fingerprint, attempt count,
  UTR never overwritten), a **72-hour hold** from delivery, exclusion of orders with
  an open return, **two-person control** above the configured threshold with the
  approver ≠ requester enforced by a table CHECK, one live payout per settlement
  (partial unique index), and `payouts_enabled = false` by default.
- **146** — `finance_ledger` as an append-only projection fed by triggers on
  payments, refunds, COD, settlement ledger and payouts, with
  `finance_ledger_health()` returning drift per source, and `admin_money_report()`
  separating **cash observed** from **revenue recognised** from **seller payable**
  from **paid**.

Part 5 is the batch that needs the founder's explicit yes. It has never been
applied; production money tables are untouched.

## 3. Part 5.5 — the gap report, answered

The report claimed seven bugs. Each was checked against the schema and a running
database, not against the report (`docs/qa/BACKEND_FRONTEND_GAP_2026-12-14.md`
holds the table and the report verbatim):

| Claim                                  | Verdict                                      | Basis                                                                                                                                                   |
| -------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Merchant cannot update order status | **Stale**                                    | `merchant_set_order_status` works for accept/preparing/ready; `delivered` returns `status_not_allowed`, other shop returns `not_your_order` — by design |
| 2. `ZAFFFIRST` never applies           | **Real → fixed by 147**                      | Seeded into `coupons` (017) but read from `promotions` — the code existed, the projection didn't                                                        |
| 3. Per-user limit not enforced         | **Real, worse than reported → fixed by 147** | Three uses were allowed; `promotions.used_count` was checked but never incremented                                                                      |
| 4. Rider location never written        | **Confirmed**                                | No trigger on `rider_locations`, 0 rows; app-side work                                                                                                  |
| 5. Cart totals disagree                | **Frontend**                                 | Not a server claim                                                                                                                                      |
| 6. Store id fallback invalid           | **Confirmed**                                | `str_zaff_fresh_godown` fails UUID parsing                                                                                                              |
| 7. Rating/ETA not shown                | **Frontend**                                 | Not a server claim                                                                                                                                      |

147 keeps `promotions` as a projection target of `coupons` rather than deleting
either: a trigger projects coupon changes into promotions, a guard on `orders`
enforces window/min-order/global cap/per-user cap, and a recorder writes
`coupon_redemptions` and increments `used_count`. Bugs 4–7 are **not** claimed as
fixed.

## 4. Part 6 — risk, fraud, dashboard, security

### 4.1 Risk rules (148) — built on 082/084, not beside them

084 already had profiles, an append-only weighted signal log with decay and
deduplication, configurable weights, decisions with component breakdown, and the
COD scoring engine. It scored customers only, and nothing watched the three abuses
Part 5 made possible. 148 adds:

- five configurable signals — coupon burst, refund-heavy, beneficiary change,
  payout anomaly, payment-failure burst — with thresholds next to the other Shield
  knobs in `shield_config`;
- `shield_record_signal()` / `shield_recompute_subject()`: merchants and riders are
  scored too, and an event keeps the weight it was recorded with, so recalbration
  cannot retroactively score old unverified evidence;
- money-path triggers that **swallow their own errors** — scoring can never block a
  payment, refund or order;
- `shield_review_queue()` and `admin_resolve_risk()` — what a human must look at,
  and the audited verdict that takes it off the list;
- `admin_ops_snapshot()` — money, risk, COD, integrity and tax in one call
  (`docs/ADMIN_RISK_CONSOLE.md`).

Two bugs were found by the tests and fixed before commit: the recompute initially
used the _current_ weight instead of the recorded one (an unverified signal scored
10 instead of 0), and the review queue compared timestamps, so an admin decision
made in the same transaction never removed the row.

### 4.2 The 20-case end-to-end run — and what it found

`scripts/e2e-20-cases.mjs` walks the business: place a COD order (stock reserved,
idempotent), merchant accept → prepare → ready, delivery, COD collection → 9 pm
deposit → admin verification, seller ledger credit, the 72-hour hold, batch
building, payouts disabled by default, unverified beneficiary refused, request,
self-approval refused, second admin approval, paid with UTR, overwrite refused,
ledger health, GST readiness, full refund with seller reversal, coupon once per
customer, dashboard.

Case 19 found a real defect that no unit test had: **`settlement_ledger_breaks()`
flagged a correct refund debit as broken**, because its sign rules assumed every
row was a credit. Production has zero refunds, so it had never fired — and would
have fired on the first real refund, teaching operators that the ledger alert lies.
**149** re-signs the invariant: arithmetic unconditional, `commission > gross` only
on positive credits, negative net only on credits, and a new explicit
`debit_sign_wrong` for a debit pointing the wrong way.

### 4.3 Security — verified, not asserted

`docs/security/DB_API_SECURITY_AUDIT_2026-12-14.md` reads the live project:
**126/126 public tables have RLS**, **0** `SECURITY DEFINER` functions without a
pinned `search_path`, **0** write grants to `anon`, 9 edge functions run with
`verify_jwt = false` and all 9 authenticate themselves (HMAC, shared secret, or a
verified user JWT), 26 secrets in the vault and only the public `anon` key in the
repository.

It also found eight things worth fixing, of which one is urgent: **a production SMS
test OTP (`123456=8320070695`) is valid until 2026-12-30**, a live authentication
bypass for one number. Then: `geocode_cache` lost its read policy in prod (schema
drift), `_security_audit_applied` exists in prod and in no migration, password
minimum is 6 with no breached-password check, auth audit logging to Postgres is
disabled, and `anon` may execute one trigger function. None of these was changed —
production was read, not written.

## 5. What is not done

Stated here so no reader has to discover it:

1. **144, 145, 146 and 148 are not deployed.** Production is at 143 + 147 + 149 + 150. See `docs/DEPLOY_LOG_2026-12-14.md`.
2. **Payouts ship disabled.** Neither Route nor RazorpayX is integrated; the
   lifecycle, the controls and the ledger are real, the transfer is manual.
3. **No GSTIN → `invoiceable = false`.** Invoice documents are numbered sales
   records, not filed tax invoices. `hsn_codes` is empty; e-invoice/IRP is not
   implemented.
4. **The admin risk panel is not built.** The RPCs exist and are proven; the
   screen does not (`docs/ADMIN_RISK_CONSOLE.md` §5).
5. **Gap-report bugs 5 and 7 remain app-side work**, plus 4 (rider location) and 6
   (store-id fallback) on the server/app boundary.
6. **Security findings F1–F8 are open.** F3 should be fixed before anything else
   ships.
7. **Not run here:** `gitleaks` (CI runs it), `npm audit`, `autocannon`/`lighthouse`
   load and performance tools (not installed). No claim is made about them.

## 6. Recommendation

Ship the **code**, not the money, in this order:

1. Fix **F3** (clear the SMS test OTP). One dashboard change, no schema.
2. Get approval for **144–149**, take the snapshot, apply in order, run every probe
   in `docs/DEPLOY_AND_INSTALL_RULES.md` §3, paste the output into the release note.
3. Only after that, decide on F1/F2/F6 as a small schema-hygiene migration, and
   build the app-side items (admin panel, gap-report 4–7).

The programme's own rule is the one to keep: a change is done when its probe has
been run and its output recorded — not when the deploy command returned.
