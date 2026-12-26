import assert from 'node:assert/strict';
import test from 'node:test';

import { pickCartSponsor } from '../src/features/cart/sponsored/pickSponsor.ts';

const row = {
  campaign_id: 'c1',
  store_id: 's1',
  store_name: 'Shree Kirana',
  headline: 'Fresh produce in 20 min',
  prep_time_minutes: 20,
};

test('a complete sponsored row is returned', () => {
  assert.deepEqual(pickCartSponsor([row]), row);
});

test('no rows, or a non-array payload, means no ad', () => {
  assert.equal(pickCartSponsor([]), null);
  assert.equal(pickCartSponsor(null), null);
  assert.equal(pickCartSponsor({}), null);
});

test('a paid slot with no reason is never shown', () => {
  assert.equal(pickCartSponsor([{ ...row, headline: '   ' }]), null);
  assert.equal(pickCartSponsor([{ ...row, headline: undefined }]), null);
});

test('a row missing its ids is rejected', () => {
  assert.equal(pickCartSponsor([{ ...row, campaign_id: '' }]), null);
  assert.equal(pickCartSponsor([{ ...row, store_id: undefined }]), null);
  assert.equal(pickCartSponsor([{ ...row, store_name: 42 }]), null);
});

test('only the first row is considered', () => {
  assert.equal(pickCartSponsor([{ ...row, headline: '' }, row]), null);
});
