/**
 * Wallet copy must not claim more than the database does.
 *
 * Two sentences in the wallet were not wrong-looking, they were wrong:
 *
 *   "Earned coins stay valid for 12 months, and 18 months for Gold members"
 *   "2000+ coins = Kohinoor tier: free delivery hamesha, priority runner, 24/7
 *    concierge hotline"
 *
 * `025_w6_wallet_rules.sql` (R3) expires earn and bonus credits after **90 days**
 * for every member, with no tier extension, and no migration implements a tier
 * perk of any kind — there is no free-delivery branch in the fee calculation and
 * no rider priority queue. A customer who believed the FAQ would keep coins for a
 * year and lose them after three months.
 *
 * So the copy is checked against the SQL that owns the rules.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { HOW_IT_WORKS } from '../src/screens/customer/account/walletRewards.ts';
import { ZCOIN_TIERS } from '../src/shared/utils/zCoinTiers.ts';

const WALLET_SQL = readFileSync(
  new URL('../../../infrastructure/database/025_w6_wallet_rules.sql', import.meta.url),
  'utf8',
);

const answerFor = (match: RegExp): string => {
  const row = HOW_IT_WORKS.find((r) => match.test(r.q));
  assert.ok(row, `no FAQ row matching ${match}`);
  return row.a;
};

/** Claims no migration backs, in any wording that would mislead. */
const UNBUILT_CLAIMS = [
  /free delivery hamesha/i,
  /priority runner/i,
  /concierge/i,
  /priority dispatch/i,
];

test('the expiry the app quotes is the expiry the ledger applies', () => {
  const sqlDays = WALLET_SQL.match(/R3 Bonus\/earn credits expire after (\d+) days/);
  assert.ok(sqlDays, '025 no longer states the R3 expiry — update this test with the new rule');
  const answer = answerFor(/expire/i);
  assert.match(answer, new RegExp(`${sqlDays[1]} days`), `FAQ says "${answer}"`);
  assert.doesNotMatch(
    answer,
    /12 months|18 months|year/i,
    'the ledger does not keep coins that long',
  );
  assert.match(answer, /180 days/, 'refund credits have their own, longer expiry');
});

test('the spend rule the app quotes is the 10% cap the RPC enforces', () => {
  assert.match(WALLET_SQL, /R1 Wallet usable ≤ 10% of product value/);
  assert.match(WALLET_SQL, /R5 Wallet NEVER pays delivery\/handling/);
  const answer = answerFor(/where to use/i);
  assert.match(answer, /10%/);
  assert.match(answer, /never paid with coins/i);
});

test('the coin rate in the copy is the rate in the ledger', () => {
  assert.match(WALLET_SQL, /10 coins = ₹1/);
  const earn = answerFor(/earn/i);
  assert.match(earn, /1 coin for every ₹10/i);
});

test('no tier or FAQ line promises a perk no migration implements', () => {
  const lines = [...ZCOIN_TIERS.map((t) => t.perk), ...HOW_IT_WORKS.flatMap((r) => [r.a, r.q])];
  const NEGATED = /\b(no|not|never|isn't|without)\b/i;
  for (const line of lines) {
    /* Naming a perk in order to deny it is the honest wording we want, so the
     * claim is judged sentence by sentence: "Free delivery is not live yet" is
     * fine, "Free delivery hamesha" is not. */
    for (const sentence of line.split(/(?<=[.!?—])\s+/)) {
      if (NEGATED.test(sentence)) continue;
      for (const claim of UNBUILT_CLAIMS) {
        assert.doesNotMatch(sentence, claim, `"${sentence}" promises something unbuilt`);
      }
    }
  }
});

test('tiers still say what they are worth today', () => {
  for (const tier of ZCOIN_TIERS) {
    assert.match(tier.perk, /badge|coin/i, `${tier.name}: "${tier.perk}" describes nothing`);
  }
  assert.deepEqual(
    ZCOIN_TIERS.map((t) => t.min),
    [0, 500, 2000],
  );
});
