#!/usr/bin/env node
/**
 * Coins expire; the wallet must be able to say so before they do.
 *
 * `expire_wallet_credits()` (025, R3) zeroes credits after 90 days. Until 128 the
 * summary a customer sees carried no expiry information at all, so the first news
 * of the rule was the disappearance. These assertions put real rows in the ledger
 * with real `expires_at` values and check the three new fields — including the rows
 * that must NOT be counted (spent coins, already-expired coins, another customer's
 * coins).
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

const has128 = applied.includes('128_wallet_expiry_visibility.sql');
check('128 applies on a real Postgres', has128);
if (!has128) {
  for (const f of failed.filter((x) => x.file.startsWith('128'))) console.log(`  ${f.message}`);
  process.exit(1);
}

/* The RPC is auth.uid()-scoped, so the test runs as that customer. */
const user = await db.query(
  `insert into auth.users (email) values ('expiry@zaff.local') returning id`,
);
const userId = user.rows[0].id;

/* Session-scoped, not transaction-scoped: each `db.query` is its own implicit
 * transaction, so an is_local setting would be gone by the next call. */
await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);

/*
 * Since 090 every credited coin must name the money behind it: `wallet_ledger_funded_chk`
 * refuses a credit with no `funding_lot_id`. So the rows below are attached to a real
 * campaign and a real lot — the same shape `zaffcoin_issue_coins` writes.
 */
const campaign = await db.query(
  `insert into public.coin_campaigns (funder_kind, name, budget_paise, coins_per_reward, status)
   values ('zaff_campaign', 'Expiry test campaign', 100000, 10, 'active') returning id`,
);
const lot = await db.query(
  `insert into public.coin_funding_lots (campaign_id, committed_paise, collected_paise)
   values ($1, 100000, 100000) returning id`,
  [campaign.rows[0].id],
);
const lotId = lot.rows[0].id;

const insert = (coins, days, remaining = coins) =>
  db.query(
    `insert into public.wallet_ledger
       (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after,
        expires_at, campaign_id, funding_lot_id)
     values ($1, 'earn', 'earn', $2, $3, 'test', $2, now() + make_interval(days => $4), $5, $6)`,
    [userId, coins, remaining, days, campaign.rows[0].id, lotId],
  );

await insert(40, 3); /* inside a week */
await insert(60, 20); /* inside a month, outside a week */
await insert(25, 200); /* outside both windows */
await insert(10, 5, 0); /* fully spent: remaining 0, must not count */

/* Already expired but not yet swept — the nightly job has not run. */
await db.query(
  `insert into public.wallet_ledger
     (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after,
      expires_at, campaign_id, funding_lot_id)
   values ($1, 'earn', 'earn', 15, 15, 'expired but unswept', 15, now() - interval '1 day', $2, $3)`,
  [userId, campaign.rows[0].id, lotId],
);

const summary = (await db.query(`select public.get_z_coin_summary() as s`)).rows[0].s;

check(
  'the balance still ignores expired credits',
  summary.balance === 125,
  JSON.stringify(summary),
);
check(
  'a week window counts only the coins that expire this week',
  summary.expiring_7d === 40,
  JSON.stringify(summary.expiring_7d),
);
check(
  'a month window includes the week window',
  summary.expiring_30d === 100,
  JSON.stringify(summary.expiring_30d),
);
check(
  'spent coins are not a warning to give',
  summary.expiring_7d < 50 && summary.expiring_30d === 100,
);
/*
 * The 15-coin row is past its expiry but the nightly sweep has not run yet. It is
 * not spendable, so it must appear in neither window — proven by the exact totals
 * above (40 / 100) rather than by searching the JSON, which would also match a
 * digit inside a timestamp. An earlier version of this check did exactly that and
 * failed against correct code.
 */
check(
  'an expired-but-unswept row is in neither window',
  summary.expiring_7d === 40 && summary.expiring_30d === 100,
  JSON.stringify(summary),
);
check('the soonest expiry is reported', summary.next_expiry_at !== null);
check(
  'the soonest expiry is the three-day row, not the one-day-ago row',
  new Date(summary.next_expiry_at).getTime() > Date.now(),
  String(summary.next_expiry_at),
);

/* A customer with nothing expiring must not see a warning at all. */
const other = await db.query(
  `insert into auth.users (email) values ('noexpiry@zaff.local') returning id`,
);
const otherId = other.rows[0].id;
await db.query(
  `insert into public.wallet_ledger
     (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after,
      expires_at, campaign_id, funding_lot_id)
   values ($1, 'earn', 'earn', 30, 30, 'far future', 30, now() + interval '300 days', $2, $3)`,
  [otherId, campaign.rows[0].id, lotId],
);
await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [otherId]);
const quiet = (await db.query(`select public.get_z_coin_summary() as s`)).rows[0].s;
check(
  'nothing expiring means zeroes, not nulls',
  quiet.expiring_7d === 0 && quiet.expiring_30d === 0,
);
/*
 * `next_expiry_at` is the soonest expiry that exists, not the soonest that is
 * urgent — this customer's credit still expires in 300 days, and a wallet that
 * claimed otherwise would be lying in the other direction. Urgency is decided in
 * the client, from these numbers.
 */
check('but the far-future expiry is still reported', quiet.next_expiry_at !== null);
check(
  'and it is genuinely far out',
  (new Date(quiet.next_expiry_at).getTime() - Date.now()) / 86400000 > 200,
  String(quiet.next_expiry_at),
);

/* The scoping is the point: one customer's summary must never contain another's. */
check(
  'a customer cannot read another customer’s expiry through the RPC',
  quiet.balance === 30,
  JSON.stringify(quiet),
);

await db.close();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
