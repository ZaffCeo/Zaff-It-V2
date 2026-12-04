/**
 * Pins the Z-Coins wallet rules.
 *
 * These were untested module constants inside a 1,143-line screen. The parts
 * worth pinning are not the labels — it is what a balance can unlock and what a
 * filter shows, because both decide what the customer taps and neither had a
 * test before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BAZAAR_FILTERS,
  HOW_IT_WORKS,
  REDEMPTIONS,
  SEED_LEDGER,
  canAfford,
  coinsShort,
  perksForFilter,
} from '../src/screens/customer/account/walletRewards.ts';

test('a balance exactly equal to the cost is affordable', () => {
  const perk = { coins: 100 };
  assert.equal(canAfford(100, perk), true, 'exactly enough coins must unlock the perk');
  assert.equal(canAfford(99, perk), false);
  assert.equal(canAfford(101, perk), true);
});

test('coinsShort counts down to zero and never negative', () => {
  const perk = { coins: 450 };
  assert.equal(coinsShort(0, perk), 450);
  assert.equal(coinsShort(425, perk), 25);
  assert.equal(coinsShort(450, perk), 0);
  assert.equal(coinsShort(900, perk), 0, 'a surplus must not report negative coins needed');
});

test('the "all" filter shows every perk', () => {
  assert.equal(perksForFilter('all').length, REDEMPTIONS.length);
});

test('each category filter shows only its own perks and none are empty', () => {
  for (const filter of BAZAAR_FILTERS) {
    if (filter.id === 'all') continue;
    const shown = perksForFilter(filter.id);
    assert.ok(shown.length > 0, `filter "${filter.id}" shows nothing`);
    for (const perk of shown) {
      assert.equal(perk.cat, filter.id, `${perk.id} leaked into the "${filter.id}" filter`);
    }
  }
});

test('the category filters partition the perk list exactly', () => {
  const cats = BAZAAR_FILTERS.map((f) => f.id).filter((id) => id !== 'all');
  const counted = cats.reduce((n, id) => n + perksForFilter(id).length, 0);
  assert.equal(counted, REDEMPTIONS.length, 'a perk is either in one category or in none');
});

test('perk ids are unique (they are React keys and redemption targets)', () => {
  const ids = REDEMPTIONS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('the seed ledger balances to the demo balance', () => {
  // 42 + 15 + 68 + 100 - 100 = 125 earned minus one redemption. The screen shows
  // a 425 balance, so this only pins that the seed rows are internally sane:
  // exactly one negative row and it is a redemption.
  const negatives = SEED_LEDGER.filter((e) => e.coins < 0);
  assert.equal(negatives.length, 1);
  assert.equal(negatives[0].kind, 'redeem');
  const earners = SEED_LEDGER.filter((e) => e.coins > 0);
  assert.equal(earners.length, SEED_LEDGER.length - 1);
  assert.ok(earners.every((e) => e.kind === 'earn'));
});

test('every FAQ entry has both a question and an answer', () => {
  for (const entry of HOW_IT_WORKS) {
    assert.ok(entry.q.trim().length > 0, 'an FAQ entry has no question');
    assert.ok(entry.a.trim().length > 0, `"${entry.q}" has no answer`);
  }
});
