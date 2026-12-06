# Pre-launch security checklist

**Last updated:** 2026-12-02 · **Owner:** founder · Detail: [`AUDIT_2026-12-02.md`](./AUDIT_2026-12-02.md)

Everything marked ✅ has been verified against the **live production database**, not just in
code. Anything not ✅ is a real gate — not a note.

---

## ✅ Closed and verified in production

| Item | Evidence |
|---|---|
| Demo sign-in unreachable in release builds | `__DEV__` gate (`__DEV__` is a Metro compile constant — false in every release bundle) |
| Demo backend accounts gone | 2 demo users deleted from `auth.users` (39 → 37); `signInWithPassword` path + its constants removed from code |
| Anonymous DB writes blocked | anon-writable tables **73 → 0** |
| Guest browsing still works | anon reads **70 → 70**; live check: 4 stores / 19 products / 2 zones / 6 categories |
| Privileged RPCs locked to service_role | 8 RPCs, anon EXECUTE **9 → 0** (incl. `escalate_stale_delivery_tasks`, the payout inflator) |
| No `PUBLIC`-role RLS policies | **26 → 0** (11 user-data tables scoped `TO authenticated`) |
| Customer↔customer isolation | **empirically proven** — `infrastructure/tests/cross_tenant_rls.sql`, green against prod |
| Admin self-promotion | **proven blocked** — `insufficient_privilege` |
| Webhook replay | 3 UNIQUE constraints + `deduplicated` flag + timing-safe HMAC |
| Price/stock tampering | price read from `store_products` server-side; `reserve_inventory()` raises on shortfall |
| Duplicate orders | idempotency replay returns the original; cross-customer reuse raises |
| Referral / coupon abuse | self-referral, device-hash, per-user limits all enforced server-side |
| Secrets in git | Gitleaks clean + 5 project-specific rules |
| CI covers the above | `security-check.mjs` + `check-db-invariants.mjs` wired into `ci.yml` |

---

## 🔴 Must do before public launch

| # | Action | Why it blocks |
|---|---|---|
| 1 | **Get CI actually running.** PR #103/#104/#105 have **zero** GitHub Actions runs — the queue never executed them. | Every gate above is *local*. If the workflow has never run on a PR, nothing has been proven about the pipeline itself. |
| 2 | **Rotate any secret that was ever pasted in chat or a screenshot.** | Rotation is cheap; assuming nothing leaked is not. |
| 3 | **Confirm `EXPO_PUBLIC_DEMO_OTP` and `EXPO_PUBLIC_ENV` are unset in the production deployment.** | Belt-and-braces on top of `__DEV__`. If either appears, demo mode re-arms in dev builds. |
| 4 | **`EXPO_PUBLIC_RAZORPAY_KEY_ID` must exist before any paid launch.** | It is absent from the production env today → checkout cannot open the Razorpay SDK. |
| 5 | **SMS gateway: set `FAST2SMS_API_KEY` + `SEND_SMS_HOOK_SECRET`, then flip `sms_autoconfirm` to false and `rate_limit_sms_sent` 30 → 5.** | Until then, any phone number can be "confirmed" without an OTP, and SMS-toll abuse is possible once a provider is live. |
| 6 | **Enable passkey** in the Supabase dashboard (`passkey_enabled` + `webauthn_rp_id` + origins). | Cannot be set via the API/connector. Already on your list. |

---

## 🟡 Do before merchant / rider onboarding

| # | Action |
|---|---|
| 7 | Extend `cross_tenant_rls.sql` with **merchant→merchant** and **rider→unassigned-order** cases (needs seeded merchant + rider fixtures). Those two remain policy-source-only. |
| 8 | Re-run `065` + `066` + **`073` + `074` + `075`** after any database restore from a pre-2026-12-06 backup — a restore reverts the grants and policy scoping. `public._security_audit_applied` records what 065/066 applied; the 073–075 verify queries are at the bottom of each file. **2026-12-06 audit:** anon could EXECUTE `zaffy_cache_store` (SECURITY DEFINER, no auth check → anonymous cache poisoning), could TRUNCATE 72/105 tables, and every signed-in user could call `escalate_stale_delivery_tasks` / `build_seller_settlements` / `settle_delivered_order_inventory`. All fixed live; root causes are now gated by `npm run verify` → `grants`. |
| 9 | Decide the biometric-lock scope (whole app vs wallet/settlement only) and wire `services/appLock.ts` into the navigator — see [`APP_LOCK.md`](./APP_LOCK.md). |

---

## 🟢 Accepted risks (deliberate, documented)

| Item | Why it is acceptable today | Re-evaluate when |
|---|---|---|
| `cross-spawn@7.0.6` advisory | Build tooling only — never enters the app bundle. Fix is a breaking major bump. | Next Expo SDK upgrade |
| `password_min_length = 6`, HIBP off | App is OTP-first; password auth exists only for internal/demo use, and that account is deleted. | The moment a customer-facing password login is offered |
| CSP not set on web | Needs live-preview tuning; HSTS / nosniff / X-Frame-Options / Permissions-Policy already shipped. | Before any paid web traffic |
| No WAF / bot protection | Token-gated endpoints are safe; signup is limited only by Supabase's own limiter. | Before marketing spend |
| `sms_autoconfirm = true` | This is what makes the OTP flow work *without* a gateway. Superseded by item 5. | Gateway go-live |

---

## How to re-verify in one command

```bash
node scripts/check-db-invariants.mjs   # migrations, RLS, grants, test-file sanity
node scripts/security-check.mjs        # app-code regressions
DATABASE_URL=... node scripts/run-rls-tests.mjs   # live cross-tenant proof
```

All three are wired into CI (except the last — it needs `DATABASE_URL`).
