#!/usr/bin/env node
/**
 * Ledger invariants, proven on a real Postgres (PGlite).
 *
 * The claim being tested is not "the code runs" but "a wrong balance is
 * impossible to leave undetected". Entries go in through the real RPCs
 * (`award_coins`), never through hand-written rows, and then the detectors are
 * attacked with forged data to show they actually fire.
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

const db = await createLocalDb();
const { applied, failed } = await applyMigrations(db);
console.log(`migrations: ${applied.length} applied, ${failed.length} failed`);

const has122 = applied.includes('122_ledger_balance_invariants.sql');
check('122 applies on a real Postgres', has122);
if (!has122) {
  for (const f of failed.filter((x) => x.file.startsWith('122'))) console.log(`  ${f.message}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Realistic wallet activity, through the RPC that production uses
// ---------------------------------------------------------------------------
console.log('\nwallet chain');
const user = await db.query(
  `insert into auth.users (email) values ('ledger-test@zaff.local') returning id`,
);
const userId = user.rows[0].id;

await db.query(`select public.award_coins($1, 50, 'welcome', 'referral')`, [userId]);
await db.query(`select public.award_coins($1, 25, 'order_complete', 'order')`, [userId]);

const ledger = await db.query(
  `select coins, balance_after from public.wallet_ledger where user_id = $1 order by created_at, id`,
  [userId],
);
check('award_coins wrote both entries', ledger.rows.length === 2, JSON.stringify(ledger.rows));
check(
  'running balance is 75',
  ledger.rows.at(-1)?.balance_after === 75,
  JSON.stringify(ledger.rows.at(-1)),
);

let breaks = await db.query('select * from public.wallet_ledger_breaks()');
check('honest ledger reports no breaks', breaks.rows.length === 0, JSON.stringify(breaks.rows));

/*
 * Two entries stamped with the same instant — what `now()` does inside one
 * transaction — must still be ordered by append sequence, not by a random UUID.
 *
 * This was a real flake: the RLS suite's two awards landed in the same millisecond
 * and the detector reported both rows as broken (15 then 40 against recorded 55 and
 * 40). The rows were right; the checker had no order. Migration 127 gives the ledger
 * `seq` and orders the window by it.
 */
await db.query(`update public.wallet_ledger set created_at = timestamptz '2026-12-14 08:09:50.299+00' where user_id = $1`, [userId]);
const tie = await db.query('select * from public.wallet_ledger_breaks()');
check('a same-instant pair is not a break', tie.rows.length === 0, JSON.stringify(tie.rows));

const seqOrder = await db.query(
  `select coins, seq from public.wallet_ledger where user_id = $1 order by seq`,
  [userId],
);
check(
  'seq follows insertion order, not the clock',
  seqOrder.rows.length === 2 && seqOrder.rows[0].coins === 50 && seqOrder.rows[1].coins === 25,
  JSON.stringify(seqOrder.rows),
);

const derived = await db.query('select public.wallet_balance_from_ledger($1) as b', [userId]);
check('ledger-derived balance matches', derived.rows[0].b === 75, String(derived.rows[0].b));

const forged = await db.query(
  `insert into public.wallet_ledger (user_id, entry_type, coins, reason, balance_after)
   values ($1, 'earn', 10, 'forged', 500) returning id`,
  [userId],
);
breaks = await db.query('select * from public.wallet_ledger_breaks()');
check('forged balance_after is caught', breaks.rows.length === 1, JSON.stringify(breaks.rows));
check(
  'break is named balance_chain',
  breaks.rows[0]?.break_type === 'balance_chain',
  breaks.rows[0]?.break_type,
);
check(
  'expected total is the real sum',
  Number(breaks.rows[0]?.expected) === 85,
  String(breaks.rows[0]?.expected),
);

await db.query('delete from public.wallet_ledger where id = $1', [forged.rows[0].id]);

const negative = await db.query(
  `insert into public.wallet_ledger (user_id, entry_type, coins, reason, balance_after)
   values ($1, 'redeem', -100, 'overdraft', -25) returning id`,
  [userId],
);
breaks = await db.query('select * from public.wallet_ledger_breaks()');
check(
  'negative balance is caught',
  breaks.rows.some((r) => r.break_type === 'negative_balance'),
  JSON.stringify(breaks.rows),
);
await db.query('delete from public.wallet_ledger where id = $1', [negative.rows[0].id]);

const wrongSign = await db.query(
  `insert into public.wallet_ledger (user_id, entry_type, coins, reason, balance_after)
   values ($1, 'earn', -10, 'sign flip', 65) returning id`,
  [userId],
);
breaks = await db.query('select * from public.wallet_ledger_breaks()');
check(
  'earn with negative coins is caught',
  breaks.rows.some((r) => r.break_type === 'sign_mismatch'),
  JSON.stringify(breaks.rows),
);
await db.query('delete from public.wallet_ledger where id = $1', [wrongSign.rows[0].id]);

breaks = await db.query('select * from public.wallet_ledger_breaks()');
check(
  'clean again after the forged rows are removed',
  breaks.rows.length === 0,
  JSON.stringify(breaks.rows),
);

// ---------------------------------------------------------------------------
// Settlement arithmetic, on a seeded Makrana store
// ---------------------------------------------------------------------------
console.log('\nsettlement math');
const seed = await db.query(
  `select merchant_id, id as store_id from public.stores order by created_at limit 1`,
);
check('seeded store exists', seed.rows.length === 1);
const { merchant_id: merchantId, store_id: storeId } = seed.rows[0];

async function insertSettlement({ gross, commission, net, status = 'pending', settledAt = null }) {
  const result = await db.query(
    `insert into public.settlement_ledger
       (merchant_id, store_id, entry_type, gross_amount_paise, commission_paise,
        net_amount_paise, status, settled_at)
     values ($1, $2, 'order_credit', $3, $4, $5, $6, $7) returning id`,
    [merchantId, storeId, gross, commission, net, status, settledAt],
  );
  return result.rows[0].id;
}

const goodId = await insertSettlement({ gross: 10000, commission: 700, net: 9300 });
let sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
check('honest settlement row passes', sBreaks.rows.length === 0, JSON.stringify(sBreaks.rows));

const payable = await db.query('select public.seller_payable_paise($1) as p', [merchantId]);
check('payable equals pending net', Number(payable.rows[0].p) === 9300, String(payable.rows[0].p));

const badMath = await insertSettlement({ gross: 10000, commission: 700, net: 9500 });
sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
check(
  'net that does not add up is caught',
  sBreaks.rows.some((r) => r.break_type === 'net_math'),
  JSON.stringify(sBreaks.rows),
);
await db.query('delete from public.settlement_ledger where id = $1', [badMath]);

const overCommission = await insertSettlement({ gross: 500, commission: 900, net: -400 });
sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
check(
  'commission above gross is caught',
  sBreaks.rows.some((r) => r.break_type === 'commission_exceeds_gross'),
  JSON.stringify(sBreaks.rows),
);
await db.query('delete from public.settlement_ledger where id = $1', [overCommission]);

const liar = await insertSettlement({
  gross: 10000,
  commission: 700,
  net: 9300,
  status: 'settled',
});
sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
check(
  'settled without a timestamp is caught',
  sBreaks.rows.some((r) => r.break_type === 'settled_without_timestamp'),
  JSON.stringify(sBreaks.rows),
);
await db.query('delete from public.settlement_ledger where id = $1', [liar]);

const settled = await insertSettlement({
  gross: 20000,
  commission: 1400,
  net: 18600,
  status: 'settled',
  settledAt: new Date().toISOString(),
});
sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
check('a properly settled row passes', sBreaks.rows.length === 0, JSON.stringify(sBreaks.rows));

const payableAfter = await db.query('select public.seller_payable_paise($1) as p', [merchantId]);
check(
  'settled rows leave the payable total',
  Number(payableAfter.rows[0].p) === 9300,
  String(payableAfter.rows[0].p),
);
await db.query('delete from public.settlement_ledger where id = any($1::uuid[])', [
  [goodId, settled],
]);

// ---------------------------------------------------------------------------
// One-call health, which is what ops will actually schedule
// ---------------------------------------------------------------------------
console.log('\nhealth');
await insertSettlement({ gross: 100, commission: 10, net: 999 });
const health = await db.query('select public.ledger_health() as h');
check(
  'ledger_health counts the break',
  health.rows[0].h.settlement_breaks >= 1,
  JSON.stringify(health.rows[0].h),
);
check(
  'ledger_health separates wallet from settlement',
  health.rows[0].h.wallet_breaks === 0,
  JSON.stringify(health.rows[0].h),
);

// ---------------------------------------------------------------------------
// Grants: money diagnostics are not customer-callable
// ---------------------------------------------------------------------------
console.log('\ngrants');
const grants = await db.query(`
  select p.proname, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('wallet_ledger_breaks', 'settlement_ledger_breaks', 'ledger_health', 'seller_payable_paise')
`);
const byName = Object.fromEntries(grants.rows.map((r) => [r.proname, r.auth_exec]));
check('authenticated cannot read wallet_ledger_breaks', byName.wallet_ledger_breaks === false);
check(
  'authenticated cannot read settlement_ledger_breaks',
  byName.settlement_ledger_breaks === false,
);
check('authenticated may call ledger_health', byName.ledger_health === true);
check(
  'authenticated may call seller_payable_paise (used by the seller app)',
  byName.seller_payable_paise === true,
);

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
