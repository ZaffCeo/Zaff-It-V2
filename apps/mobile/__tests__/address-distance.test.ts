/**
 * Metres, and the two lines they decide between.
 *
 * A wrong address costs a delivery, a refund and a support call. The fix is a
 * subtraction, so the subtraction is tested rather than eyeballed — including the
 * cases where a naive implementation returns `NaN` and the screen would either crash
 * or, worse, print "You're about 0 km away" for a coordinate that does not exist.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../src/features/address/distance.ts');

/** Makrana, roughly the bus stand — the centre every zone in 024 is drawn around. */
const MAKRANA = { lat: 27.0365, lng: 74.7245 };

test('the same point is zero metres, exactly', async () => {
  const { distanceMeters } = await load();
  assert.equal(distanceMeters(MAKRANA, MAKRANA), 0);
  assert.equal(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 0 }), 0);
});

test('one degree of latitude is 111 km, to within a few metres', async () => {
  const { distanceMeters } = await load();
  const oneDegree = distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
  assert.ok(
    Math.abs(oneDegree - 111_195) < 5,
    `expected ~111195 m for a degree of latitude, got ${oneDegree.toFixed(1)}`,
  );
});

test('a degree of longitude shrinks towards the poles', async () => {
  const { distanceMeters } = await load();
  const equator = distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
  const sixty = distanceMeters({ lat: 60, lng: 0 }, { lat: 60, lng: 1 });
  const eighty = distanceMeters({ lat: 80, lng: 0 }, { lat: 80, lng: 1 });
  assert.ok(Math.abs(equator - 111_195) < 5);
  /* cos(60°) = 0.5, cos(80°) ≈ 0.1736 — the cosine, not a guess. */
  assert.ok(Math.abs(sixty / equator - 0.5) < 0.001, `got ratio ${(sixty / equator).toFixed(4)}`);
  assert.ok(Math.abs(eighty / equator - Math.cos((80 * Math.PI) / 180)) < 0.001);
});

test('antipodes and the poles stay finite — the asin clamp', async () => {
  const { distanceMeters } = await load();
  const antipodes = distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
  assert.ok(Number.isFinite(antipodes), 'antipodes must not be NaN');
  /* Half the circumference: ~20 015 km. */
  assert.ok(Math.abs(antipodes - Math.PI * 6_371_008.8) < 50, `got ${antipodes}`);
  const pole = distanceMeters({ lat: 90, lng: 0 }, { lat: -90, lng: 0 });
  assert.ok(Number.isFinite(pole) && pole > 20_000_000);
});

test('a broken coordinate is NaN, not zero', async () => {
  const { distanceMeters, driftTone } = await load();
  const broken = [
    { lat: Number.NaN, lng: 0 },
    { lat: 0, lng: Number.POSITIVE_INFINITY },
    { lat: '27' as unknown as number, lng: 74 },
  ];
  for (const point of broken) {
    assert.ok(
      Number.isNaN(distanceMeters(MAKRANA, point)),
      'a bad pin must never look like "you are already here"',
    );
    /* And it must render as silence, not as an accusation. */
    assert.equal(driftTone(distanceMeters(MAKRANA, point)), 'near');
  }
});

test('the thresholds: 300 m and 5 km, and nothing in between changes the rule', async () => {
  const { driftTone } = await load();
  assert.equal(driftTone(0), 'near');
  assert.equal(driftTone(299), 'near');
  assert.equal(driftTone(300), 'near', '300 m is still "here" — the nudge starts past it');
  assert.equal(driftTone(301), 'far');
  assert.equal(driftTone(1_200), 'far');
  assert.equal(driftTone(5_000), 'far', 'exactly 5 km is a long delivery, not a wrong place');
  assert.equal(driftTone(5_001), 'wrong-place');
  assert.equal(driftTone(40_000), 'wrong-place');
  /* Negative and NaN can only come from a bug upstream; both are silent. */
  assert.equal(driftTone(-5), 'near');
  assert.equal(driftTone(Number.NaN), 'near');
});

test('the distance reads to 100 m, and never as a false precision', async () => {
  const { formatKm } = await load();
  assert.equal(formatKm(301), '0.3');
  assert.equal(formatKm(1_200), '1.2');
  assert.equal(formatKm(1_249), '1.2');
  assert.equal(formatKm(1_250), '1.3');
  assert.equal(formatKm(4_999), '5.0');
  assert.equal(formatKm(0), '0.0');
  assert.equal(formatKm(Number.NaN), '');
});
