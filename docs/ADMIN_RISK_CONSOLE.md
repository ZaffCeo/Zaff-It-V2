# The admin risk console — one call, one queue, one verdict

Part 6's admin surface is a database contract, and this document is its
specification. It is deliberately not a screen design: the mobile app's admin area
(`apps/mobile/src/features/admin/`) already has an ops board, a COD panel, a
kill-switch panel and a Shield review queue (`useShieldReviews`, `resolve_review`);
what it did not have was (a) a single call that answers "is anything wrong right
now?" and (b) a place where a _risk_ verdict can be given and remembered. Those two
are now `admin_ops_snapshot()` and `admin_resolve_risk()` in migration 148.

**Status, stated plainly:** the RPCs are implemented and proven
(`scripts/test-sql-risk-rules.mjs`, 34 checks; `scripts/e2e-20-cases.mjs`, case 20).
The app panel that renders the snapshot is **not built** — it is app-side work in
the same category as the two open frontend items in
`docs/qa/BACKEND_FRONTEND_GAP_2026-12-14.md`. Nothing here claims otherwise.

---

## 1. `admin_ops_snapshot()` → one JSONB, admin only

Real output, from a fresh database (`select public.admin_ops_snapshot();`):

```json
{
  "generated_at": "2026-12-14T19:49:12.362+00:00",
  "money": {
    "net_cash_7d_paise": 0,
    "revenue_7d_paise": 0,
    "seller_payable_paise": 0,
    "payouts_awaiting_approval": 0,
    "payouts_enabled": false
  },
  "risk": {
    "high_profiles": 0,
    "open_reviews": 0,
    "cod_restricted": 0,
    "signals_24h": 0
  },
  "cod": { "unmatched_orders": 0, "pending_deposits": 0 },
  "integrity": {
    "finance_ledger": {
      "cod_drift": 0,
      "payout_drift": 0,
      "refund_drift": 0,
      "payment_drift": 0,
      "settlement_payout_drift": 0
    },
    "settlement_breaks": 0,
    "wallet_breaks": 0
  },
  "tax": { "invoiceable": false, "products_without_hsn": 161 }
}
```

Why these five blocks and not twelve numbers scattered across screens:

- **money** is the window an operator judges the day by. `net_cash` and `revenue`
  are different numbers on purpose (cash observed vs revenue recognised), and
  `seller_payable` is money owed to somebody else, not revenue.
- **risk** is the only place the fraud engine appears at all. A console that shows
  raw signals trains nobody; the counts that matter are "how many subjects are
  high/critical", "how many decisions await a human", "how many customers are
  COD-restricted right now", and "how many signals arrived in the last day"
  (a sudden jump is the interesting event, more than any absolute number).
- **cod** is the cash the platform is holding for riders. Unmatched orders and
  pending deposits are both "money that left a customer and has not arrived
  anywhere yet".
- **integrity** is not a metric, it is a verdict: every `*_drift` compares a
  derived total against the ledger that is supposed to equal it. Zero is the only
  acceptable value, and `admin_ops_snapshot()` returning non-zero means stop
  everything else.
- **tax** is a readiness flag, not a revenue figure. `invoiceable = false` with
  `products_without_hsn = 161` is the honest state of GST today.

If a block's underlying function is unavailable, the whole call fails — by design.
A dashboard that hides a missing probe behind a default of `0` is worse than one
that errors.

## 2. `shield_review_queue(limit)` → what a human must look at

Returns `order_id, order_number, customer_id, score, band, decision, reasons,
age_hours` for engine decisions of `manual_review`, `restrict_cod` or
`confirm_required` in the last 14 days, **excluding any order an admin has already
ruled on**.

The exclusion is the part that was wrong first time: it compared timestamps, and an
engine row and an admin row created in the same transaction share `now()`, so a
resolved order stayed in the queue forever. The test caught it; the fix is "an
admin decision exists", not "a later one exists".

## 3. `admin_resolve_risk(order_id, decision, note)` → the verdict

- `decision` must be one of `allow`, `confirm_required`, `manual_review`,
  `restrict_cod`.
- Writes a `shield_risk_decisions` row with `decided_by = 'admin'`, so the engine's
  original reasoning stays visible next to the human's.
- `restrict_cod` calls `set_cod_restriction()` with the configured
  `restriction_days`, so the verdict has the same effect as the engine's.
- Writes `audit_logs` (`action = 'risk_decision'`). A verdict with no audit trail is
  an opinion.

## 4. Signals an operator can record by hand

`shield_record_signal(subject_type, subject_id, signal, order_id, metadata,
verified)` — admin only, refuses unknown signals and wrong subject types, and
**records unverified evidence with weight 0**. An event keeps the weight it was
recorded with: recalibrating `shield_signal_weights` changes future scoring, not
history, so a past decision can still be explained.

The five new signals and their defaults:

| Signal                      | Subject  | Weight | Cap | Raised by                                      |
| --------------------------- | -------- | ------ | --- | ---------------------------------------------- |
| `coupon_use_burst`          | customer | 10     | 2   | 3+ coupon orders in 24 h                       |
| `refund_heavy`              | customer | 15     | 2   | refunded ≥ 40 % of captured value, ≥ 2 refunds |
| `beneficiary_change_recent` | merchant | 20     | 1   | payout account details changed                 |
| `payout_amount_anomaly`     | merchant | 20     | 1   | payout > 3× the seller's own paid average      |
| `payment_failure_burst`     | customer | 10     | 2   | 3+ failed payments in 24 h                     |

Every money-path trigger swallows its own exceptions (`RAISE WARNING`,
`RETURN NEW`): a coupon order that cannot be scored is still placed. The one thing
risk may block is COD, and only through `compute_cod_risk`'s decision, never from a
trigger.

## 5. Wiring it into the app (the outstanding work)

1. `apps/mobile/src/features/admin/api/riskConsole.ts` — one `rpc('admin_ops_snapshot')`,
   one `rpc('shield_review_queue', { p_limit: 50 })`, typed against the shapes above.
2. `hooks/useRiskConsole.ts` — `useScreenLoad` like `useOpsBoard`, with the same
   `OFFLINE_MESSAGE` handling.
3. A panel beside `CodShieldPanels.tsx`: integrity first (red if any drift ≠ 0),
   then the queue, then money/tax as read-only context.
4. The verdict button calls `admin_resolve_risk` and refetches the queue; do not
   optimistically remove the row — the server decides what leaves the queue, which
   is exactly the bug described in §2.
