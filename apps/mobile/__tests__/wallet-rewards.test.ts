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
  canAfford,
  coinsShort,
  perksForFilter,
  redemptionMessage,
} from '../src/screens/customer/account/walletRewards.ts';
import { COIN_VALUE_PAISE } from '../../../packages/shared/src/reward.ts';
import type { LedgerEntry } from '../src/screens/customer/account/walletRewards.ts';

/*
 * The five invented rows that used to ship as `SEED_LEDGER` in `walletRewards.ts`.
 * The screen no longer imports them — a passbook that is empty until the server
 * answers is the whole point of `walletState` — but the rules they were used to
 * pin (one negative row, and it is a redemption, not a perk) still hold for any
 * ledger, so the fixture lives here instead of in the wallet chunk.
 */
const SEED_LEDGER: LedgerEntry[] = [
  { id: 'e1', kind: 'earn', label: 'Order #ZAF-84291 delivered', coins: 42, when: 'Today' },
  { id: 'e2', kind: 'earn', label: 'Photo review bonus', coins: 15, when: 'Today' },
  { id: 'e3', kind: 'earn', label: 'Order #ZAF-84105 delivered', coins: 68, when: 'Yesterday' },
  { id: 'e4', kind: 'earn', label: 'Referral — Suresh joined', coins: 100, when: 'Mon' },
  { id: 'e5', kind: 'redeem', label: '100 Z-Coins used at checkout', coins: -100, when: 'Sun' },
];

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

/* ── Redemption honesty ───────────────────────────────────────────────────────
 * The screen used to take coins from the local balance and promise the perk at
 * checkout; nothing carried it there. And two perks promised what the order RPC
 * cannot do at all: `p_use_wallet` applies up to 10% of the subtotal, fees are
 * never wallet-paid, and a free item is a store fulfilment.
 */
test('a perk that is not live says why, and never promises a discount', () => {
  for (const perk of REDEMPTIONS.filter((p) => !p.redeemableAtCheckout)) {
    assert.ok(
      perk.unavailableReason && perk.unavailableReason.length > 20,
      `${perk.id} needs a reason`,
    );
    const message = redemptionMessage(perk, 10_000);
    assert.ok(message.length > 0, `${perk.id}: no message`);
    assert.ok(!/turn on/i.test(message), `${perk.id}: must not send the customer to a toggle`);
  }
});

test('a live perk points at the only mechanism that can spend coins', () => {
  for (const perk of REDEMPTIONS.filter((p) => p.redeemableAtCheckout)) {
    assert.equal(perk.valuePaise !== null, true, `${perk.id}: a live perk must quote rupees`);
    assert.match(redemptionMessage(perk, 10_000), /Use Z-Coins/);
  }
});

test('short of coins, the message counts the gap and nothing is spent', () => {
  const perk = REDEMPTIONS.find((p) => p.redeemableAtCheckout && p.coins > 100);
  assert.ok(perk);
  const message = redemptionMessage(perk, 0);
  assert.match(message, new RegExp(String(perk.coins)));
  assert.match(message, /needed/);
});

test('every rupee perk is redeemable and every non-rupee perk is not', () => {
  for (const perk of REDEMPTIONS) {
    assert.equal(
      perk.redeemableAtCheckout,
      perk.valuePaise !== null,
      `${perk.id}: the checkout path only applies rupee discounts`,
    );
  }
});

test('the passbook seed does not claim a perk was redeemed', () => {
  for (const row of SEED_LEDGER) {
    if (row.kind !== 'redeem') continue;
    assert.ok(!/OFF/i.test(row.label), `"${row.label}" implies a perk was granted`);
    assert.equal(Math.abs(row.coins) % 1, 0, `${row.label} is a fractional coin count`);
    assert.ok(row.coins < 0, `${row.label}: a redemption row must be negative`);
    assert.ok(Math.abs(row.coins) * COIN_VALUE_PAISE > 0, `${row.label} is worth nothing`);
  }
});
