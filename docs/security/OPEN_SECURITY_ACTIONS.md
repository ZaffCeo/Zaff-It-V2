# Open security actions — the list we agreed to come back to

Recorded **2026-12-15**, after the 156 hardening pass. Nothing here is fixed.
Each row says what is wrong, where the switch is, and how to prove it is done.

Status legend: 🔴 open · 🟡 accepted risk (decided, not forgotten) · 🟢 closed

## 1. Dashboard / Management-API only — the database cannot reach these

The connector's `update_auth_config` does not expose these fields and no `auth`
column holds them. `public.security_posture()` reports them as
`auth_config_not_checkable_here`, so they can never quietly look green.

| | finding | current value | action |
|---|---|---|---|
| 🔴 | **F3 — SMS test OTP is an auth bypass** | `sms_test_otp = "123456=8320070695"`, valid until **2026-12-30** | Authentication → Providers → Phone → clear **Test OTP** (or `PATCH /v1/projects/mglypwlmwzktxnvlomke/config/auth` with `sms_test_otp` unset) |
| 🔴 | **F4 — weak passwords allowed** | `password_min_length = 6`, `password_hibp_enabled = false` | Same page → minimum length **8+**, enable HaveIBeenPwned check |
| 🔴 | **F5 — no auth audit trail** | `audit_log_disable_postgres = true` | Same page → disable "Disable Postgres audit logs" |
| 🔴 | Bot signups / OTP farming | `security_captcha_enabled = false` | Enable hCaptcha/Turnstile on signup + OTP |
| 🔴 | Sessions never expire | `sessions_timebox = 0`, `sessions_inactivity_timeout = 0` | Set a timebox (e.g. 30 days) and an inactivity timeout |
| 🔴 | Password change without re-auth | `security_update_password_require_reauthentication = false` | Enable it |

**F3 blast radius today:** one account holds that phone
(`30e0a8c0-570e-4710-8407-8bba5a7387dc`), it is **not** an admin, and it has no
role grants — the bypass yields a normal customer session (that person's orders,
addresses, wallet), not platform control. Still an account takeover of one person.

**Do not** solve F3 by disabling phone auth: that kills the product's primary
login. Clear the test OTP.

## 2. Open in code — no dashboard needed, just not done yet

| | finding | why it is open | where |
|---|---|---|---|
| 🔴 | `cart-preview` and the other read paths have no limiter | 156 put a limit on order **writes** only; reads can still be hammered | `supabase/functions/cart-preview`, `_shared/rateLimit.ts` |
| 🔴 | No load shedding | Under pressure nothing returns 503 early; the queue just grows | edge layer |
| 🔴 | No edge body-size cap / WAF rule of ours | Platform defaults only, never tested | edge/hosting config |
| 🔴 | Per-instance limits multiply | 20 isolates = 20× the in-memory limit | `_shared/rateLimit.ts` |
| 🔴 | `max_connections = 60` | Timeouts now protect survivors, but the ceiling itself is unchanged | Supabase compute plan |

## 3. Accepted risk — decided, with the reason

| | item | why accepted |
|---|---|---|
| 🟡 | `reviews_read_all` (`using(true)`, anon+authenticated) | Exposes a reviewer's UUID and nothing else (no email, phone or address); the table holds 0 rows; revoking it from `anon` would blank reviews for guests. Revisit if reviews ever carry free text that needs moderation state. |
| 🟡 | 9 anon-executable SECURITY DEFINER functions (`is_admin`, `has_role`, `search_products`, `welcome_coin_offer/preview`, …) | All read-only; several are called **inside** RLS policies, so they must stay executable. |
| 🟡 | 12 tables with RLS and no policy | Deny-all by design (RPC / service-role only), listed by `check:db`. |
| 🟡 | 9 edge functions with `verify_jwt = false` | Each authenticates its own caller (webhooks, hooks). Documented; do not "fix". |

## 4. Verify the whole list in 30 seconds

```sql
-- repository/DB invariants that 156 closed
select public.security_posture();

-- F3: is the test OTP still set?
select sms_test_otp, sms_test_otp_valid_until from auth.config;   -- via dashboard if the column is not exposed

-- which account the test OTP would open
select id, phone from auth.users where phone like '%8320070695%';
```

## 5. Separate queue, not security — tracked so it is not lost either

Money migrations **held on purpose**, one file per session, probes between files:

* **144** GST invoice engine · **145** seller payouts (largest) · **146** finance
  ledger (**after** 145 — `payout_id` FK, `trg_fl_on_payout`) · **148** admin risk
  console (**after** all three — it calls their functions). ~2 600 lines.

Also still true from this session: **production has no coin funding engine**
(090/129 were never applied) — coins are not linked to collected money there.
That is a finance decision, not a bug fix.

## References

* `docs/security/HARDENING_2026-12-15.md` — what 156 closed, with probes.
* `docs/security/EDGE_ABUSE_CONTROLS_2026-12-15.md` — the IP/ACCOUNT checklist.
* `docs/security/DB_API_SECURITY_AUDIT_2026-12-14.md` — the original F1–F8 audit.
