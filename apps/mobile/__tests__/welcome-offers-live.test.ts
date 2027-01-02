import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterWelcomeOffersByCodes,
  isWelcomeCampaignActive,
} from '../src/features/home/logic/welcomeOffers.ts';

test('filterWelcomeOffersByCodes keeps all slides when the live list is empty', () => {
  const offers = [{ code: 'WELCOME30' }, { code: 'WELCOME50' }];
  assert.deepEqual(filterWelcomeOffersByCodes(offers, []), offers);
});

test('filterWelcomeOffersByCodes keeps only live codes', () => {
  const offers = [{ code: 'WELCOME30' }, { code: 'WELCOME50' }, { code: 'WELCOMEFREE' }];
  const out = filterWelcomeOffersByCodes(offers, ['WELCOME50']);
  assert.deepEqual(
    out.map((o) => o.code),
    ['WELCOME50'],
  );
});

test('isWelcomeCampaignActive is false for a missing or inactive campaign', () => {
  assert.equal(isWelcomeCampaignActive(null), false);
  assert.equal(isWelcomeCampaignActive({ is_active: false }), false);
});

test('isWelcomeCampaignActive is false once the end date has passed', () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();
  assert.equal(isWelcomeCampaignActive({ is_active: true, ends_at: past }), false);
});

test('isWelcomeCampaignActive is true for an active, open-ended campaign', () => {
  assert.equal(isWelcomeCampaignActive({ is_active: true, ends_at: null }), true);
});
