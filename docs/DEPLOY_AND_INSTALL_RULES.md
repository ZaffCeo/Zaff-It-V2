# Install and deploy rules

This is the checklist a release follows. It is written from what this repository
actually contains — the migrations, the edge functions, the Cloudflare Worker and
the quality gates — not from a generic template. If a rule here is ever bypassed,
the release note has to say so and why.

**Current production state (2026-12-14, after the first Part 6 deploy):**
migrations 001–143, **147, 149 and 150** applied. **144, 145, 146 and 148 are not**
— see `docs/DEPLOY_LOG_2026-12-14.md` for what shipped, the probe output, and why
the money batch was held. Edge functions live as listed in
`docs/security/DB_API_SECURITY_AUDIT_2026-12-14.md`; `payouts_enabled = false`.

---

## 1. The five rules

1. **A migration is applied once and never edited.** Every file in
   `infrastructure/database/` is append-only history. A correction is a new
   migration (`149_settlement_break_signs.sql` exists because `122` had a
   sign error — it replaces the function rather than editing it).
2. **Money changes reach production only with a snapshot taken first, and only
   with explicit approval.** The snapshot is the money tables plus counts, written
   to `infrastructure/audit/backups/<date>-<batch>-pre.json`. Without it there is
   nothing to compare after the fact.
3. **Prove it locally before it touches production.** Local means the PGlite
   harness, not a branch of the production project: `npm run test:sql` (14 suites),
   `npm run test:e2e` (20 business cases), `npm run check:db`, `npm run
parity:sql:check`.
4. **No secret in the repository.** Credentials go to the project vault
   (`list_secrets` shows names only). The single exception is the Supabase `anon`
   key, which is public by design and protected by RLS — see
   `docs/security/DB_API_SECURITY_AUDIT_2026-12-14.md` §3.
5. **A deploy is not done when it returns 200.** It is done when the probes in §4
   have been run and their output pasted into the release note.

---

## 2. Fresh install (a new database)

```bash
# 1. schema + seed, in filename order
npm run check:db            # static: migrations parse, invariants hold, 149 files
npm run test:sql            # the harness applies every migration to real Postgres

# 2. against the new project
supabase link --project-ref <ref>
supabase db push            # applies infrastructure/database/*.sql in order

# 3. edge function secrets (names from the audit's inventory)
supabase secrets set --env-file ./supabase/.env.secrets

# 4. functions
for f in supabase/functions/*/; do supabase functions deploy "$(basename "$f")"; done
```

Notes that have bitten before:

- `010_operations_integrity.sql` needs the `pg_cron` extension. On a bare
  Postgres (or the test harness) it fails with `extension "pg_cron" is not
available`; on Supabase it applies. That failure is expected outside Supabase
  and is not a regression.
- `verify_jwt` is per function and must match the table in the security audit.
  Do not "fix" a 401 by turning it off; three functions are off because they do
  their own check, and the rest should stay on.
- Seeded catalogue data is large. `check:db` verifies the seed parses; it does not
  verify that a particular product exists in a particular store.

---

## 3. Deploying a migration batch

The batch being staged is **144 → 149** (GST invoice engine, seller payouts,
finance ledger, the live coupon path, risk rules + dashboard, and the settlement
break sign fix).

```bash
# 1. green locally
npm run test:sql && npm run test:e2e && npm run check:db && npm run parity:sql:check

# 2. snapshot the money tables  ← never skipped for money work
#    Read-only SELECTs through the Supabase connector, shaped like
#    infrastructure/audit/backups/2026-11-26-part5-pre.json: row counts for
#    orders, payments, refunds, settlement_ledger, seller_settlements,
#    seller_commission_charges, rider_cod_deposits, wallet_ledger, stores,
#    plus the rows themselves. Write it to
#    infrastructure/audit/backups/<date>-<batch>-pre.json and commit it.

# 3. apply, one file at a time, in order
supabase db push --include-all          # or the SQL editor, file by file, in order

# 4. probes — every one of these must be run and its output recorded
select public.tax_config_readiness();
select public.gst_pricing_matches();                        -- 0
select public.finance_ledger_health();                      -- all *_drift = 0
select count(*) from public.settlement_ledger_breaks();      -- 0
select count(*) from public.wallet_ledger_breaks();          -- 0
select public.admin_money_report(now() - interval '30 days', now());
select count(*) from public.ops_seller_fee_config where payouts_enabled;  -- 0
select public.validate_coupon('ZAFFFIRST', 50000);           -- valid
select public.admin_ops_snapshot();                          -- 148: one JSON, all blocks
```

Order matters inside this batch: 144–146 introduce the tables and RPCs that 148's
dashboard reads (`admin_money_report`, `tax_config_readiness`,
`finance_ledger_health`, `seller_payouts`). Applying 148 before them fails with
"function does not exist" — which is exactly what the harness showed when it was
tried.

### Rollback

Every migration in this batch ends with a rollback block in its header comment.
For the ones that only add objects, the rollback is a series of `drop`s. For 149
the rollback is "re-apply the function from `122` verbatim" — there is no data to
restore because the function only decides what counts as a break.

There is no automatic down-migration runner. That is deliberate: an automatic
rollback of a migration that moved money is a second, unsupervised money change.
If a probe fails after a money migration, the sequence is: stop, restore from the
snapshot, then read the migration again.

---

## 4. Edge functions

```bash
supabase functions deploy <slug>            # keep verify_jwt as-is
supabase functions list                     # confirm version bumped
```

- **Deploy the body in one request.** A truncated upload produces a corrupt
  version that still reports ACTIVE — this happened (`razorpay-webhook` v29 was
  corrupt; v30 was the fix). If a function behaves inexplicably, check its version
  and `ezbr_sha256` against the file you meant to deploy before debugging the
  logic.
- **Cron-owned functions** (`razorpay-reconcile`, `notify-sweep`, `catalog-ingest`)
  are called by `pg_cron`/`pg_net` with a shared secret header. Rotating the secret
  means updating both the vault and the database-side table/secret in the same
  change, or the next cron run 401s silently.
- **`razorpay-webhook` must stay `verify_jwt = false`.** Razorpay does not carry a
  Supabase JWT; it carries an HMAC signature, which the function verifies. Turning
  JWT verification on would reject every real webhook.

---

## 5. App builds

- **Web/Worker:** `npm run build` then `verify:export`, deployed with the Worker
  that serves `apps/mobile/dist`. `dist/` is tracked on purpose (see `.gitignore`'s
  comment); do not gitignore it and do not deploy a Worker whose asset directory
  came from a different commit than the bundle.
- **Mobile:** EAS build; the `EXPO_PUBLIC_*` values come from
  `apps/mobile/.env.production`, which contains only public configuration. A
  `service_role` key in an `EXPO_PUBLIC_` variable would ship to every phone —
  `.gitleaks.toml` has a rule for it.
- **Version skew:** the app talks to RPCs by name. A migration that renames or
  drops an RPC breaks old app versions that are still installed. Additive changes
  only; a rename needs a compatibility wrapper for at least one release.

---

## 6. Release note template

```
Batch: 144–149
Approved by: <name>, <date>
Snapshot: infrastructure/audit/backups/<file> (orders/payments/refunds/ledger counts)
Applied: 144 … 149 (in order)
Probes: <paste each result>
Deployed functions: <slug@version, …>
Known gaps: <e.g. payouts_enabled stays false; no GSTIN so invoiceable=false>
```

A release note without the probe output is not a release note.
