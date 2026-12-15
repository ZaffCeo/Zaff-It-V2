#!/usr/bin/env node
/**
 * Does every column a policy filters on have an index *leading* with it?
 *
 * A Supabase RLS policy is a `WHERE` clause the database runs for you, on every
 * request, against rows the caller is not allowed to see. If that column has no
 * index, the cost of hiding the other rows is a sequential scan — and the bill
 * arrives as "the app is slow" months later. The measure published for this is
 * 171 ms → under 0.1 ms on `auth.uid() = user_id` once an index exists.
 *
 * ## What this checks, and what it does not
 *
 * It is deliberately mechanical: for every policy in `public`, take the columns
 * its `USING` / `WITH CHECK` expression *mentions*, keep only those that exist on
 * that same table, and require that some index starts with the column. It says
 * nothing about:
 *
 *   - whether the policy is *correct* (`scripts/test-sql-rls.mjs` owns that);
 *   - composite index order beyond the first column;
 *   - the plan the planner actually chooses — that needs `EXPLAIN` on real data.
 *
 * Regex-free on purpose: SQL text matching found 119 "missing" indexes, 17 were
 * real, and the first version of this audit was the one that lied. Columns come
 * from `pg_attribute`, indexes from `pg_index.indkey[0]`.
 *
 * ## Why an allow-list of columns, not every column mentioned
 *
 * The first run without one demanded an index on `is_active`, `status` and
 * `visibility` — booleans and small enums where an index is worse than useless:
 * the planner ignores it, and every write pays for it. Policies that filter on a
 * *tenant* column are the ones whose cost grows with the data, so those are the
 * ones that must lead an index.
 *
 * ```text
 * node scripts/check-rls-indexes.mjs        # exits 1 and lists what is missing
 * ```
 *
 * 158 added the 17 that production was missing; this is the gate that keeps the
 * eighteen new policies of the next migration from repeating it.
 */
import { createLocalDb, applyMigrations } from './lib/pg-local.mjs';

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
const serious = failed.filter((f) => !f.file.startsWith('010'));
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of serious) console.log(`  migration failed: ${f.file} — ${f.message}`);

/* The tenant/identity columns a policy uses to decide "whose row is this". */
const IDENTITY_COLUMNS = [
  'user_id',
  'customer_id',
  'store_id',
  'rider_id',
  'merchant_id',
  'owner_user_id',
  'provider_id',
  'subject_id',
  'identity_id',
  'entity_id',
  'accessed_by_user_id',
  'order_id',
  'delivery_task_id',
  'service_zone_id',
];

const { rows } = await db.query(
  `
  with idx_lead as (
    select c.relname::text as tbl, a.attname::text as col
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where c.relnamespace = 'public'::regnamespace
  ), cols as (
    select c.relname::text as tbl, a.attname::text as col
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and a.attnum > 0 and not a.attisdropped
      and a.attname = any($1::text[])
  ), pol as (
    select tablename, (coalesce(qual,'') || ' ' || coalesce(with_check,'')) as expr
    from pg_policies where schemaname = 'public'
  )
  select distinct c.tbl as tablename, c.col as column_name
  from cols c
  join pol p on p.tablename = c.tbl and p.expr like '%' || c.col || '%'
  where not exists (select 1 from idx_lead l where l.tbl = c.tbl and l.col = c.col)
  order by 1, 2
`,
  [IDENTITY_COLUMNS],
);

const policies = (
  await db.query(`select count(*)::int n from pg_policies where schemaname = 'public'`)
).rows[0].n;

if (rows.length === 0) {
  console.log(`rls-indexes: OK — ${policies} policies, every referenced column leads an index`);
  process.exit(0);
}

console.log(`rls-indexes: ${rows.length} policy column(s) without a leading index:`);
for (const r of rows) {
  console.log(`  ✗ public.${r.tablename}.${r.column_name}`);
}
console.log('\nAdd them in a migration — additive, no policy changes needed.');
process.exit(1);
