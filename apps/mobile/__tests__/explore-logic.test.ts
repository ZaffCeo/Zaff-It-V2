/**
 * Explore logic — the rules a customer would notice if they were wrong.
 *
 * These tests exist because the alternative way to find these bugs is to open the
 * app in Makrana, and by then a customer has already been told that a shut pharmacy
 * delivers in 25 minutes.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

const {
  availableNowCount,
  inZone,
  matchesZoneAndQuery,
  moveQuote,
  openLabel,
  roundTo5,
  sortByAvailability,
  vehiclesForPickup,
  visibleBusinesses,
  zoneDistanceKm,
} = await import('../src/features/explore/exploreLogic.ts');

const { karigars, localBusinesses, pharmacies, vehicles } =
  await import('../src/features/explore/exploreSeed.ts');
/* The English dictionary — the seed builders take `t`, so the tests pass it. */
const { en: T } = await import('../src/i18n/locales/en.ts');

const KARIGARS = karigars(T);
const PHARMACIES = pharmacies(T);
const LOCAL_BUSINESSES = localBusinesses(T);
const VEHICLES = vehicles(T);

// ── Zone filtering ───────────────────────────────────────────────────────────

test('`all` is a filter value, not a place — it keeps every zone', () => {
  for (const zone of ['station_rd', 'marble_mandi', 'gunawati', 'borawar']) {
    assert.equal(inZone({ zone }, 'all'), true, `${zone} must survive the All chip`);
  }
});

test('a zone chip hides other zones, in both directions', () => {
  assert.equal(inZone({ zone: 'borawar' }, 'station_rd'), false);
  assert.equal(inZone({ zone: 'station_rd' }, 'borawar'), false);
  assert.equal(inZone({ zone: 'borawar' }, 'borawar'), true);
});

test('zone + search compose: a Borawar karigar is not found under Station Rd', () => {
  const borawar = matchesZoneAndQuery(KARIGARS, 'borawar', '');
  assert.ok(borawar.length > 0, 'Borawar has at least one karigar');
  assert.equal(
    borawar.every((k) => k.zone === 'borawar'),
    true,
  );
  // Same query, wrong zone: the search term must not override the chip.
  assert.equal(matchesZoneAndQuery(KARIGARS, 'station_rd', 'borawar').length, 0);
});

test('search reaches the words a customer would type', () => {
  // By trade, by what they fix, and by zone label.
  assert.ok(matchesZoneAndQuery(KARIGARS, 'all', 'gas').length > 0, 'gas → the AC karigar');
  assert.ok(matchesZoneAndQuery(KARIGARS, 'all', 'cutter').length > 0, 'cutter → the machine man');
  assert.ok(matchesZoneAndQuery(KARIGARS, 'all', 'gunawati').length > 0, 'zone name is searchable');
  assert.equal(matchesZoneAndQuery(KARIGARS, 'all', 'zzz-nothing').length, 0);
});

test('a shut partner is still listed under the chip that promises the place', () => {
  /*
   * Hiding the only plumber in Borawar because he is busy leaves an empty screen
   * that reads as broken. He stays, with his real state, and sorts last.
   */
  const borawar = matchesZoneAndQuery(KARIGARS, 'borawar', '');
  assert.ok(
    borawar.some((k) => k.openState.kind === 'closed'),
    'the busy plumber is still here',
  );
});

test('open partners sort before shut ones, and distance breaks the tie', () => {
  const sorted = sortByAvailability(KARIGARS);
  const firstClosed = sorted.findIndex((k) => k.openState.kind === 'closed');
  const lastOpen = sorted.map((k) => k.openState.kind).lastIndexOf('open');
  assert.ok(firstClosed === -1 || lastOpen < firstClosed, 'every open partner comes first');

  const open = sorted.filter((k) => k.openState.kind === 'open');
  for (let i = 1; i < open.length; i += 1) {
    const prev = open[i - 1].distanceKm ?? Infinity;
    const cur = open[i].distanceKm ?? Infinity;
    assert.ok(prev <= cur, 'open partners are nearest-first');
  }
});

test('sorting is deterministic — no rows swapping on every render', () => {
  const a = sortByAvailability(KARIGARS).map((k) => k.id);
  const b = sortByAvailability([...KARIGARS].reverse()).map((k) => k.id);
  assert.deepEqual(a, b);
});

// ── Availability wording ─────────────────────────────────────────────────────

test('a shut shop always says when it reopens', () => {
  /*
   * "Closed" alone makes the customer guess between ten minutes and ten hours.
   * Every closed state in the seed data must carry a reopen hour.
   */
  for (const partner of [...KARIGARS, ...PHARMACIES]) {
    if (partner.openState.kind === 'closed') {
      assert.ok(
        partner.openState.reopens.trim().length > 0,
        `${partner.name} is closed without saying when it reopens`,
      );
      assert.match(openLabel(partner.openState), /·/, 'the label joins state and reopen time');
    }
  }
});

test('availableNowCount counts open partners, not partners', () => {
  const open = KARIGARS.filter((k) => k.openState.kind === 'open').length;
  assert.equal(availableNowCount(KARIGARS), open);
  assert.ok(open < KARIGARS.length, 'the fixture has at least one shut partner to be meaningful');
});

// ── Zaff Move ────────────────────────────────────────────────────────────────

test('distance between zones is symmetric and zero within a zone', () => {
  assert.equal(zoneDistanceKm('station_rd', 'station_rd'), 0);
  assert.equal(zoneDistanceKm('station_rd', 'borawar'), zoneDistanceKm('borawar', 'station_rd'));
  assert.ok(zoneDistanceKm('station_rd', 'borawar') > 3, 'Borawar is not next door');
});

test('every fare is an integer number of paise — no float ever reaches money', () => {
  /*
   * The repo's money rule is integer paise, never floats. A band of 85.1 rupees used
   * to come out of a float multiply; these assertions are what stop that coming back.
   */
  for (const v of VEHICLES.filter((x) => !x.isHeavyLogistics)) {
    for (const km of [0, 0.1, 1, 2.8, 4.1, 7.9]) {
      const q = moveQuote(
        { vehicle: v.id, pickupZone: 'station_rd', dropZone: 'borawar', distanceKm: km },
        T,
      );
      assert.equal(Number.isInteger(q.farePaise.min), true, `${v.id} @ ${km}km min`);
      assert.equal(Number.isInteger(q.farePaise.max), true, `${v.id} @ ${km}km max`);
      assert.equal(q.farePaise.min % 500, 0, `${v.id} @ ${km}km min is a ₹5 step`);
      assert.equal(q.farePaise.max % 500, 0, `${v.id} @ ${km}km max is a ₹5 step`);
      assert.ok(q.farePaise.min <= q.farePaise.max, `${v.id} band is ordered`);
    }
  }
});

test('a fare estimate is a band, and it rises with distance', () => {
  const near = moveQuote(
    {
      vehicle: 'auto_sawari',
      pickupZone: 'station_rd',
      dropZone: 'marble_mandi',
      distanceKm: 2.8,
    },
    T,
  );
  const far = moveQuote(
    {
      vehicle: 'auto_sawari',
      pickupZone: 'station_rd',
      dropZone: 'borawar',
      distanceKm: 4.2,
    },
    T,
  );
  assert.ok(near.farePaise.min < near.farePaise.max, 'a meter cannot know traffic — it is a band');
  assert.ok(far.farePaise.min > near.farePaise.min, 'further must not be cheaper');
  assert.equal(near.requiresRfq, false);
});

test('a zero-km trip is not free — it is the base fare', () => {
  const quote = moveQuote(
    {
      vehicle: 'city_bike',
      pickupZone: 'station_rd',
      dropZone: 'station_rd',
      distanceKm: 0,
    },
    T,
  );
  assert.ok(quote.farePaise.min >= 20, 'the bike still costs its base');
  assert.match(quote.basisLabel, /Base ₹25/);
});

test('the fare basis names inputs the customer can check', () => {
  const quote = moveQuote(
    {
      vehicle: 'auto_sawari',
      pickupZone: 'station_rd',
      dropZone: 'borawar',
      distanceKm: 4.2,
    },
    T,
  );
  assert.match(quote.basisLabel, /₹40/);
  /*
   * The base fare buys the first 2 km ("Base ₹40 (2 km)"), so a 4.2 km auto trip is
   * billed for 2.2 km — the basis names the distance the meter charges for, not the
   * distance the map draws. The old assertion wanted 4.2 here, which is exactly the
   * double-charge the v3 rate card removed.
   */
  assert.match(quote.basisLabel, /2\.2 km/);
});

test('the base fare covers its included kilometres', () => {
  /*
   * A 1.5 km auto trip is inside the base's 2 km. The quote must be the base and
   * nothing else — no distance line, no phantom per-km charge, and an integer band.
   */
  const quote = moveQuote(
    { vehicle: 'auto_sawari', pickupZone: 'station_rd', dropZone: 'gunawati', distanceKm: 1.5 },
    T,
  );
  // The ±12% band still brackets the base; what must not appear is a distance
  // charge, because the whole 1.5 km sits inside the base's 2 km.
  assert.ok(quote.farePaise.min <= 4000, `min ${quote.farePaise.min}`);
  assert.ok(quote.farePaise.max >= 4000, `max ${quote.farePaise.max}`);
  assert.ok(quote.farePaise.max - quote.farePaise.min <= 1000);
  assert.match(quote.basisLabel, /₹40/);
  assert.doesNotMatch(quote.basisLabel, /\/km/);
});

test('a hydra crane is never given a confident price', () => {
  /*
   * A marble slab job needs tonnage, access and a site visit. A number printed
   * without those is the one thing this whole feature keeps refusing to do.
   */
  const quote = moveQuote(
    {
      vehicle: 'hydra_crane',
      pickupZone: 'marble_mandi',
      dropZone: 'marble_mandi',
      distanceKm: 1.2,
    },
    T,
  );
  assert.equal(quote.requiresRfq, true);
  assert.equal(quote.farePaise.min, quote.farePaise.max, 'no band for a job that needs a quote');
  assert.match(quote.basisLabel, /tonnage|site|टनभार/i);
});

test('a hydra crane is only offered from the Mandi side', () => {
  const fromMandi = vehiclesForPickup('marble_mandi', T).map((v) => v.id);
  const fromGunawati = vehiclesForPickup('gunawati', T).map((v) => v.id);
  assert.ok(fromMandi.includes('hydra_crane'), 'slabs are at the Mandi');
  assert.equal(fromGunawati.includes('hydra_crane'), false, 'no crane is dispatched to Gunawati');
  // The ordinary vehicles are available everywhere.
  for (const v of fromGunawati) assert.ok(!VEHICLES.find((x) => x.id === v)?.isHeavyLogistics);
});

test('every non-heavy vehicle has a real per-km price — none falls through to 0', () => {
  for (const v of VEHICLES.filter((x) => !x.isHeavyLogistics)) {
    const oneKm = moveQuote(
      { vehicle: v.id, pickupZone: 'station_rd', dropZone: 'borawar', distanceKm: 1 },
      T,
    );
    const twoKm = moveQuote(
      { vehicle: v.id, pickupZone: 'station_rd', dropZone: 'borawar', distanceKm: 2 },
      T,
    );
    assert.ok(oneKm.farePaise.min > 0, `${v.id} must cost something`);
    assert.ok(
      twoKm.farePaise.min >= oneKm.farePaise.min,
      `${v.id} must not get cheaper with distance`,
    );
  }
});

test('rounding keeps fares on ₹5 steps and never negative', () => {
  assert.equal(roundTo5(41.9), 40);
  assert.equal(roundTo5(43.1), 45);
  assert.equal(roundTo5(-10), 0);
  assert.equal(roundTo5(Number.NaN), 0);
});

// ── Business directory ──────────────────────────────────────────────────────

test('open businesses come first, shut ones still appear', () => {
  const rows = visibleBusinesses(LOCAL_BUSINESSES, 'all', '');
  assert.equal(rows.length, LOCAL_BUSINESSES.length);
  const firstShut = rows.findIndex((b) => b.openState.kind === 'closed');
  const lastOpen = rows.map((b) => b.openState.kind).lastIndexOf('open');
  assert.ok(firstShut === -1 || lastOpen < firstShut);
});

test('the directory filters by zone and by category word', () => {
  assert.equal(
    visibleBusinesses(LOCAL_BUSINESSES, 'borawar', '').every((b) => b.zone === 'borawar'),
    true,
  );
  assert.ok(visibleBusinesses(LOCAL_BUSINESSES, 'all', 'print').length > 0);
  assert.equal(visibleBusinesses(LOCAL_BUSINESSES, 'all', 'nothing-here').length, 0);
});
