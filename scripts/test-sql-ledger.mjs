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

/*
 * Coins go in through the FUNDED path (`zaffcoin_issue_coins`, 090), not
 * `award_coins`. Since 090 a credit must name the money behind it, and the 025
 * ladder never got a campaign — see the tripwire at the end of this file and
 * docs/ZAFFCOIN_FUNDING_ENGINE.md. The chain being tested here is the balance chain,
 * so the credits are attached to a real lot rather than to a broken legacy path.
 */
const seedCampaign = async (reward) => {
  const id = (
    await db.query(
      `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
     values ('zaff_campaign', 'Ledger chain campaign', 100000, $1, 'active') returning id`,
      [reward],
    )
  ).rows[0].id;
  await db.query(
    `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
     values ($1, 100000, 100000)`,
    [id],
  );
  return id;
};
/*
 * Distinct reference ids: `zaffcoin_issue_coins` refuses a second reward for the
 * same purchase, and "same purchase" with a NULL reference means "any row already
 * exists" — so two awards need two purchases.
 */
const campaign50 = await seedCampaign(50);
const campaign25 = await seedCampaign(25);
await db.query(`select public.zaffcoin_issue_coins($1, $2, 'referral', gen_random_uuid())`, [
  userId,
  campaign50,
]);
await db.query(`select public.zaffcoin_issue_coins($1, $2, 'order', gen_random_uuid())`, [
  userId,
  campaign25,
]);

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
await db.query(
  `update public.wallet_ledger set created_at = timestamptz '2026-12-14 08:09:50.299+00' where user_id = $1`,
  [userId],
);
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

/* The vault rule: a credit that names no funder is not allowed. Before 090 applied
 * in this harness, nothing here could have caught a regression in that. */
let unfundedRefused = false;
try {
  await db.query(
    `insert into public.wallet_ledger (user_id, entry_type, coins, reason, balance_after)
     values ($1, 'earn', 10, 'unfunded', 85)`,
    [userId],
  );
} catch {
  unfundedRefused = true;
}
check('a credit with no funding lot is refused', unfundedRefused);

const derived = await db.query('select public.wallet_balance_from_ledger($1) as b', [userId]);
check('ledger-derived balance matches', derived.rows[0].b === 75, String(derived.rows[0].b));

/*
 * Since 090 every credited coin must name the money behind it
 * (`wallet_ledger_funded_chk`). The forged rows below therefore carry a real
 * campaign and lot — the constraint is about *provenance*, and these rows are
 * testing the balance chain, not the vault. The vault rule gets its own assertion
 * further down.
 */
const campaign = await db.query(
  `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
   values ('zaff_campaign', 'Ledger test campaign', 100000, 10, 'active') returning id`,
);
const campaignId = campaign.rows[0].id;
const lot = await db.query(
  `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
   values ($1, 100000, 100000) returning id`,
  [campaignId],
);
const lotId = lot.rows[0].id;

const forged = await db.query(
  `insert into public.wallet_ledger
     (user_id, entry_type, coins, reason, balance_after, campaign_id, funding_lot_id)
   values ($1, 'earn', 10, 'forged', 500, $2, $3) returning id`,
  [userId, campaignId, lotId],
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
  `insert into public.wallet_ledger (user_id, entry_type, source_type, coins, reason, balance_after)
   values ($1, 'redeem', 'redeem', -100, 'overdraft', -25) returning id`,
  [userId],
);
breaks = await db.query('select * from public.wallet_ledger_breaks()');
check(
  'negative balance is caught',
  breaks.rows.some((r) => r.break_type === 'negative_balance'),
  JSON.stringify(breaks.rows),
);
await db.query('delete from public.wallet_ledger where id = $1', [negative.rows[0].id]);

/*
 * `entry_type = 'earn'` with negative coins is exactly the row the detector is for.
 * It cannot be written as `source_type = 'earn'` any more — `wallet_ledger_credit_chk`
 * (025, restored to force by 129) refuses a negative credit source — so the row is
 * written as an 'adjust', which is the debit branch the constraint allows. The point
 * stands: the detector reads `entry_type` and catches the sign.
 */
const wrongSign = await db.query(
  `insert into public.wallet_ledger (user_id, entry_type, source_type, coins, reason, balance_after)
   values ($1, 'earn', 'adjust', -10, 'sign flip', 65) returning id`,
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

/*
 * 145 makes `settlement_ledger` append-only: a bad row cannot be deleted, only
 * reversed. The forgery checks below therefore run inside a transaction that is
 * rolled back — the detector sees the row, the ledger keeps no trace of a row
 * that was never real.
 */
async function withRollback(fn) {
  await db.exec('begin');
  try {
    await fn();
  } finally {
    await db.exec('rollback');
  }
}

await withRollback(async () => {
  await insertSettlement({ gross: 10000, commission: 700, net: 9300 });
  const sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
  check('honest settlement row passes', sBreaks.rows.length === 0, JSON.stringify(sBreaks.rows));

  const payable = await db.query('select public.seller_payable_paise($1) as p', [merchantId]);
  check(
    'payable equals pending net',
    Number(payable.rows[0].p) === 9300,
    String(payable.rows[0].p),
  );
});

await withRollback(async () => {
  await insertSettlement({ gross: 10000, commission: 700, net: 9500 });
  const sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
  check(
    'net that does not add up is caught',
    sBreaks.rows.some((r) => r.break_type === 'net_math'),
    JSON.stringify(sBreaks.rows),
  );
});

await withRollback(async () => {
  await insertSettlement({ gross: 500, commission: 900, net: -400 });
  const sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
  check(
    'commission above gross is caught',
    sBreaks.rows.some((r) => r.break_type === 'commission_exceeds_gross'),
    JSON.stringify(sBreaks.rows),
  );
});

await withRollback(async () => {
  await insertSettlement({ gross: 10000, commission: 700, net: 9300, status: 'settled' });
  const sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
  check(
    'settled without a timestamp is caught',
    sBreaks.rows.some((r) => r.break_type === 'settled_without_timestamp'),
    JSON.stringify(sBreaks.rows),
  );
});

await withRollback(async () => {
  await insertSettlement({
    gross: 20000,
    commission: 1400,
    net: 18600,
    status: 'settled',
    settledAt: new Date().toISOString(),
  });
  const sBreaks = await db.query('select * from public.settlement_ledger_breaks()');
  check('a properly settled row passes', sBreaks.rows.length === 0, JSON.stringify(sBreaks.rows));

  const payableAfter = await db.query('select public.seller_payable_paise($1) as p', [merchantId]);
  check(
    'settled rows leave the payable total',
    Number(payableAfter.rows[0].p) === 0,
    String(payableAfter.rows[0].p),
  );
});

/* Append-only is the point: the delete that used to clean up must now fail. */
const goodRow = await insertSettlement({ gross: 10000, commission: 700, net: 9300 });
let deleteBlocked = false;
try {
  await db.query('delete from public.settlement_ledger where id = $1', [goodRow]);
} catch {
  deleteBlocked = true;
}
check('a ledger row cannot be deleted — corrections are reversals', deleteBlocked);
const editableBlocked = await (async () => {
  try {
    await db.query('update public.settlement_ledger set net_amount_paise = 1 where id = $1', [
      goodRow,
    ]);
    return false;
  } catch {
    return true;
  }
})();
check('a ledger row cannot be re-priced after the fact', editableBlocked);
await db.query(`update public.settlement_ledger set status = 'reversed' where id = $1`, [goodRow]);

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
