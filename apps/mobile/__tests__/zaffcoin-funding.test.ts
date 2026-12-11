/**
 * Pins the Profit-Funded Rewards Engine's client-side contract.
 *
 * The engine itself is SQL (090_zaffcoin_funding_engine.sql) and its rules are
 * enforced where the money is — but three things about it are the client's
 * responsibility, and each has a failure mode that is invisible until a customer
 * sees it:
 *
 *  1. **The quote is opaque.** `R = min(C x 0.10, W, F, S)` — if the app computes
 *     any part of that itself, it becomes a second implementation of a money rule
 *     and the two will disagree. This file asserts the client never derives the
 *     number, only normalises and explains it.
 *  2. **"Why only 150?" is a support ticket** if the UI cannot answer it. The four
 *     limits go through `bindingLimit`, which must name the smallest one.
 *  3. **Degrade to zero, not to a guess.** A failed quote must render as no
 *     discount. Showing a stale or computed discount that the server then refuses
 *     is worse than showing none.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  bindingLimit,
  noFundedQuote,
  normaliseQuote,
  parseSummary,
} from '../src/core/api/zaffcoinPure.ts';

/** The migration that defines the rules, read as text. */
const SQL = readFileSync(
  join(process.cwd(), 'infrastructure/database/090_zaffcoin_funding_engine.sql'),
  'utf8',
);

test('a well-formed quote survives normalisation unchanged', () => {
  const q = normaliseQuote({
    coins: 150,
    paise: 1500,
    enabled: true,
    reason: 'ok',
    limits: { cart_cap: 50, wallet: 1000, funded: 150, safe: 500 },
  });
  assert.equal(q.coins, 150);
  assert.equal(q.paise, 1500);
  assert.equal(q.enabled, true);
  assert.equal(q.reason, 'ok');
});

test('a malformed quote degrades to zero, never to a number', () => {
  /*
   * jsonb arrives untyped. A renamed column must not surface as `NaN` coins or
   * `undefined` rupees in front of a customer.
   */
  for (const bad of [null, undefined, {}, { coins: 'lots' }, { coins: NaN, limits: null }]) {
    const q = normaliseQuote(bad);
    assert.equal(q.coins, 0, `coins from ${JSON.stringify(bad)}`);
    assert.equal(q.paise, 0);
    assert.equal(q.enabled, false);
    assert.equal(q.reason, 'no_funded_coins');
  }
});

test('the binding limit is the smallest of the four terms', () => {
  /*
   * The brief's own worked example: cart ₹500, customer has ₹100 of coins, 10%
   * ceiling ₹50, but only ₹15 has been funded. The answer is ₹15 — 150 coins —
   * and the reason is `funded`, not the customer's balance.
   */
  const q = normaliseQuote({
    coins: 15,
    paise: 150,
    enabled: true,
    reason: 'ok',
    limits: { cart_cap: 50, wallet: 100, funded: 15, safe: 500 },
  });
  assert.equal(bindingLimit(q), 'funded');
});

test('each term can be the binding one, and it is named correctly', () => {
  const cases: Array<[Record<string, number>, string]> = [
    [{ cart_cap: 10, wallet: 99, funded: 99, safe: 999 }, 'cart_cap'],
    [{ cart_cap: 999, wallet: 12, funded: 999, safe: 999 }, 'wallet'],
    [{ cart_cap: 999, wallet: 999, funded: 7, safe: 999 }, 'funded'],
    [{ cart_cap: 999, wallet: 999, funded: 999, safe: 3 }, 'safe'],
  ];
  for (const [limits, expected] of cases) {
    const q = normaliseQuote({ coins: 1, paise: 10, enabled: true, reason: 'ok', limits });
    assert.equal(bindingLimit(q), expected, JSON.stringify(limits));
  }
});

test('a disabled or below-minimum quote has no binding limit to explain', () => {
  // There is nothing to blame on the customer's side; the UI shows the policy
  // reason instead of pointing at a term.
  const disabled = normaliseQuote({ enabled: false, reason: 'redemption_disabled', limits: {} });
  const small = normaliseQuote({ enabled: true, reason: 'below_minimum_cart', limits: {} });
  assert.equal(bindingLimit(disabled), null);
  assert.equal(bindingLimit(small), null);
});

test('an unknown reason is treated as "no funded coins", not as success', () => {
  // A future server reason the client does not know must not default to "ok" —
  // that would render a zero discount with a success explanation.
  const q = normaliseQuote({ coins: 0, enabled: true, reason: 'some_future_reason', limits: {} });
  assert.equal(q.reason, 'no_funded_coins');
});

test('the summary parses the funded/issued split without inventing values', () => {
  const s = parseSummary({
    balance_coins: 1000,
    funded_coins: 300,
    balance_paise: 10000,
    funded_paise: 3000,
    next_expiry_at: '2027-01-01T00:00:00Z',
    expiring_coins: 120,
    active_campaigns: [
      {
        id: 'c1',
        name: 'Weekend Kirana',
        funder_kind: 'seller',
        coins_per_reward: 50,
        ends_at: null,
        store_id: 's1',
      },
    ],
  });
  assert.equal(s.balance_coins, 1000);
  assert.equal(s.funded_coins, 300);
  // The gap is the honest number: coins in the wallet with no funder behind them.
  assert.equal(s.balance_coins - s.funded_coins, 700);
  assert.equal(s.expiring_coins, 120);
  assert.equal(s.active_campaigns.length, 1);
  assert.equal(s.active_campaigns[0].funder_kind, 'seller');
});

test('an empty summary is zeroes and an empty campaign list', () => {
  for (const bad of [null, undefined, {}, { active_campaigns: 'nope' }]) {
    const s = parseSummary(bad);
    assert.equal(s.balance_coins, 0);
    assert.equal(s.funded_coins, 0);
    assert.deepEqual(s.active_campaigns, []);
    assert.equal(s.next_expiry_at, null);
  }
});

test('the "no quote" value is a zero discount, not a missing one', () => {
  assert.equal(noFundedQuote.coins, 0);
  assert.equal(noFundedQuote.paise, 0);
  assert.equal(noFundedQuote.enabled, false);
});

test('the SQL enforces funding before issuance — read from the migration text', () => {
  /*
   * The one invariant the whole design rests on, checked at its source. This is
   * a static assertion and it is deliberately narrow: it does not try to prove
   * the engine correct, it proves that nobody deleted the guard.
   */
  const sql = SQL;
  assert.ok(
    /IF v_needed > \(v_collected - v_already\) THEN[\s\S]{0,300}RAISE EXCEPTION/.test(sql),
    'the budget-exhausted guard is gone from zaffcoin_issue_coins',
  );
  assert.ok(
    /funding_lot_id IS NOT NULL[\s\S]{0,120}NOT VALID/.test(sql),
    'wallet_ledger no longer requires a funding lot for new credit rows',
  );
  assert.ok(
    /CHECK \(funder_kind <> 'seller' OR store_id IS NOT NULL\)/.test(sql),
    'a seller-funded campaign can exist without a store again',
  );
});

test('campaign creation refuses the economics that never close', () => {
  /*
   * `zaffcoin_create_campaign` is the only way to put money on the table, so its
   * refusals are the ones that stop a campaign nobody can pay for. Same shape as
   * the test above: read the migration, assert the guards are still text.
   *
   * Each regex names the condition, not the wording, so a reworded comment does
   * not break the test but a deleted check does.
   */
  const sql = SQL;

  assert.ok(
    /v_affordable := floor\(p_budget_paise \/ \(p_coins_per_reward \* 10\)\)::INTEGER/.test(sql),
    'the affordable-reward division is gone — a budget can now promise more than it buys',
  );
  assert.ok(
    /IF v_affordable < 1 THEN[\s\S]{0,200}RAISE EXCEPTION/.test(sql),
    'a budget too small for one reward can create a campaign again',
  );
  assert.ok(
    /IF p_max_rewards IS NULL OR p_max_rewards > v_affordable THEN\s*p_max_rewards := v_affordable;/.test(
      sql,
    ),
    'max_rewards can again exceed what the budget can pay for',
  );
  assert.ok(
    /IF p_funder_kind = 'seller' AND p_store_id IS NULL THEN[\s\S]{0,120}RAISE EXCEPTION/.test(sql),
    'a seller campaign can be created with no shop to promote',
  );
  assert.ok(
    /IF NOT public\.is_admin\(\) THEN[\s\S]{0,120}RAISE EXCEPTION/.test(sql),
    'campaign creation is no longer admin-gated inside the function',
  );
});
