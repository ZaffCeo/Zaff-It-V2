#!/usr/bin/env node
/**
 * Run the real migrations against a real PostgreSQL, with no laptop and no server.
 *
 * `@electric-sql/pglite` is PostgreSQL 16 compiled to WebAssembly. It is not an emulation
 * of Postgres — it is Postgres — so the migrations, the RLS policies and the SQL functions
 * in this repository can be exercised on any machine that can run Node, including a
 * sandbox with no database and no package manager access.
 *
 * The Supabase-shaped pieces are stubbed deliberately, and only those:
 *   - roles `anon`, `authenticated`, `service_role` (the policies grant to them)
 *   - `auth.uid()` / `auth.role()` reading a session variable, so a policy can be tested
 *     from both sides
 *   - `auth` and `extensions` schemas
 *
 * Everything else is the repository's own SQL, applied in filename order, exactly as
 * `supabase db push` would.
 *
 * Usage:
 *   node scripts/sql-local.mjs            # apply every migration, report failures
 *   node scripts/sql-local.mjs --list     # just the plan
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

const DIR = 'infrastructure/database';
const files = readdirSync(DIR)
  .filter((name) => name.endsWith('.sql'))
  .sort();

if (process.argv.includes('--list')) {
  for (const file of files) console.log(file);
  process.exit(0);
}

/*
 * The extensions the migrations ask for. PGlite ships contrib modules as separate
 * imports — without them `create extension pgcrypto` fails with "not available", which is
 * what made the first run look like the schema was broken rather than the harness.
 */
const db = await new PGlite({
  extensions: { pgcrypto, uuid_ossp, pg_trgm, citext, btree_gin, btree_gist, unaccent },
});

const PRELUDE = `
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists cron;
create table if not exists storage.buckets (id text primary key, name text, public boolean default false);
create or replace function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ select 1::bigint; $$;
create schema if not exists extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
-- auth.users is Supabase's table; our FKs point at it, so the harness must create
-- the shape those keys expect. Nothing is inserted except by the harness itself.
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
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
`;

await db.exec(PRELUDE);

const applied = [];
const failed = [];

for (const file of files) {
  const sql = readFileSync(join(DIR, file), 'utf8');
  try {
    await db.exec(sql);
    applied.push(file);
  } catch (error) {
    failed.push({ file, message: String(error?.message ?? error).split('\n')[0] });
    // A failed file leaves the session usable; keep going so one bad migration does not
    // hide the state of the other 119.
    await db.exec('rollback').catch(() => undefined);
  }
}

const counts = await db.query(`
  select
    (select count(*) from pg_tables where schemaname = 'public') as tables,
    (select count(*) from pg_tables t
       where t.schemaname = 'public' and t.rowsecurity) as rls_tables,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public') as functions
`);

// `--tables` prints one table name per line, so drift against a live project is
// a one-liner:
//   node scripts/sql-local.mjs --tables | sort > /tmp/local.txt
//   # paste the live list from the dashboard / connector the same way, then
//   comm -23 /tmp/local.txt /tmp/prod.txt   # in repo, missing from prod
if (process.argv.includes('--tables') || process.argv.includes('--functions')) {
  const rel = process.argv.includes('--functions')
    ? `select p.proname as name from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' order by 1`
    : `select tablename as name from pg_tables
        where schemaname = 'public' order by 1`;
  const rows = await db.query(rel);
  for (const row of rows.rows) console.log(row.name);
  await db.close();
  process.exit(0);
}

console.log(JSON.stringify({ applied: applied.length, failed, ...counts.rows[0] }, null, 2));
await db.close();
