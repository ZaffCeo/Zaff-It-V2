#!/usr/bin/env node
/**
 * Are the row-independent calls in our policies InitPlans?
 *
 * `auth.uid()` written bare inside a policy is a function call the executor may
 * repeat per row. Written as `(select auth.uid())` it is an InitPlan: evaluated
 * once per statement. The published measurements for this are 171 ms → under
 * 0.1 ms on a single-table policy and 11,000 ms → 10 ms on a compound one
 * (`docs/INFRA_SCALE_OPTIONS.md` §1).
 *
 * 159 rewrote the policies. This is the gate that keeps the next migration from
 * writing a bare call again.
 *
 * ## What it checks
 *
 * For every policy in `public`, in both `USING` and `WITH CHECK`:
 *
 *   - `auth.uid()` / `auth.role()` / `is_admin()` / `has_role('x')` must appear
 *     only inside a `SELECT` — i.e. deparsed as `( SELECT auth.uid() AS uid)`;
 *   - the row-*dependent* helpers (`is_merchant_owner_of_store(col)`,
 *     `is_rider_for_order(col)`) are exempt: wrapping those would make a
 *     correlated subquery per row, which is worse. They need an index on the
 *     column they receive — `scripts/check-rls-indexes.mjs` owns that.
 *
 * The deparser writes a wrapped call as `SELECT auth.uid() AS uid`, so the test
 * is: count `auth.uid()` occurrences and count `SELECT auth.uid()` occurrences,
 * and require them to be equal. A bare call makes the first count larger.
 *
 * ```text
 * node scripts/check-rls-initplan.mjs
 * ```
 */
import { createLocalDb, applyMigrations } from './lib/pg-local.mjs';

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
const serious = failed.filter((f) => !f.file.startsWith('010'));
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);
for (const f of serious) console.log(`  migration failed: ${f.file} — ${f.message}`);

/* Each row-independent call, and the deparsed form that proves it is an InitPlan. */
const CALLS = [
  { bare: 'auth.uid()', wrapped: 'SELECT auth.uid()' },
  { bare: 'auth.role()', wrapped: 'SELECT auth.role()' },
  { bare: 'is_admin()', wrapped: 'SELECT is_admin()' },
  { bare: 'has_role(', wrapped: 'SELECT has_role(' },
];

const occurrences = (haystack, needle) => haystack.split(needle).length - 1;

const { rows } = await db.query(
  `select tablename, policyname, coalesce(qual,'') || ' ' || coalesce(with_check,'') as expr
     from pg_policies where schemaname = 'public'`,
);

const offenders = [];
for (const row of rows) {
  for (const call of CALLS) {
    const total = occurrences(row.expr, call.bare);
    const wrapped = occurrences(row.expr, call.wrapped);
    if (total > wrapped) {
      offenders.push({
        table: row.tablename,
        policy: row.policyname,
        call: call.bare,
        bare: total - wrapped,
      });
    }
  }
}

if (offenders.length === 0) {
  console.log(
    `rls-initplan: OK — ${rows.length} policies, every row-independent call is an InitPlan`,
  );
  process.exit(0);
}

console.log(`rls-initplan: ${offenders.length} bare call(s) that will run per row:`);
for (const o of offenders) {
  console.log(`  ✗ ${o.table}.${o.policy} — ${o.call} (${o.bare})`);
}
console.log('\nWrap them: auth.uid() → (select auth.uid()). See 159.');
process.exit(1);
