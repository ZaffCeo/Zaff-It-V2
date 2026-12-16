#!/usr/bin/env node
/**
 * The coin engine's two doors, both of which were locked.
 *
 * ── WHAT THIS CATCHES ───────────────────────────────────────────────────────
 * `zaffcoin_issue_coins()` (090) wrote `source_type = 'campaign'` while
 * `wallet_ledger_credit_chk` (025) only allowed four other sources, so the funded
 * path could never issue a coin. And `wallet_credit()` (025) named no funding lot,
 * which `wallet_ledger_funded_chk` (090) refuses from 2026-12-09 — a scheduled
 * failure of every referral, review and refund credit.
 *
 * Migration 129 fixes both: the constraint learns the funded sources, and the
 * ladder attaches the platform's house campaign (or refuses by name). These
 * assertions are the reason that cannot silently regress: they run the real
 * functions, not hand-written rows.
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

const has129 = applied.includes('129_coin_credit_paths.sql');
check('129 applies on a real Postgres', has129);
if (!has129) {
  for (const f of failed.filter((x) => x.file.startsWith('129'))) console.log(`  ${f.message}`);
  process.exit(1);
}

const customer = (
  await db.query(`insert into auth.users (email) values ('coins@zaff.local') returning id`)
).rows[0].id;

// ---------------------------------------------------------------------------
// 1. The legacy ladder, with no house campaign, fails by name
// ---------------------------------------------------------------------------
console.log('\nlegacy ladder, before any pot exists');
let noHouse = '';
try {
  await db.query(`select public.wallet_credit($1, 10, 'bonus', 'referral bonus')`, [customer]);
} catch (error) {
  noHouse = String(error.message ?? error);
}
check(
  'without a house campaign the ladder refuses with a sentence, not a constraint name',
  noHouse.includes('no funded platform campaign'),
  noHouse,
);
// ---------------------------------------------------------------------------
// 2. The funded path can finally issue
// ---------------------------------------------------------------------------
console.log('\nfunded issue');
const campaign = (
  await db.query(
    `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
   values ('zaff_campaign', 'Diwali coins', 50000, 20, 'active') returning id`,
  )
).rows[0].id;
await db.query(
  `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
   values ($1, 50000, 50000)`,
  [campaign],
);

let issued;
try {
  issued = (
    await db.query(`select public.zaffcoin_issue_coins($1, $2, 'order') as coins`, [
      customer,
      campaign,
    ])
  ).rows[0].coins;
} catch (error) {
  issued = String(error.message ?? error);
}
check('zaffcoin_issue_coins issues coins (it could not before 129)', issued === 20, String(issued));

const row = (
  await db.query(
    `select source_type, campaign_id, funding_lot_id from public.wallet_ledger
   where user_id = $1 order by seq desc limit 1`,
    [customer],
  )
).rows[0];
check('the credit names the campaign that paid for it', row?.campaign_id === campaign);
check('and the lot the money actually sits in', row?.funding_lot_id !== null);
check(
  'and is recorded with a source the balance engine can count',
  row?.source_type === 'earn',
  String(row?.source_type),
);

// ---------------------------------------------------------------------------
// 3. …and works once the platform funds its own pot
// ---------------------------------------------------------------------------
const house = (
  await db.query(
    `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
   values ('zaff_campaign', 'Platform bonuses', 100000, 10, 'active') returning id`,
  )
).rows[0].id;
const houseLot = (
  await db.query(
    `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
   values ($1, 100000, 100000) returning id`,
    [house],
  )
).rows[0].id;

/* `award_coins` returns the new SPENDABLE BALANCE, not the credit (025), so the
 * assertion is on the total: 20 campaign coins were already in the wallet. */
const balanceAfter = Number(
  (
    await db.query(`select public.award_coins($1, 50, 'referral bonus', 'referral') as balance`, [
      customer,
    ])
  ).rows[0].balance,
);
check('with a house campaign the ladder credits', balanceAfter === 70, String(balanceAfter));

const bonusRow = (
  await db.query(
    `select campaign_id, funding_lot_id, expires_at, source_type from public.wallet_ledger
   where user_id = $1 and reason = 'referral bonus' order by seq desc limit 1`,
    [customer],
  )
).rows[0];
check(
  'the grade is recorded as the ladder’s own source',
  bonusRow?.source_type === 'earn',
  String(bonusRow?.source_type),
);
check('the bonus is attached to the house campaign', bonusRow?.campaign_id === house);
check('and to its lot', bonusRow?.funding_lot_id === houseLot);
check('and it still carries the 90-day expiry', bonusRow?.expires_at !== null);

// ---------------------------------------------------------------------------
// 4. The budget is real: a pot with no room cannot pay
// ---------------------------------------------------------------------------
console.log('\nbudget');
const tiny = (
  await db.query(
    `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
   values ('zaff_campaign', 'Tiny pot', 100, 10, 'active') returning id`,
  )
).rows[0].id;
/* Newest with collected money wins, so this 100-paise pot becomes the funder. */
await db.query(
  `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
   values ($1, 100, 100)`,
  [tiny],
);
let exhausted = '';
try {
  await db.query(`select public.wallet_credit($1, 500, 'bonus', 'too big')`, [customer]);
} catch (error) {
  exhausted = String(error.message ?? error);
}
check(
  'a pot too small to pay for a credit refuses it',
  exhausted.includes('budget exhausted'),
  exhausted,
);

/* An unfunded row is still refused: the vault rule survives the fix. */
let unfunded = false;
try {
  await db.query(
    `insert into public.wallet_ledger (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after)
     values ($1, 'earn', 'earn', 5, 5, 'sneaky', 5)`,
    [customer],
  );
} catch {
  unfunded = true;
}
check('a credit that names no funder is still refused', unfunded);

// ---------------------------------------------------------------------------
// 5. The trap that caused all of this: a source the constraint allows but the
//    balance functions ignore. Tested by writing one of every allowed credit
//    source and demanding each one shows up in the spendable balance.
// ---------------------------------------------------------------------------
console.log('\nsource consistency');
const allowed = (
  await db.query(`
  select pg_get_constraintdef(oid) as def from pg_constraint
  where conname = 'wallet_ledger_credit_chk'
`)
).rows[0].def;
const creditSources = [...allowed.matchAll(/'([a-z_]+)'/g)]
  .map((m) => m[1])
  .filter((name) => !['redeem', 'expire', 'adjust'].includes(name));

for (const source of creditSources) {
  const before = (await db.query(`select public.wallet_spendable($1) as b`, [customer])).rows[0].b;
  await db.query(
    `insert into public.wallet_ledger
       (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after, campaign_id, funding_lot_id)
     values ($1, 'earn', $2, 7, 7, 'source probe', 7, $3, $4)`,
    [customer, source, house, houseLot],
  );
  const after = (await db.query(`select public.wallet_spendable($1) as b`, [customer])).rows[0].b;
  check(
    `a '${source}' credit counts toward the spendable balance`,
    Number(after) === Number(before) + 7,
    `${before} -> ${after}`,
  );
}

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
