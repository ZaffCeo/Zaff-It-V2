/**
 * The welcome offers are three promises with money attached, and until now
 * nothing checked that the promise in the headline was the promise in the data.
 *
 * These are the failure modes that produce a support ticket rather than an error:
 *
 *   - headline says "₹30 OFF", the coupon grants ₹3,000 (paise vs rupees)
 *   - terms say "Min. order ₹299", the gate is at ₹199
 *   - a "FREE DELIVERY" badge at a threshold the fee table already covers, so the
 *     customer is told they are getting something they already had
 *   - two slides sharing one code, so the campaign pays out twice
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { WELCOME_OFFER_DATA } from '../src/features/home/logic/welcomeOfferData.ts';
import {
  DELIVERY_RULE,
  deliveryFeePaise,
} from '../../../packages/shared/src/pricing/deliveryFee.ts';

const FREE_ROW = DELIVERY_RULE[DELIVERY_RULE.length - 1].minCartPaise;

/** First ₹ amount printed in a copy string, in paise. */
function rupeesInCopy(copy: string): number | null {
  const match = copy.match(/₹\s?([\d,]+)/);
  if (!match) return null;
  return Number(match[1].replace(/,/g, '')) * 100;
}

test('the headline discount is the discount actually granted', () => {
  for (const offer of WELCOME_OFFER_DATA) {
    const headline = rupeesInCopy(offer.headline);
    if (headline === null) {
      assert.equal(
        offer.gives.discountPaise,
        0,
        `${offer.id}: headline promises no discount but grants ${offer.gives.discountPaise}`,
      );
      continue;
    }
    assert.equal(
      offer.gives.discountPaise,
      headline,
      `${offer.id}: headline says ₹${headline / 100} off, data grants ₹${offer.gives.discountPaise / 100}`,
    );
  }
});

test('the terms line quotes the real minimum order', () => {
  for (const offer of WELCOME_OFFER_DATA) {
    const quoted = rupeesInCopy(offer.terms);
    assert.ok(quoted !== null, `${offer.id}: terms quote no minimum, but one is enforced`);
    assert.equal(
      quoted,
      offer.minOrderPaise,
      `${offer.id}: terms say ₹${(quoted ?? 0) / 100}, the gate is ₹${offer.minOrderPaise / 100}`,
    );
  }
});

test('a free-delivery promise has a threshold, and a threshold has a promise', () => {
  for (const offer of WELCOME_OFFER_DATA) {
    if (offer.gives.freeDelivery) {
      assert.notEqual(
        offer.freeDeliveryThresholdPaise,
        null,
        `${offer.id} promises free delivery with no threshold — the badge means nothing`,
      );
    } else {
      assert.equal(
        offer.freeDeliveryThresholdPaise,
        null,
        `${offer.id} carries a free-delivery threshold it does not promise`,
      );
    }
  }
});

test('no offer asks for more spend than the fee table already rewards', () => {
  for (const offer of WELCOME_OFFER_DATA) {
    if (offer.freeDeliveryThresholdPaise === null) continue;
    assert.ok(
      offer.freeDeliveryThresholdPaise <= FREE_ROW,
      `${offer.id} needs ₹${offer.freeDeliveryThresholdPaise / 100} for free delivery, but the fee table gives it at ₹${FREE_ROW / 100}`,
    );
  }
});

/**
 * A "FREE DELIVERY" badge is only a benefit where a fee exists.
 *
 * At ₹199 the fee table charges ₹15, so waiving it is real money. At ₹299 it
 * charges nothing — advertising free delivery there is crediting the customer for
 * something they already had, which is exactly what WELCOME30 used to do. The
 * claim was removed from the data; the artwork that still prints it is listed
 * with the founder-blocked design items.
 */
test('a welcome offer only advertises a fee that exists', () => {
  const offenders: string[] = [];
  for (const offer of WELCOME_OFFER_DATA) {
    if (!offer.gives.freeDelivery || offer.freeDeliveryThresholdPaise === null) continue;
    const feeAtThreshold = deliveryFeePaise(offer.freeDeliveryThresholdPaise);
    if (feeAtThreshold === 0) {
      offenders.push(
        `${offer.id} advertises "free delivery" at ₹${offer.freeDeliveryThresholdPaise / 100}, where delivery is already free`,
      );
    }
  }
  assert.deepEqual(offenders, []);
});

test('codes and ids are unique', () => {
  const codes = WELCOME_OFFER_DATA.map((o) => o.code);
  const ids = WELCOME_OFFER_DATA.map((o) => o.id);
  assert.equal(new Set(codes).size, codes.length, 'a duplicate code pays out twice');
  assert.equal(new Set(ids).size, ids.length);
});

test('every offer is worth a whole number of Z-Coins, as the reward rule requires', async () => {
  const { rewardCoinsFor } = await import('../src/features/home/logic/welcomeOfferData.ts');
  const expected: Record<string, number> = {
    WELCOME30: 300, // ₹30 off
    WELCOME50: 500, // ₹50 off
    'WELCOME FREE': 150, // the ₹15 fee waived at ₹199
  };
  for (const offer of WELCOME_OFFER_DATA) {
    const coins = rewardCoinsFor(offer);
    assert.ok(coins > 0, `${offer.id} pays no reward — a welcome offer that grants nothing`);
    assert.equal(coins, expected[offer.id], `${offer.id} pays ${coins} coins`);
    assert.equal(coins % 1, 0, 'coins are whole');
  }
});
