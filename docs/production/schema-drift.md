# Schema drift: repo vs `zaff-it-prod`

**Measured 2026-11-26, read-only.** Nothing was changed on the live project to
produce this document.

|                     | Live (`mglypwlmwzktxnvlomke`, Mumbai, PG 17.12) | Repo (all 120 migrations, PGlite) |
| ------------------- | ----------------------------------------------- | --------------------------------- |
| Public tables       | **116**                                         | **128**                           |
| Tables with RLS on  | **116 (100%)**                                  | 127 / 128                         |
| Public functions    | **192**                                         | **233**                           |
| Migrations recorded | **~70**                                         | 120 files                         |

Good news first: **no table on the live project lacks RLS.** Every drift below is
a _feature_ that is not deployed, not a security hole.

## How this was measured

Local side is reproducible:

```bash
npm run sql:local            # apply all 120 migrations to PGlite
node scripts/sql-local.mjs --tables | sort > /tmp/local.txt
node scripts/sql-local.mjs --functions | sort > /tmp/fn.txt
```

Live side was read with a single read-only query against `pg_tables` /
`pg_proc`. Then:

```bash
comm -23 /tmp/local.txt /tmp/prod.txt   # in repo, missing from prod
comm -13 /tmp/local.txt /tmp/prod.txt   # in prod, missing from repo
```

## 15 tables exist in the repo but not on prod

| Feature                          | Missing tables                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Multi-seller checkout (P1, #274) | `checkout_groups`, `fulfillment_items`, `fulfillment_packages`                                                |
| Dispatch batching                | `delivery_batches`, `delivery_batch_stops`, `dispatch_plans`, `dispatch_decisions`, `delivery_offer_declines` |
| Media pipeline                   | `media_assets`, `media_variants`, `media_upload_sessions`, `media_access_logs`, `media_legal_holds`           |
| Money splitting                  | `payment_allocations`                                                                                         |
| Ops taxonomy                     | `cancellation_reasons`                                                                                        |

A targeted probe of prod for functions matching `media|batch|dispatch|allocation|cancellation|fulfil`
returned only the five pre-existing dispatch functions
(`checkpoint_dispatch`, `claim_dispatch_pairs`, `release_dispatch_claims`,
`renew_dispatch_claims`, `settle_seller_batch`). So the ~41 missing functions
track the missing features — no half-deployed engine found.

**Consequence worth stating plainly:** the multi-seller cart cannot work in
production until `checkout_groups` and its fulfilment tables are deployed, no
matter how complete the client wiring is.

## 3 tables exist on prod but not in the repo

| Table                     | Risk                                                                                                                                                                                                                                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notification_dispatches` | Rebuild from repo loses it; `063d/063f/063g` migrations _depend_ on it (they fail in PGlite for exactly this reason)                                                                                                                                                                                      |
| `wallet_first500_grants`  | Wallet campaign ledger exists only on prod                                                                                                                                                                                                                                                                |
| `_security_audit_applied` | Ops bookkeeping, low risk, still undocumented                                                                                                                                                                                                                                                             |
| `_img_probe2`             | Leftover image-pipeline probe (`sku`, `request_id`, 12 rows). **Closed 2026-12-20 by `204`**: it lived with RLS off and grants to `anon`/`authenticated`, so the public key could read and write it. Now deny-all; kept rather than dropped, because dropping is irreversible and closes nothing further. |

These were created by hand on the live project. **This is the dangerous
direction of drift**: a restore-from-repo would silently drop campaign and
notification state, and the dependent migrations would then fail on a fresh
environment.

## Do not `supabase db push` from here

120 files vs ~70 applied rows means the ledger and the directory disagree: a
blind push re-runs migrations whose objects already exist and stops at the first
error, leaving a half-applied database. The ordered path is:

1. Back up (Supabase dashboard → Database → Backups; confirm a restore point
   exists **before** any DDL).
2. Capture the 3 prod-only tables into new, idempotent migrations
   (`121_prod_only_capture.sql`) so repo and prod agree in the safe direction
   first.
3. Reconcile the migration ledger in one reviewed batch — not a loop of pushes.
4. Deploy feature migrations in dependency order, media pipeline last.

## What this changes about the launch board

`docs/production/launch-readiness.md` is still **NO-GO**, and the inventory gate
is still **FAIL**. Drift adds one more gate that was previously invisible:

| Gate         | Before       | Now                                                                               |
| ------------ | ------------ | --------------------------------------------------------------------------------- |
| Schema drift | not measured | **FAIL** — 15 tables and ~41 functions undeployed; 3 prod-only tables unversioned |

Reason it is a FAIL and not a note: the repo is the only rebuild path, and
today that path produces a database that differs from production in both
directions.
