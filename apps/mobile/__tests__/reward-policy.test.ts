/**
 * Rewards are paid in Z-Coins, and the rate is checked against the database.
 *
 * The dangerous version of this rule is a screen that says "₹30 off" while the
 * grant is 30 coins — a 10× error, ₹27 of real money, and invisible to the type
 * system because both sides are `number`. So the rate is asserted against the
 * SQL that actually redenominates a wallet, not against a second constant in JS.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  COIN_VALUE_PAISE,
  MIN_REDEEM_COINS,
  REWARD_CURRENCY,
  coinsToPaise,
  describeReward,
  paiseToCoins,
} from '../../../packages/shared/src/reward.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const DB = join(HERE, '..', '..', '..', 'infrastructure', 'database');

test('one coin is ten paise, exactly as the database redenominates it', () => {
  assert.equal(COIN_VALUE_PAISE, 10);
  const sql = readdirSync(DB)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => readFileSync(join(DB, f), 'utf8'))
    .join('\n');
  assert.match(
    sql,
    /v_wallet_discount_paise\s*:=\s*v_wallet_coins\s*\*\s*10\b/,
    'the wallet redenomination moved — COIN_VALUE_PAISE is now wrong everywhere',
  );
});

test('rewards are paid in coins, by name', () => {
  assert.equal(REWARD_CURRENCY, 'zcoin');
});

test('rupees to coins rounds in the customer’s favour', () => {
  assert.equal(paiseToCoins(3_000), 300); // ₹30
  assert.equal(paiseToCoins(2_999), 300); // ₹29.99 still pays 300, never 299
  assert.equal(paiseToCoins(1), 1); // smallest promise is honoured
  assert.equal(paiseToCoins(0), 0);
});

test('coins to rupees never invents money', () => {
  assert.equal(coinsToPaise(300), 3_000);
  assert.equal(coinsToPaise(0), 0);
  assert.equal(coinsToPaise(Number.NaN), 0);
  assert.equal(coinsToPaise(-5), 0);
});

test('the round trip is stable for whole rupees', () => {
  for (const rupees of [1, 10, 25, 30, 50, 199, 299, 499]) {
    const paise = rupees * 100;
    assert.equal(coinsToPaise(paiseToCoins(paise)), paise, `₹${rupees}`);
  }
});

test('a reward reads as coins first, rupees second', () => {
  assert.equal(describeReward(3_000), '300 Z-Coins (₹30)');
  assert.equal(describeReward(500), '50 Z-Coins (₹5)');
});

test('the smallest redemption is not below one coin', () => {
  assert.ok(MIN_REDEEM_COINS >= 1);
  assert.equal(coinsToPaise(MIN_REDEEM_COINS) % COIN_VALUE_PAISE, 0);
});
