-- 201_ops_applied_migrations.sql
--
-- Why this file exists: until now the only record of "which migration is live"
-- was a human's memory and `docs/database-migrations.md`. That works for a person
-- with the SQL editor open and fails the moment the same job is automated — a
-- workflow that re-runs `001_initial_schema.sql` against production is not a
-- deploy, it is an incident.
--
-- So this is the ledger the deploy job reads: one row per file that reached the
-- database, with the checksum it had at the time. Two properties matter and both
-- are tested by use rather than by hope:
--
--   * **applied** is per file, not per run. A second run applies only what is
--     missing, which is what makes `main`-triggered automation safe to keep on.
--   * **checksum** catches drift. A file whose bytes changed after it was applied
--     is a different fact than the one the database has; the job refuses to
--     silently re-run it and says so instead.
--
-- It is deny-all: no policies, no grants to `anon`/`authenticated`. The deploy
-- job connects as the database owner and bypasses RLS, which is the only thing
-- that should ever write here. Nothing in the app reads this table.

begin;

create table if not exists public.ops_applied_migrations (
  filename text primary key,
  checksum text not null,
  applied_at timestamptz not null default now(),
  applied_by text
);

comment on table public.ops_applied_migrations is
  'Ledger for the automated migration job (.github/workflows/db-migrate.yml): one row per applied file, with the sha256 it had when it applied. Deny-all RLS; written by the deploy job as the database owner.';

comment on column public.ops_applied_migrations.checksum is
  'sha256 of the file at apply time. A mismatch on a later run means the file changed after it was applied — the job reports drift and refuses to re-run it silently.';

alter table public.ops_applied_migrations enable row level security;

revoke all on table public.ops_applied_migrations from public, anon, authenticated;

commit;

-- ---------------------------------------------------------------------------
-- Rollback
-- ---------------------------------------------------------------------------
--   begin;
--     drop table if exists public.ops_applied_migrations;
--   commit;
