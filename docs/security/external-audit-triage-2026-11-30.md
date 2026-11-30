# External Repository Audit — Triage (2026-11-30, Wave 19)

Source: Drive upload `zaff-repository-audit.md` (CodeRabbit deep repo audit,
revision `d2a8de1`, 2026-11-28). Every finding was re-verified against the
CURRENT tree (main `bc5264e`) before disposition. All High items are fixed and
deployed/applied live in this wave.

| # | Severity | Finding | Status at triage | Disposition |
| --- | --- | --- | --- | --- |
| 1 | High | QA bridge sets source-visible deterministic passwords (`QaBridge-{role}-2026!Session`) on allowlisted accounts; prod has `external_email_enabled: true`, so anyone with repo access could sign in as any QA account **incl. admin** | VALID — live-critical | ✅ FIXED: all 29 `@zaff-qa.test` auth users' passwords rotated to random bcrypt (SQL, 2026-11-30), refresh tokens + sessions revoked; `qa-auth-bridge` now generates a RANDOM per-call password (`crypto.randomUUID` pair) — no source-derived credential exists anymore; bridge stays token-gated (`x-qa-token` + phone allowlist). |
| 2 | High | `report_service_no_show` / `mark_service_satisfied` read-then-write without row lock → concurrent no-shows double-credit the wallet | VALID | ✅ FIXED (migration 060 live): `SELECT … FOR UPDATE` + conditional transition + `GET DIAGNOSTICS` row-count check; the ₹50 compensation credits ONLY when THIS call performed the accepted→open transition. |
| 3 | High | Razorpay webhook acknowledged events despite DB errors / missing records; refund writes unchecked | PARTIAL (H7/H9 error-propagation fixes already shipped earlier; lookup errors were still silent) | ✅ FIXED: all 6 webhook lookups now destructure + propagate errors (500 → Razorpay retries); a captured event for an UNKNOWN Razorpay order writes an `audit_logs` reconciliation breadcrumb (`webhook_unmatched_payment`) instead of vanishing. |
| 4 | High | Account deletion fails after anonymizing users with order history (`orders.customer_id`/payments `ON DELETE RESTRICT`); address/audit errors ignored | VALID | ✅ FIXED: retention-aware flow — preflight references FIRST, addresses removed error-checked before any anonymization, then (a) financial history present → identity dies (auth email/phone scrambled + `ban_duration` 876000h; sessions expire ≤1h), profile anonymized, audit recorded; (b) no history → hard `deleteUser` as before. |
| 5 | High | `verification_requests` INSERT policy + grant let any authenticated user forge `status='approved'` rows | VALID (client uses RPCs only) | ✅ FIXED (060 live): INSERT policy dropped, INSERT grant revoked — submission only via `submit_verification_request`. Live probe: direct insert → `insufficient_privilege`. |
| 6 | High | `merchants_update_owner_or_admin` allowed owner to update whole row incl. `kyc_status`, `commission_bps`, `is_active` | VALID | ✅ FIXED (060 live): column-level grants — owners can update business fields only (`business_name, legal_name, gstin, fssai_license, phone, email`); KYC/commission/active flags now admin-only. Live probe: `kyc_status` UPDATE grant = 0. |
| 7 | High | Checkout idempotency replay compares only customer/store/payment-method; payload hash never persisted; client key ignored `applyWallet` | VALID | ✅ FIXED: `orders.payload_hash` column (060); `checkout-create-order` persists the canonical SHA-256 of the full parsed payload and hard-409s on hash mismatch (legacy rows backfilled); client regenerates the Idempotency-Key when `applyWallet` toggles. |
| 8 | Medium | `UNIQUE (user_id, kind, status)` blocked a SECOND verification rejection | VALID | ✅ FIXED (060 live): full constraint dropped; partial pending index (`uq_verification_pending`) retained. |
| 9 | Medium | Fresh deployments: README stops at migrations 001–004; deploy manifest missing 4+ functions; several fns would flip `verify_jwt` on deploy | VALID | ✅ FIXED: `functions:deploy` now lists ALL 15 functions with correct `--no-verify-jwt` flags; README database section rewritten (full ordered 001→060 apply, `docs/database-migrations.md` canonical). |
| 10 | Medium | Production build defaults to demo OTP (eas.json production profile lacked gates) | PARTIAL (client `EXPO_PUBLIC_ENV` gate + profile env shipped in Wave 18) | ✅ HARDENED: production profile now also pins `EXPO_PUBLIC_DEMO_OTP=false` (fails closed even if the env gate changes). EAS project ID remains a placeholder — needs the founder's real EAS account value before store build. |
| 11 | Medium | CI: `npm install` (no lockfile), shared tests + lint not run | VALID (deno gate already fails on any fn except 2 documented whitelist entries) | ✅ FIXED: CI now `npm ci --legacy-peer-deps`, runs shared unit tests (`node --test`, 13/13) and ESLint. |
| 12 | Medium | npm audit: 1 high (zod GHSA-mrhx-c7xc-m3w5 — fix = zod v4, breaking) + 3 moderate (Expo/minimatch chain) | VALID, mitigated | ⚠️ TRIAGED: upgrade deferred (breaking, own wave). Exposure mitigated at the parse boundary: `cart-preview` now 413s bodies > 200 KB before zod parse (checkout already guarded, items capped ≤100, quantity ≤50); mobile uses zod only on its OWN form input, not attacker-controlled bulk. |

## Verification performed this wave

- Live probes: forged verification insert → `insufficient_privilege`; `orders.payload_hash` present; `verification_requests_one_pending` gone; `kyc_status` column grant revoked; 29 QA passwords rotated + 4 refresh tokens + 3 sessions revoked.
- `deno check` 0 errors on all 5 patched functions; `tsc --noEmit` 0; shared tests 13/13; harness suites green.
- Deployed v-next: `qa-auth-bridge`, `razorpay-webhook`, `auth-delete-account`, `checkout-create-order`, `cart-preview`.

## Deferred (explicit)

1. **Zod v4 + Expo 58 upgrades** — breaking majors; own wave with EAS rebuild + regression pass.
2. **EAS project ID placeholder** — requires founder's EAS account.
3. **Isolated test project for QA identities** — the bridge is token-gated and now creates one-time random credentials; moving QA entirely off prod is a founder decision (live E2E currently depends on prod QA users).
