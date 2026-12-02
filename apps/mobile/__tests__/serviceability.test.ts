/**
 * Serviceability gate tests — the rule that decides whether a cart can be
 * checked out at all. Run with: node --test apps/mobile/__tests__/*.test.ts
 *
 * These pin the behaviour checkout and the address book depend on, including
 * the cases that used to leak through: a "Makrana Road, Jaipur" address and a
 * (0, 0) coordinate pair.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAKRANA_CENTER,
  MAKRANA_PINCODE,
  SERVICE_RADIUS_KM,
  distanceKm,
  isMakranaServiceable,
} from '../src/utils/serviceability.ts';

test('the Makrana pincode is always serviceable', () => {
  assert.equal(
    isMakranaServiceable({ city: 'anywhere', pincode: ` ${MAKRANA_PINCODE} ` }),
    true,
  );
});

test('a point at the zone centre and inside the radius is serviceable', () => {
  assert.equal(
    isMakranaServiceable({
      city: '',
      pincode: '000000',
      lat: MAKRANA_CENTER.lat,
      lng: MAKRANA_CENTER.lng,
    }),
    true,
  );
});

test('a point just outside the radius is not serviceable', () => {
  // ~0.5 degrees of latitude is ~55 km — comfortably outside a 12 km zone.
  assert.equal(
    isMakranaServiceable({
      city: 'Jaipur',
      pincode: '302001',
      lat: MAKRANA_CENTER.lat + 0.5,
      lng: MAKRANA_CENTER.lng,
    }),
    false,
  );
});

test('a (0, 0) coordinate pair is treated as unknown, not as a location', () => {
  assert.equal(
    isMakranaServiceable({ city: 'Jaipur', pincode: '302001', lat: 0, lng: 0 }),
    false,
  );
  // …and with a Makrana city name it still resolves through the city match.
  assert.equal(isMakranaServiceable({ city: 'Makrana', pincode: '', lat: 0, lng: 0 }), true);
});

test('city matching is exact, never a substring', () => {
  assert.equal(isMakranaServiceable({ city: 'Makrana', pincode: '' }), true);
  assert.equal(isMakranaServiceable({ city: '  makrana , rajasthan ', pincode: '' }), true);
  assert.equal(isMakranaServiceable({ city: 'Makrana Road, Jaipur', pincode: '' }), false);
  assert.equal(isMakranaServiceable({ city: 'Borawar', pincode: '341502' }), false);
});

test('an unknown location with no coordinates and no pincode is not serviceable', () => {
  assert.equal(isMakranaServiceable({ city: '', pincode: '' }), false);
});

test('distanceKm is symmetric and zero for identical points', () => {
  assert.equal(distanceKm(27.0378, 74.7185, 27.0378, 74.7185), 0);
  const a = distanceKm(MAKRANA_CENTER.lat, MAKRANA_CENTER.lng, 26.9124, 75.7873);
  const b = distanceKm(26.9124, 75.7873, MAKRANA_CENTER.lat, MAKRANA_CENTER.lng);
  assert.ok(Math.abs(a - b) < 1e-9);
  // Makrana → Jaipur is roughly 100 km; assert only a sane order of magnitude.
  assert.ok(a > 50 && a < 200, `expected a plausible distance, got ${a}`);
});

test('the radius constant stays a small, explicit number of km', () => {
  assert.equal(SERVICE_RADIUS_KM, 12);
});
