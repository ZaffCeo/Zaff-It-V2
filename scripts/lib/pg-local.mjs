/**
 * A real Postgres in-process, for scripts that need one.
 *
 * `@electric-sql/pglite` is PostgreSQL compiled to WebAssembly — not an emulation —
 * so the repository's own migrations, RLS policies and SQL functions run unmodified.
 *
 * Only the Supabase-shaped pieces are stubbed, and only those:
 *   - roles `anon`, `authenticated`, `service_role`
 *   - `auth.uid()` / `auth.role()` / `auth.jwt()`, reading a session variable so a
 *     policy can be tested from both sides
 *   - `auth.users` / `auth.identities` (the shape our foreign keys expect)
 *   - `storage.buckets` and `cron.schedule()`, which are Supabase runtime, not SQL
 *
 * Contrib extensions must be *imported* — enabling them with `create extension`
 * alone fails with "extension is not available", which reads like a broken schema
 * rather than a broken harness.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gin } from '@electric-sql/pglite/contrib/btree_gin';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

export const MIGRATIONS_DIR = 'infrastructure/database';

export function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

const PRELUDE = `
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists cron;
create table if not exists storage.buckets (
  id text primary key,
  name text,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
/*
 * storage.objects is Supabase runtime too, and migrations now carry policies on
 * it (156 scopes product-images uploads to a store the caller owns). Stubbed so
 * those policies are created and tested rather than skipped — a policy that is
 * never created in the harness is a policy nothing checks.
 */
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;
/*
 * pg_cron is Supabase runtime, not SQL, so it is stubbed — but stubbed *properly*:
 * migrations do not only call cron.schedule, they look in cron.job first (to decide
 * whether a job already exists) and call cron.unschedule before re-creating it. A
 * stub without the table skipped every such migration, including 025, where the
 * wallet gains expires_at and remaining_coins — a suite that never applies the
 * wallet rules cannot test the wallet.
 */
create table if not exists cron.job (
  jobid bigint primary key generated always as identity,
  jobname text,
  schedule text,
  command text,
  active boolean default true
);
create or replace function cron.schedule(job_name text, schedule text, command text)
returns bigint language plpgsql as $$
declare v_id bigint;
begin
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  returning jobid into v_id;
  return v_id;
end $$;
create or replace function cron.schedule(schedule text, command text)
returns bigint language sql as $$ select cron.schedule('', $1, $2); $$;
create or replace function cron.unschedule(job_name text)
returns boolean language plpgsql as $$
declare v_count integer;
begin
  delete from cron.job where jobname = job_name;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;
create or replace function cron.unschedule(job_id bigint)
returns boolean language plpgsql as $$
declare v_count integer;
begin
  delete from cron.job where jobid = job_id;
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;
create schema if not exists extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
/*
 * auth.sessions exists in Supabase and is read by the push-token guards (063j) to
 * decide whether a session is still live. Without it the migration was skipped, so
 * the "signed-out users are never pushed to" rule was untested.
 */
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  not_after timestamptz
);
create table if not exists auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  provider text
);

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon');
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb; $$;

-- Supabase grants anon/authenticated/service_role broad privileges on everything
-- created in \`public\` and lets RLS be the only gate. Default privileges reproduce
-- that at creation time, so a migration's own REVOKE still wins — which is exactly
-- how the live project behaves. Without this the harness fails for the wrong
-- reason: "permission denied" instead of "policy denied".
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public
  grant execute on functions to anon, authenticated, service_role;
`;

export async function createLocalDb() {
  const db = await new PGlite({
    extensions: { pgcrypto, uuid_ossp, pg_trgm, citext, btree_gin, btree_gist, unaccent },
  });
  await db.exec(PRELUDE);
  return db;
}

/**
 * `create extension pg_cron` cannot run here, and it was taking the whole of 010 down
 * with it — `get_merchant_daily_insights`, the payment-window sweep and the cart
 * sweep were missing from every suite. The `cron` schema itself is stubbed above, so
 * only the statement that installs it is dropped.
 */
function withoutPlatformExtensions(sql) {
  return sql.replace(/create\s+extension\s+(if\s+not\s+exists\s+)?"?pg_cron"?[^;]*;/gi, '');
}

/**
 * Apply every migration in filename order, exactly as `supabase db push` would.
 * A failing file does not stop the run: one bad migration must not hide the state
 * of the other 120.
 */
export async function applyMigrations(db, { files = migrationFiles() } = {}) {
  const applied = [];
  const failed = [];

  for (const file of files) {
    const sql = withoutPlatformExtensions(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
    try {
      await db.exec(sql);
      applied.push(file);
    } catch (error) {
      failed.push({ file, message: String(error?.message ?? error).split('\n')[0] });
      await db.exec('rollback').catch(() => undefined);
    }
  }

  // Fixtures insert zones with the production window (06:00-21:00 IST) and the
  // service-hours guard reads the clock, so after 21:00 every direct order
  // insert is refused as if a constraint were missing. Open it for the test
  // database, both for seeded rows and for zones a fixture creates later; a
  // suite that tests the guard sets its own hours.
  await db
    .exec(
      `alter table public.service_zones
         alter column service_open_time set default '00:00:00',
         alter column service_close_time set default '23:59:59';
       update public.service_zones
          set service_open_time = '00:00:00', service_close_time = '23:59:59',
              night_close_time = null;`,
    )
    .catch(() => undefined);

  return { applied, failed };
}

export async function schemaCounts(db) {
  const result = await db.query(`
    select
      (select count(*) from pg_tables where schemaname = 'public') as tables,
      (select count(*) from pg_tables t
         where t.schemaname = 'public' and t.rowsecurity) as rls_tables,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public') as functions
  `);
  return result.rows[0];
}
