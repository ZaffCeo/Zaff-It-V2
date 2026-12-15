# Hardening pass — 2026-12-15 (migration 156)

Production `mglypwlmwzktxnvlomke`. Everything below was **applied** and then
verified by query, not by intent. One call now answers "is it still true?":

```sql
select public.security_posture();
-- {"ok": true, "trigger_functions_exposed_to_anon": 0, "anon_can_call_mutators": 0,
--  "api_roles_without_statement_timeout": 0, "order_rate_limit_trigger": 1,
--  "upload_policy_scoped_to_store": 1, "definer_functions_unpinned_search_path": 0,
--  "tables_rls_no_policy": 12, "auth_config_not_checkable_here": [...]}
```

## Closed in this pass

### 1. Twenty SECURITY DEFINER functions were reachable by `anon`

PostgREST publishes every executable function as `/rest/v1/rpc/<name>`, and
**trigger bodies were among them** — `trg_order_coupon_guard`,
`trg_order_coupon_record`, `trg_seller_earnings_on_delivered`,
`trg_coupons_sync_promotion`, `trg_notify_push_sweep`, `handle_new_user`,
`orders_service_hours_guard`, `record_price_change`,
`referrals_on_first_order_delivered`. Each was an endpoint that ran a trigger
body outside its trigger.

Closed **by rule, not by list**: every `public` function whose return type is
`trigger` is revoked from `PUBLIC`, `anon` and `authenticated` — so a trigger
function written next year cannot inherit the gap. Verified: `0` exposed.

### 2. Two mutating helpers were anon-callable

`assign_zaff_product_id()` writes product identity; `request_order_return()`
opens a return against an order. Both revoked from `anon`
(`request_order_return` stays available to `authenticated`, where the body checks
ownership).

### 3. The timeouts that made "timeout" meaningless

| before | after |
|---|---|
| `statement_timeout = 120s` for every API statement | `anon` 5s, `authenticated` 10s |
| `idle_in_transaction_session_timeout = 0` | 15s for `anon`, `authenticated`, `authenticator` |

`service_role`, the migration role and the SQL editor keep their own budget, so
cron jobs and deploys are unaffected. `max_connections = 60` is now survivable
because an abandoned transaction gives its connection back.

### 4. The money path had no limiter

A `BEFORE INSERT` trigger on `orders` now runs the existing atomic
`check_rate_limit` for the customer: **20 orders per 10 minutes**. Because it is
a trigger, every writer is covered — `create_order`, `create_checkout_order`, and
anything written later. The refusal is `RATE_LIMITED` with the hint *"Nothing was
charged"*, and the test proves the 21st insert is refused while the first 20
stand.

### 5. `product-images` uploads trusted "somebody is logged in"

`product_images_auth_upload` allowed **any authenticated user to write any path**
in the bucket — a customer could write into a merchant's folder. It now requires
the first path segment to be a store the caller owns, the caller's own uid, or an
admin. `UPDATE` is limited to the object's owner or an admin; public read is
unchanged (the bucket is public by design).

Also: **these storage policies existed only in production and in no migration** —
a rebuild from this repo produced a bucket with no policies at all. They are now
in `156_security_hardening.sql`, so the repo is the source of truth.

## Verified state after the pass

| check | value |
|---|---|
| tables without RLS | **0** of 126 |
| anon-write policies | 1 — and it is `webhook_events_deny_all` (`false`) |
| anon-executable definer functions left | 9, all read-only (`is_admin`, `has_role`, `search_products`, `welcome_coin_offer/preview`, …) — several are used *inside* RLS policies and must remain callable |
| definer functions with unpinned `search_path` | 0 |
| tables with RLS but no policy | 12 — deny-all by design (RPC/service-role only) |

## Not fixable from here — and exactly what to click

> Tracked as open items in **`docs/security/OPEN_SECURITY_ACTIONS.md`** ("isko yaad rakho
> badme dekhege") — that file is the list to come back to, this section is the reason.

These live in GoTrue's configuration. The connector's `update_auth_config` does
not expose these fields, and the database has no column for them. They are
reported as `auth_config_not_checkable_here` on purpose, so they never look green.

| finding | current value | what to do |
|---|---|---|
| **F3 — SMS test OTP** (auth bypass) | `sms_test_otp = "123456=8320070695"`, valid to **2026-12-30** | Dashboard → Authentication → Providers → Phone → clear *Test OTP*. Or `PATCH /v1/projects/mglypwlmwzktxnvlomke/config/auth` with `sms_test_otp` unset. |
| **F4 — weak passwords** | `password_min_length = 6`, `password_hibp_enabled = false` | Same page → minimum length **8+**, enable "Check against HaveIBeenPwned". |
| **F5 — no auth audit trail** | `audit_log_disable_postgres = true` | Same page → disable "Disable Postgres audit logs". |
| Bot signups | `security_captcha_enabled = false` | Enable hCaptcha/Turnstile on signup + OTP. |
| Sessions never die | `sessions_timebox = 0`, `sessions_inactivity_timeout = 0` | Set a timebox (e.g. 30 days) and inactivity timeout. |
| Password change without re-auth | `security_update_password_require_reauthentication = false` | Enable it. |

**Exposure of F3 today:** exactly one account holds that phone
(`30e0a8c0-570e-4710-8407-8bba5a7387dc`), it is **not** an admin, and no role
grants are attached to it — so the bypass yields a normal customer session
(their orders, addresses, wallet), not control of the platform. It is still an
account takeover of that one person, and it stays open until the OTP is cleared.

## What I did not do on purpose

* **Did not disable phone auth.** Turning `external_phone_enabled` off would kill
  the test OTP — and the product's primary login with it. That is a product
  decision, not a hardening step.
* **Did not touch `reviews_read_all`.** It exposes a reviewer's UUID and nothing
  else (no email, no phone, no address), the table holds 0 rows, and revoking it
  from `anon` would blank reviews for guests. Recorded as accepted risk, not
  silently "fixed".
* **Did not blanket-revoke `EXECUTE` on `public` functions.** RLS policies call
  `is_admin()`, `has_role()` and friends *as the querying role*; a blanket revoke
  would break RLS itself. The revokes are targeted and rule-based instead.
