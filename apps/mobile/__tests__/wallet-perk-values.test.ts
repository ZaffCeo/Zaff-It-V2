/**
 * A perk's ₹ label must be what its coins actually buy.
 *
 * The wallet converts at 1 coin = 10 paise at checkout
 * (`v_wallet_discount_paise := v_wallet_coins * 10`), so the only honest pairing
 * is: label says ₹N, the perk costs N × 10 coins. The catalogue used to read
 * "₹50 OFF" for 450 coins — ₹45 — which is a promise the checkout would not keep.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  REDEMPTIONS,
  canAfford,
  coinsShort,
} from '../src/screens/customer/account/walletRewards.ts';
import { COIN_VALUE_PAISE, coinsToPaise } from '../../../packages/shared/src/reward.ts';

const rupeesIn = (label: string): number | null => {
  const m = label.match(/₹\s?([\d,]+)/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

test('a rupee label is exactly what the coin price is worth', () => {
  for (const perk of REDEMPTIONS) {
    const quoted = rupeesIn(perk.label);
    if (quoted === null) continue;
    assert.equal(
      perk.coins,
      (quoted * 100) / COIN_VALUE_PAISE,
      `${perk.id}: "${perk.label}" costs ${perk.coins} coins, which checkout values at ₹${coinsToPaise(perk.coins) / 100}`,
    );
    assert.equal(perk.valuePaise, quoted * 100, `${perk.id}: declared value disagrees with label`);
  }
});

test('goods and services declare no rupee promise', () => {
  for (const perk of REDEMPTIONS) {
    if (rupeesIn(perk.label) === null) {
      assert.equal(perk.valuePaise, null, `${perk.id}: carries a rupee value it does not quote`);
    }
  }
});

test('every perk is worth more than it costs to earn at the stated rate', () => {
  /* 1 coin per ₹10 spent means a coin costs the customer ₹10 of spend; a perk
   * priced below that is a loss leader, which is allowed - but never a swap that
   * gives back less than the coins are worth in the wallet. */
  for (const perk of REDEMPTIONS) {
    assert.ok(perk.coins > 0, `${perk.id} costs no coins`);
    assert.ok(coinsToPaise(perk.coins) > 0, `${perk.id} is worth nothing`);
    if (perk.valuePaise !== null) {
      assert.ok(
        perk.valuePaise >= coinsToPaise(perk.coins),
        `${perk.id} is worth less than the coins it spends`,
      );
    }
  }
});

test('affordability is inclusive at the boundary', () => {
  const perk = REDEMPTIONS.find((p) => p.id === 'r10');
  assert.ok(perk);
  assert.equal(canAfford(perk.coins, perk), true, 'exactly enough coins must be affordable');
  assert.equal(canAfford(perk.coins - 1, perk), false);
  assert.equal(coinsShort(perk.coins - 1, perk), 1);
  assert.equal(coinsShort(perk.coins, perk), 0);
});
