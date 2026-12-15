# Deploy log — 2026-12-14

Three migrations went to production `mglypwlmwzktxnvlomke`. Four did not. This is
what was applied, with the probe output, and why the rest was held.

**Snapshot first:** `infrastructure/audit/backups/2026-12-14-parts5-6-pre.json`
(orders 11, payments 11, captured ₹74, refunds 0, settlement ledger 3 rows
₹195, batches 3 ₹195, rider COD deposit 1 ₹74, wallet 16 rows, 5 stores,
1 coupon, 1 promotion).

## Applied

| Migration                               | Runner name                         | What it changed                                                                                                                                              |
| --------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **147** `live_coupon_path`              | `live_coupon_path_147`              | `sync_coupon_to_promotion()`, projection trigger on `coupons`, backfill, coupon guard + redemption recorder on `orders`                                      |
| **149** `settlement_break_signs`        | `settlement_break_signs_149`        | `settlement_ledger_breaks()` re-signed: refund debits are no longer "broken credits"                                                                         |
| **150** `security_audit_reconciliation` | `security_audit_reconciliation_150` | `geocode_cache` read policy restored; `_security_audit_applied` formalised (admin-read, rows kept); `anon` EXECUTE revoked on `trg_rider_payout_on_assigned` |

147 and 149 are independent of 144–146: 147 touches only `coupons`, `promotions`,
`coupon_redemptions` and `orders`; 149 only replaces one read-only function. That
is why they could ship alone without leaving the schema half-migrated.

## Probe output (run against production, not the harness)

```sql
-- 147
select count(*) from pg_proc ... ('sync_coupon_to_promotion','trg_coupons_sync_promotion',
                                  'trg_order_coupon_guard','trg_order_coupon_record');  -- 4
select count(*) from pg_trigger ... ;                                                    -- 3
select count(*) from promotions where upper(code)='ZAFFFIRST'
   and discount_type='flat_paise' and discount_value=5000 and min_order_paise=19900;      -- 1
select validate_coupon('ZAFFFIRST', 50000) ->> 'valid';                                   -- true

-- 149
select count(*) from settlement_ledger_breaks();                                          -- 0
select position('debit_sign_wrong' in pg_get_functiondef(...)) > 0;                       -- true

-- 150
select count(*) from pg_policies where tablename='geocode_cache';                         -- 1
select count(*) from pg_policies where tablename='_security_audit_applied';               -- 1
select count(*) from _security_audit_applied;                                             -- 3 (kept)
select has_function_privilege('anon','public.trg_rider_payout_on_assigned()','EXECUTE');   -- false
```

The two bugs the founder reported as 2 and 3 are now fixed **in production**, not
just in a branch: `ZAFFFIRST` exists in the table the live checkout reads
(`promotions`, `flat_paise` 5000, min order ₹199, cap 1000), and the per-customer
limit is enforced by a `BEFORE INSERT` trigger on `orders`, with the redemption
recorded afterwards so the next check is real.

## Not applied, and why

| Migration                      | Reason                                                                                                                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **144** GST invoice engine     | Money and tax documents. Needs the explicit approval the programme's own rule requires for money changes.                                                                                                                                        |
| **145** Seller payouts         | Same, and it is the largest migration (970 lines).                                                                                                                                                                                               |
| **146** Finance ledger         | Same — it installs triggers on every money table.                                                                                                                                                                                                |
| **148** Risk rules + dashboard | Depends on 144–146 (`admin_money_report`, `tax_config_readiness`, `finance_ledger_health`, `seller_payouts`, `ops_seller_fee_config` already present). Applying it first fails with "function does not exist" — the harness showed exactly that. |

The held batch is also the one where a single transcribed statement could change
money behaviour silently. Applying ~2 600 lines of DDL through a tool call in one
pass is the same failure mode as the truncated edge-function body that produced a
corrupt `razorpay-webhook` v29. It gets its own session, one file at a time, with
the probes between files.

## Blocked

**F3 — the production SMS test OTP (`123456=8320070695`, valid to 2026-12-30)
could not be cleared from here.** It is not in any `auth` table column
(`information_schema` has no `sms_test_otp`), and the connector's
`update_auth_config` schema does not expose the field. It must be cleared in the
Supabase dashboard (Authentication → Providers → Phone → test OTP) or by
`PATCH /v1/projects/<ref>/config/auth` with `sms_test_otp` unset. Until then the
bypass is live.

## State after this deploy

Production = **143 + 147 + 149 + 150**, then 151/152/153 on 2026-12-15 (see
`docs/DEPLOY_LOG_2026-12-15_welcome_coins.md`). `payouts_enabled` is still `false`; no
money moved; no edge function was redeployed.
