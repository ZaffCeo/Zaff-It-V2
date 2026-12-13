# Changing the production database without paid backups

**The constraint:** `zaff-it-prod` is on Supabase **Free**, which has no backups and no
PITR. The backup button asks for Pro. So the usual advice — "take a backup first" — is
not available, and a rule that cannot be followed is worse than no rule.

**The decision:** entertainment is not the standard. Three compensating controls make an
_additive_ batch safe without a paid plan, and one of them removes the excuse permanently.

## 1. Only additive migrations go up without a restore point

121, 122 and 123 were written to be reversible and non-destructive:

| Migration            | Touches                                                                 | Destructive?                                           |
| -------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------ |
| 121 inventory expiry | new table, `CREATE OR REPLACE` of `reserve_inventory`, backfill inserts | No. No column dropped, no type changed, no row deleted |
| 122 ledger detectors | five new read-only functions                                            | No                                                     |
| 123 RLS ratchet      | `ENABLE ROW LEVEL SECURITY` on tables lacking it                        | No — tightening only                                   |

Anything that drops, renames or narrows a column does **not** qualify. That class of change
waits for Pro.

## 2. A rollback file is committed before the change, not after

`infrastructure/rollback/rollback_121_123.sql` reverses the batch and is in git before
the batch is applied. It deliberately does **not** revert 123: turning row-level security
back off is never the safer direction.

## 3. The live state was measured first

Read-only queries against production, before anything was applied:

| Question                         | Answer                                                                                     | Why it matters                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Stock currently held?            | **0 lines, 0 units**                                                                       | the backfill has nothing to adopt, so no stock can be wrongly released |
| Orders in flight?                | `cancelled: 8, delivered: 3` — none open                                                   | no checkout can be interrupted by a hold expiring                      |
| `pg_cron` present?               | **yes**                                                                                    | the sweep schedules itself; no manual cron wiring                      |
| Functions 121 assumes exist?     | `record_audit_log`, `reserve_inventory`, `release_inventory` — all 3                       | the replacement would fail loudly, not silently                        |
| `inventory` columns 121 assumes? | all 5 (`on_hand_qty`, `reserved_qty`, `available_to_sell`, `store_id`, `store_product_id`) | the repo and prod agree on the table being changed                     |

## 4. The free backup that does exist

`.github/workflows/db-backup.yml` — a nightly `pg_dump` to a GitHub Actions artifact,
plus a manual "Run workflow" button to take a restore point **before** a schema change.

Setup (one-time, two minutes, no laptop):

1. Supabase → **Project Settings → Database → Connection string → URI**.
2. Replace `[YOUR-PASSWORD]` with the database password.
3. GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**
   → name `SUPABASE_DB_URL`, value the URI.

Until that secret exists, the workflow fails on purpose rather than uploading an empty
artifact. A green backup job that saved nothing is worse than a red one.

**What it is not:** PITR. A nightly dump loses everything since 02:00 IST. It answers
"what did the database look like before the change", not "restore to 14:32:07". Pro is
still the right answer before real customers — and it is on the launch board for that
reason, not for this week's migrations.

## Sequence for 121–123

1. Run **DB backup (free tier)** manually if the secret exists. If it does not, the
   measurements in section 3 are the justification for proceeding.
2. Apply 121 → 122 → 123 in order, one `create_migration` call each (the API rolls a
   migration back on failure).
3. Verify, with read-only queries on production:

   ```sql
   select count(*) from public.inventory_reservation_drift();      -- 0
   select public.ledger_health();                                   -- both 0
   select count(*) from public.tables_without_rls();                -- 0
   select tablename from pg_tables
    where schemaname = 'public' and tablename = 'inventory_reservations';  -- 1 row
   ```

4. If any verification fails, run `infrastructure/rollback/rollback_121_123.sql`.

## The honest risk that remains

Free projects **pause after seven days without activity**, and the pause is a product
behaviour, not a bug. A pilot that goes quiet over a long weekend comes back to a database
that needs a manual restore click. That is the strongest argument for Pro before launch,
stronger than the backups.
