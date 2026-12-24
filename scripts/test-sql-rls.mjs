#!/usr/bin/env node
/**
 * Row-level security, from both sides, on a real Postgres (PGlite).
 *
 * Policies are the last line between one customer's money and another's. They are
 * usually tested by reading the SQL and trusting it. Here the session actually
 * becomes `authenticated` with a JWT claim, which is the only honest way to know
 * a policy filters rather than merely existing.
 *
 * The harness mirrors Supabase's default privileges, so a query fails because a
 * policy denied it — never because a GRANT was missing. That distinction is the
 * whole point: grants are easy to fumble back open, policies are not.
 *
 * Usage: npm run test:sql
 */

import { createLocalDb, applyMigrations } from './lib/pg-local.mjs';

let passed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function denied(promise, fragment = '') {
  try {
    const result = await promise;
    return { ok: false, reason: 'no error', result };
  } catch (error) {
    const message = String(error?.message ?? error);
    return { ok: message.includes(fragment), reason: message.split('\n')[0] };
  }
}

const db = await createLocalDb();
const { applied } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied`);

// Two customers, each with real wallet history written by the real RPC.
const alice = (
  await db.query(`insert into auth.users (email) values ('alice@zaff.local') returning id`)
).rows[0].id;
const bob = (
  await db.query(`insert into auth.users (email) values ('bob@zaff.local') returning id`)
).rows[0].id;

/*
 * Since 129 every credit names the money behind it, so the ladder needs a funded
 * platform pot before it can award anything — exactly as in production. Without this
 * the seed rows fail with "no funded platform campaign", which is the correct
 * refusal and not something these RLS assertions are about.
 */
const houseCampaign = (
  await db.query(
    `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
   values ('zaff_campaign', 'RLS seed pot', 100000, 10, 'active') returning id`,
  )
).rows[0].id;
await db.query(
  `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
   values ($1, 100000, 100000)`,
  [houseCampaign],
);

await db.query(`select public.award_coins($1, 120, 'welcome', 'referral')`, [alice]);
await db.query(`select public.award_coins($1, 40, 'welcome', 'referral')`, [bob]);
await db.query(`select public.award_coins($1, 15, 'review', 'review')`, [bob]);

async function as(role, userId, fn) {
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

// ---------------------------------------------------------------------------
// A customer sees their own money and nobody else's
// ---------------------------------------------------------------------------
console.log('\nwallet_ledger');
const aliceView = await as('authenticated', alice, () =>
  db.query('select user_id, coins from public.wallet_ledger'),
);
check('alice sees her own entries', aliceView.rows.length === 1, `${aliceView.rows.length} rows`);
check(
  'alice sees no rows belonging to bob',
  aliceView.rows.every((r) => r.user_id === alice),
);

const bobView = await as('authenticated', bob, () =>
  db.query('select user_id from public.wallet_ledger'),
);
check('bob sees both of his entries', bobView.rows.length === 2, `${bobView.rows.length} rows`);
check(
  'bob sees no rows belonging to alice',
  bobView.rows.every((r) => r.user_id === bob),
);

const anonView = await as('anon', null, () => db.query('select * from public.wallet_ledger'));
check('anonymous sees nothing', anonView.rows.length === 0, `${anonView.rows.length} rows`);

// ---------------------------------------------------------------------------
// A customer cannot write coins
//
// Two layers stop this and either one is enough: RLS has no INSERT policy on
// `wallet_ledger`, and migration 138 removed the table privilege as well. The
// message therefore changed from "violates row-level security policy" to
// "permission denied" — the write is still refused, which is what is asserted.
// ---------------------------------------------------------------------------
const forged = await as('authenticated', alice, () =>
  denied(
    db.query(
      `insert into public.wallet_ledger (user_id, entry_type, coins, reason, balance_after)
       values ($1, 'earn', 100000, 'forged', 100120)`,
      [alice],
    ),
    'permission denied',
  ),
);
check('customer insert into wallet_ledger is refused', forged.ok, forged.reason);

// Before 138 this DELETE with no DELETE policy matched zero rows silently; now
// the privilege is gone too, so it raises. Either outcome is "nothing deleted" —
// the assertion that matters is the row count below.
const del = await as('authenticated', alice, () =>
  denied(
    db.query('delete from public.wallet_ledger where user_id = $1', [alice]),
    'permission denied',
  ),
);
check('customer delete is refused', del.ok, del.reason);
const stillThere = await db.query(
  'select count(*)::int as n from public.wallet_ledger where user_id = $1',
  [alice],
);
check('alice still owns her entry after the attempt', stillThere.rows[0].n === 1);

// ---------------------------------------------------------------------------
// Money diagnostics are not customer-callable, even though the functions exist
// ---------------------------------------------------------------------------
const diag = await as('authenticated', alice, () =>
  denied(db.query('select * from public.wallet_ledger_breaks()'), 'permission denied'),
);
check('customer cannot run wallet_ledger_breaks', diag.ok, diag.reason);

/* 222 guards seller_payable_paise: admin, service role, or the merchant
   themselves. This suite used to assert the opposite (callable by any
   signed-in user) — a characterization of the hole row 27 closed. */
const payable = await as('authenticated', alice, () =>
  denied(db.query(`select public.seller_payable_paise(gen_random_uuid())`), 'Not authorized'),
);
check('seller_payable_paise refuses a non-owner (222)', payable.ok, payable.reason);

const aliceMerchant = (
  await db.query(
    `insert into public.merchants (owner_user_id, business_name, kyc_status)
     values ($1, 'Alice Stores', 'verified') returning id`,
    [alice],
  )
).rows[0].id;
const ownPayable = await as('authenticated', alice, () =>
  db.query(`select public.seller_payable_paise($1) as v`, [aliceMerchant]),
);
check(
  'seller_payable_paise answers its owner',
  ownPayable.rows.length === 1 && ownPayable.rows[0].v === 0,
  JSON.stringify(ownPayable.rows),
);

// ---------------------------------------------------------------------------
// The service role is the only one that sees everything
// ---------------------------------------------------------------------------
console.log('\nservice role');
const serviceView = await as('service_role', null, () =>
  db.query('select user_id from public.wallet_ledger'),
);
check(
  'service role bypasses RLS and sees every entry',
  serviceView.rows.length === 3,
  `${serviceView.rows.length} rows`,
);

const serviceBreaks = await as('service_role', null, () =>
  db.query('select * from public.wallet_ledger_breaks()'),
);
check(
  'service role can run the ledger detector',
  serviceBreaks.rows.length === 0,
  JSON.stringify(serviceBreaks.rows),
);

// ---------------------------------------------------------------------------
// Every table in the schema has RLS on. This is the gate the board claims.
// ---------------------------------------------------------------------------
console.log('\nschema-wide');
const noRls = await db.query(`
  select tablename from pg_tables
  where schemaname = 'public' and not rowsecurity
  order by tablename
`);
// One documented exception is allowed only if it is named here, with a reason.
const ALLOWED_WITHOUT_RLS = new Set(['geocode_cache']);
const unexpected = noRls.rows.map((r) => r.tablename).filter((t) => !ALLOWED_WITHOUT_RLS.has(t));
check(
  'no undocumented table lacks RLS',
  unexpected.length === 0,
  `without RLS: ${unexpected.join(', ') || 'none'}`,
);

const policyGap = await db.query(`
  select t.tablename
  from pg_tables t
  where t.schemaname = 'public'
    and t.rowsecurity
    and not exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = t.tablename
    )
  order by t.tablename
`);
const gapTables = policyGap.rows.map((r) => r.tablename);
console.log(`  info RLS on, no policy (deny-all, service-role only): ${gapTables.length} tables`);

// "No policy" is only acceptable if it really is deny-all. Prove it, per table,
// rather than trusting the intent.
const leaks = [];
for (const table of gapTables) {
  try {
    const seen = await as('authenticated', alice, () =>
      db.query(`select count(*)::int as n from public.${table}`),
    );
    if (seen.rows[0].n !== 0) leaks.push(`${table}(${seen.rows[0].n})`);
  } catch (error) {
    // "permission denied" is the strongest form of zero rows: the table is not
    // even readable. Only a row leak matters here.
    const message = String(error?.message ?? error);
    if (!message.includes('permission denied'))
      leaks.push(`${table}(error: ${message.split('\n')[0]})`);
  }
}
check(
  'every policy-less table returns zero rows to a customer',
  leaks.length === 0,
  leaks.join(', '),
);

// And the schema-wide gate is a migration now (123), so it cannot regress quietly.
const ratchet = await db.query('select * from public.tables_without_rls()');
check(
  'no public table is left without RLS',
  ratchet.rows.length === 0,
  ratchet.rows.map((r) => r.tablename).join(', '),
);

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
