# Launch readiness — GO / NO-GO

Assessed 2026-11-26 against `main` @ `91857d9`. Every line below names what was checked and
how; nothing is assumed from a passing build.

## Verdict: **NO-GO**

Not because the app is weak — 1,028 node assertions, 77 component tests, RLS on every real
table, server-side money, verified webhooks and four languages are real. It is NO-GO
because **seven of the fifteen gates cannot be verified from this repository at all**, and
three of those are launch-critical.

## Gate board

| #   | Gate                                | Status        | Evidence / what is missing                                                                                                                                                                                                                                                                                                                                                                |
| --- | ----------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Authentication works                | ⛔ BLOCKED    | `send-sms-hook` implements Fast2SMS fully; **DLT registration** (entity + header + template) is the blocker, 1–3 working days, external                                                                                                                                                                                                                                                   |
| 2   | Authorization works                 | ✅ PASS       | RLS on every real table (132/132 verified), `grant-hygiene` blocks anon EXECUTE on money RPCs, role-gated screens (customer/seller/rider/admin)                                                                                                                                                                                                                                           |
| 3   | RLS is tested                       | ✅ PASS       | SQL tamper suites run on a disposable Postgres 16 in CI on every PR                                                                                                                                                                                                                                                                                                                       |
| 4   | Orders work end-to-end              | ⚠️ PARTIAL    | Orders, lifecycle, tracking, invoice all exist; **no E2E run has ever executed** (`.maestro` flows exist, `EXPO_TOKEN` absent)                                                                                                                                                                                                                                                            |
| 5   | Inventory cannot oversell           | 🟡 PARTIAL    | Reservation was already atomic (`SELECT … FOR UPDATE`); **expiry now exists** — `121_inventory_reservation_expiry.sql` adds a hold ledger, a `SKIP LOCKED` sweep, an invariant query, and a backfill for already-stuck stock. **26/26 assertions green** on a real Postgres (`npm run test:sql`). Still PARTIAL because the file is not deployed and no edge function calls the sweep yet |
| 6   | Payment verification is server-side | ✅ PASS       | `razorpay-webhook` verifies the signature; client success is a hint, never proof; idempotency key dedupes                                                                                                                                                                                                                                                                                 |
| 7   | Refunds are traceable               | ⚠️ PARTIAL    | Refund function + `disputes` table; no eligibility rules in one place, no customer-facing status ladder                                                                                                                                                                                                                                                                                   |
| 8   | Seller settlements reconcile        | ❌ FAIL       | **Settlement engine still does not exist** — no statement, no period close. New: `122_ledger_balance_invariants.sql` can _detect_ a broken ledger (`wallet_ledger_breaks`, `settlement_ledger_breaks`, `ledger_health`), 27 assertions green (127 gave the chain an append order, so the check stops flaking). Detection is not reconciliation                                                                                                             |
| 9   | Rider operations work               | ⚠️ PARTIAL    | Tasks + delivery OTP exist; no duty/shift state, so assignment cannot know who is on                                                                                                                                                                                                                                                                                                      |
| 10  | Customer support works              | ⚠️ PARTIAL    | Tickets + Zaffy chat; no evidence upload, no resolution history                                                                                                                                                                                                                                                                                                                           |
| 11  | Monitoring is operational           | ⚠️ PARTIAL    | `/health` merged (unverified against a live project), crash transport merged (**DSN not yet exercised**), Uptime Kuma not yet pointed at it                                                                                                                                                                                                                                               |
| 12  | Backups and restoration tested      | ❌ UNVERIFIED | No restore drill has been performed; Supabase backup retention not documented in this repo                                                                                                                                                                                                                                                                                                |
| 13  | Privacy controls                    | ⚠️ PARTIAL    | Phone redaction in logs + analytics, `auth-delete-account` exists; no consent record, no data-access request path                                                                                                                                                                                                                                                                         |
| 14  | Critical E2E tests pass             | ❌ FAIL       | The workflow itself states nothing has ever run the flows                                                                                                                                                                                                                                                                                                                                 |
| 15  | Production configuration is secure  | ⚠️ PARTIAL    | Only `EXPO_PUBLIC_*` reaches the client; live keys absent. **OTP rate limiting unverified** — SMS pumping is a real, cheap attack in India                                                                                                                                                                                                                                                |

## The four things only the founder can unblock

1. **DLT registration** — start today; everything about login waits on it.
2. **Razorpay KYC → live key** — secrets then go to Supabase, webhook registered _after_ the secret.
3. **`EXPO_TOKEN` + one EAS build** — without it, gate 4 and gate 14 stay red forever.
4. **Sentry DSN in the build, then crash one release on purpose** — "wired" is not "proven".

## What I would fix before a pilot in Makrana (ordered)

1. Inventory reservation + expiry sweep (gate 5) — the only _correctness_ failure on the board.
2. Ledger balance invariant test — proof the money is balanced, not a feeling.
3. One Maestro journey in CI (gate 14).
4. OTP rate-limit verification (gate 15).

Everything else can be live with a human watching, which is exactly what a pilot is.

## Honest note on compliance

`docs/compliance/compliance-checklist.md` lists what applies (Consumer Protection
E-Commerce Rules, GST invoicing, DPDP, Legal Metrology, FSSAI, pharmacy licensing before
Zaff Meds). **None of it is certified here.** Anything labelled "flag" needs a qualified
lawyer or CA, not an engineer's opinion.
