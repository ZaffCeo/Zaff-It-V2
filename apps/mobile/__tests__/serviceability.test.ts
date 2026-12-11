/**
 * Serviceability gate tests — the rule that decides whether a cart can be
 * checked out at all. Run with: node --test apps/mobile/__tests__/*.test.ts
 *
 * The zone circles are copied from `public.service_zones`; these tests pin the
 * behaviour checkout and the address book depend on, including the cases that
 * used to leak through: an out-of-zone address carrying the Makrana pincode,
 * "Makrana Road, Jaipur", and a (0, 0) coordinate pair.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAKRANA_CENTER,
  MAKRANA_PINCODE,
  MAKRANA_ZONES,
  distanceKm,
  isMakranaServiceable,
  zoneForPoint,
} from '../src/shared/utils/serviceability.ts';

test('the zone list matches the live service_zones rows', () => {
  assert.deepEqual(
    MAKRANA_ZONES.map((z) => [
      z.code,
      z.radiusKm,
      z.baseDeliveryFeePaise,
      z.freeDeliveryThresholdPaise,
    ]),
    [
      ['MKN-CENTRAL', 5, 2000, 19900],
      ['MKN-BORAWAR-IND', 6, 2500, 24900],
    ],
  );
});

test('the Makrana pincode alone is serviceable when there are no coordinates', () => {
  assert.equal(isMakranaServiceable({ city: 'anywhere', pincode: ` ${MAKRANA_PINCODE} ` }), true);
});

test('coordinates win over the pincode: a far address is not serviceable', () => {
  // ~11 km east of MKN-CENTRAL: inside the old 12 km assumption, outside both
  // real zones.
  assert.equal(
    isMakranaServiceable({
      city: 'Makrana',
      pincode: MAKRANA_PINCODE,
      lat: MAKRANA_CENTER.lat,
      lng: MAKRANA_CENTER.lng + 0.11,
    }),
    false,
  );
});

test('both zone centres are serviceable', () => {
  for (const zone of MAKRANA_ZONES) {
    assert.equal(
      isMakranaServiceable({ city: '', pincode: '000000', lat: zone.lat, lng: zone.lng }),
      true,
    );
    assert.equal(zoneForPoint(zone.lat, zone.lng)?.code, zone.code);
  }
});

test('a point just outside a zone radius is not serviceable', () => {
  // 0.5 degrees of latitude is ~55 km.
  assert.equal(
    isMakranaServiceable({
      city: 'Jaipur',
      pincode: '302001',
      lat: MAKRANA_CENTER.lat + 0.5,
      lng: MAKRANA_CENTER.lng,
    }),
    false,
  );
  assert.equal(zoneForPoint(MAKRANA_CENTER.lat + 0.5, MAKRANA_CENTER.lng), null);
});

test('a (0, 0) coordinate pair is treated as unknown, not as a location', () => {
  assert.equal(isMakranaServiceable({ city: 'Jaipur', pincode: '302001', lat: 0, lng: 0 }), false);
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
  assert.equal(distanceKm(27.0378, 74.725, 27.0378, 74.725), 0);
  const a = distanceKm(MAKRANA_CENTER.lat, MAKRANA_CENTER.lng, 26.9124, 75.7873);
  const b = distanceKm(26.9124, 75.7873, MAKRANA_CENTER.lat, MAKRANA_CENTER.lng);
  assert.ok(Math.abs(a - b) < 1e-9);
  // Makrana → Jaipur is roughly 100 km; assert only a sane order of magnitude.
  assert.ok(a > 50 && a < 200, `expected a plausible distance, got ${a}`);
});
