/**
 * The rider dot: the numbers that decide the bill, and the page that draws it.
 *
 * Two kinds of test live here, because two kinds of mistake are possible:
 *
 *   1. **A cadence that costs money.** A poll every 3 s, a backoff that never
 *      grows, a timer that survives a delivered order — each is invisible on a
 *      test device and visible on the invoice. `pollIntervalMs`,
 *      `backoffIntervalMs` and `shouldReport` are pure, so they are pinned here.
 *   2. **A page that cannot be moved.** The tracking card is cheap only because
 *      the WebView is built once and the dot is *injected* afterwards. If the
 *      page's script is blocked (a CSP without an inline allowance — which is
 *      exactly the bug this round fixed) or `__zaffSetRider` is missing, the map
 *      either goes blank or reloads on every poll, and both look like "map
 *      problem" rather than "policy problem". Asserted on the built HTML.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const {
  PICKUP_ALLOWANCE_MIN,
  ROUTE_ROAD_FACTOR,
  TOWN_SPEED_KMH,
  TRACK_COOLDOWN_MS,
  TRACK_MAX_INTERVAL_MS,
  TRACK_POLL_DISPATCHED_MS,
  TRACK_POLL_IDLE_MS,
  TRACK_POLL_PREP_MS,
  TRACK_STALE_SECONDS,
  backoffIntervalMs,
  distanceMeters,
  etaForTrack,
  etaMinutes,
  isArriving,
  isStale,
  parseOrderTrack,
  pollIntervalMs,
  riderFirstName,
  riderPoint,
  shouldReport,
  trackEnds,
  usablePoint,
} = await import('../src/features/tracking/riderTrack.ts');
const { buildZaffMapHtml } = await import('../src/features/map/zaffMapHtml.ts');

const MAKRANA = { lat: 27.0437, lng: 74.7241 };
const BORAWAR = { lat: 27.02433, lng: 74.67811 };

/* ── 1. Cadence ───────────────────────────────────────────────────────────── */

test('a dispatched order is polled four times a minute, not twenty', () => {
  assert.equal(pollIntervalMs('dispatched'), TRACK_POLL_DISPATCHED_MS);
  assert.equal(pollIntervalMs('dispatched'), 15_000);
  /* 25 km/h is ~104 m in 15 s — inside the accuracy of the phone's own GPS. */
  assert.ok(pollIntervalMs('dispatched') >= 15_000);
});

test('a finished order is polled zero times', () => {
  for (const status of ['delivered', 'cancelled', 'refunded', 'refund_pending']) {
    assert.equal(pollIntervalMs(status), 0, status);
  }
});

test('the waiting room polls slower than the road', () => {
  assert.ok(pollIntervalMs('packing') > pollIntervalMs('dispatched'));
  assert.equal(pollIntervalMs('packing'), TRACK_POLL_PREP_MS);
  assert.equal(pollIntervalMs('pending'), TRACK_POLL_IDLE_MS);
  /* An unknown status must not become a fast poll. */
  assert.equal(pollIntervalMs('something_new'), TRACK_POLL_IDLE_MS);
});

test('backoff doubles, then stops at two minutes', () => {
  assert.equal(backoffIntervalMs(15_000, 0), 15_000);
  assert.equal(backoffIntervalMs(15_000, 1), 30_000);
  assert.equal(backoffIntervalMs(15_000, 2), 60_000);
  assert.equal(backoffIntervalMs(15_000, 3), TRACK_MAX_INTERVAL_MS);
  /* Five in a row is not a tunnel: park the poller, do not keep knocking. */
  assert.equal(backoffIntervalMs(15_000, 4), TRACK_MAX_INTERVAL_MS);
  assert.equal(backoffIntervalMs(15_000, 5), TRACK_COOLDOWN_MS);
  assert.equal(backoffIntervalMs(15_000, 99), TRACK_COOLDOWN_MS);
  /* Zero means "do not poll at all", and doubling nothing is still nothing. */
  assert.equal(backoffIntervalMs(0, 2), 0);
});

/* ── 2. The rider-side write rule ─────────────────────────────────────────── */

test('the first fix is always sent', () => {
  assert.equal(shouldReport(null, MAKRANA, 1_000), true);
});

test('a stationary rider inside the window sends nothing', () => {
  const last = { point: MAKRANA, atMs: 1_000 };
  assert.equal(shouldReport(last, MAKRANA, 5_000), false);
  /* GPS jitter of a few metres is not movement. */
  assert.equal(shouldReport(last, { lat: MAKRANA.lat + 0.00005, lng: MAKRANA.lng }, 5_000), false);
});

test('a real move is sent even inside the window', () => {
  const last = { point: MAKRANA, atMs: 1_000 };
  /* ~55 m north. */
  const moved = { lat: MAKRANA.lat + 0.0005, lng: MAKRANA.lng };
  assert.equal(shouldReport(last, moved, 3_000), true);
});

test('after the window even standing still is worth a ping', () => {
  const last = { point: MAKRANA, atMs: 1_000 };
  assert.equal(shouldReport(last, MAKRANA, 1_000 + 15_000), true);
});

test('a missing fix is never sent', () => {
  assert.equal(shouldReport(null, { lat: 0, lng: 0 }, 1_000), false);
  assert.equal(shouldReport(null, { lat: Number.NaN, lng: 74.7 }, 1_000), false);
});

test('useable points exclude the Gulf of Guinea', () => {
  assert.equal(usablePoint({ lat: 0, lng: 0 }), false);
  assert.equal(usablePoint({ lat: 91, lng: 74 }), false);
  assert.equal(usablePoint({ lat: 27, lng: 181 }), false);
  assert.equal(usablePoint(null), false);
  assert.equal(usablePoint(MAKRANA), true);
});

test('the distance is real distance, not degrees', () => {
  const km = distanceMeters(MAKRANA, BORAWAR) / 1000;
  /* Straight-line Makrana–Borawar is ~4.6–4.8 km; degrees would read 0.06. */
  assert.ok(km > 4 && km < 6, `expected 4–6 km, got ${km}`);
});

/* ── ETA ──────────────────────────────────────────────────────────────────── */

/** A straight-line distance in degrees north from `from`, close enough for ETA. */
const north = (from: { lat: number; lng: number }, km: number) => ({
  lat: from.lat + km / 111.32,
  lng: from.lng,
});

const etaCase = (overrides: Record<string, unknown> = {}) =>
  parseOrderTrack({
    order_status: 'rider_assigned',
    task_status: 'picked_up',
    store: { lat: 27.02, lng: 74.71 },
    drop: { lat: 27.031, lng: 74.725 },
    rider: { lat: 27.02, lng: 74.71, age_seconds: 3, name: 'Salim' },
    ...overrides,
  });

test('the ETA is road distance, not crow-flies', () => {
  const track = etaCase({ rider: { ...north({ lat: 27.031, lng: 74.725 }, -2), age_seconds: 3 } });
  const eta = etaForTrack(track);
  assert.ok(eta);
  /* 2 km straight × 1.35 = 2.7 km of road. */
  assert.ok(Math.abs(eta.km - 2.7) < 0.15, `road km was ${eta.km}`);
  const expected = Math.ceil(((eta.km / TOWN_SPEED_KMH) * 60) as number);
  assert.equal(eta.minutes, expected);
  assert.equal(eta.basis, 'rider_to_drop');
});

test('before pickup the ETA includes the counter allowance', () => {
  const rider = { ...north({ lat: 27.031, lng: 74.725 }, -2), age_seconds: 3 };
  const pickedUp = etaForTrack(etaCase({ rider, task_status: 'picked_up' }));
  const assigned = etaForTrack(etaCase({ rider, task_status: 'assigned' }));
  assert.ok(pickedUp && assigned);
  assert.equal(assigned.minutes, pickedUp.minutes + PICKUP_ALLOWANCE_MIN);
});

test('no rider yet still gives an honest shop-to-door ETA', () => {
  const eta = etaForTrack(etaCase({ rider: null, task_status: 'assigned' }));
  assert.ok(eta);
  assert.equal(eta.basis, 'store_to_drop');
  assert.ok(eta.minutes >= PICKUP_ALLOWANCE_MIN + 1);
  /* Same arithmetic as above: the road factor is applied once, not twice. */
  const track = etaCase({ rider: null, task_status: 'assigned' });
  const straight = distanceMeters(track.store, track.drop) / 1000;
  assert.ok(Math.abs(eta.km - straight * ROUTE_ROAD_FACTOR) < 0.11, `km was ${eta.km}`);
});

test('a finished delivery has no ETA', () => {
  for (const taskStatus of ['delivered', 'failed', 'cancelled']) {
    assert.equal(etaForTrack(etaCase({ task_status: taskStatus })), null, taskStatus);
  }
});

test('an ETA without a drop point is not invented', () => {
  assert.equal(etaForTrack(etaCase({ drop: null })), null);
  assert.equal(etaForTrack(etaCase({ drop: { lat: 0, lng: 0 } })), null);
});

test('two minutes or less is "arriving", not a number', () => {
  assert.equal(isArriving(1), true);
  assert.equal(isArriving(2), true);
  assert.equal(isArriving(3), false);
  assert.equal(isArriving(null), false);
});

test('the ETA never says zero minutes', () => {
  const atDoor = etaCase({ rider: { lat: 27.031, lng: 74.725, age_seconds: 1 } });
  assert.equal(etaMinutes(atDoor), 1);
  assert.equal(etaMinutes(null), null);
});

/* ── 3. Staleness ─────────────────────────────────────────────────────────── */

test('a fresh ping is live, an old one is paused', () => {
  assert.equal(isStale(5, 10_000, 10_000), false);
  assert.equal(isStale(TRACK_STALE_SECONDS + 1, 10_000, 10_000), true);
  /* The reply took a minute to arrive: the dot is older than the server said. */
  assert.equal(isStale(40, 10_000, 10_000 + 60_000), true);
  /* An unknown age is treated as old, never as live. */
  assert.equal(isStale(Number.POSITIVE_INFINITY, 10_000, 10_000), true);
});

/* ── 4. Payload parsing ───────────────────────────────────────────────────── */

const PAYLOAD = {
  order_id: 'o-1',
  order_status: 'rider_assigned',
  task_status: 'picked_up',
  store: { lat: MAKRANA.lat, lng: MAKRANA.lng },
  drop: { lat: 27.031, lng: 74.725 },
  rider: {
    lat: 27.025,
    lng: 74.72,
    heading: 92.5,
    recorded_at: '2026-11-26T10:00:00Z',
    age_seconds: 7,
    name: '  Salim Khan ',
  },
};

test('the payload parses into what the card needs', () => {
  const track = parseOrderTrack(PAYLOAD);
  assert.ok(track);
  assert.equal(track.orderStatus, 'rider_assigned');
  assert.equal(track.taskStatus, 'picked_up');
  assert.deepEqual(track.store, MAKRANA);
  assert.equal(track.rider.lat, 27.025);
  assert.equal(track.rider.ageSeconds, 7);
  assert.equal(track.rider.name, 'Salim Khan');
});

test('no rider is a valid answer', () => {
  const track = parseOrderTrack({ ...PAYLOAD, rider: null });
  assert.ok(track);
  assert.equal(track.rider, null);
  assert.equal(riderPoint(track), null);
});

test('a rider at 0,0 is not a rider at 0,0', () => {
  const track = parseOrderTrack({ ...PAYLOAD, rider: { lat: 0, lng: 0, age_seconds: 3 } });
  assert.ok(track);
  assert.equal(track.rider, null);
  assert.equal(riderPoint(track), null);
});

test('garbage degrades to nothing, never to a crash', () => {
  assert.equal(parseOrderTrack(null), null);
  assert.equal(parseOrderTrack('nope'), null);
  const empty = parseOrderTrack({});
  assert.equal(empty.orderStatus, 'unknown');
  assert.equal(empty.store, null);
  assert.equal(empty.drop, null);
  assert.equal(empty.rider, null);
});

test('a numeric-string coordinate is not silently accepted', () => {
  const track = parseOrderTrack({
    ...PAYLOAD,
    rider: { lat: '27.02', lng: '74.7', age_seconds: 1 },
  });
  assert.equal(track.rider, null);
});

test('the ends of the delivery become map points in the map vocabulary', () => {
  const track = parseOrderTrack(PAYLOAD);
  const ends = trackEnds(track);
  assert.equal(ends.length, 2);
  assert.deepEqual(
    ends.map((e) => e.tone),
    ['store', 'customer'],
  );
  assert.equal(ends[0].lat, MAKRANA.lat);
});

test('a first name is a first name', () => {
  assert.equal(riderFirstName('Salim Khan'), 'Salim');
  assert.equal(riderFirstName('  '), null);
  assert.equal(riderFirstName(null), null);
});

/* ── 5. The page ──────────────────────────────────────────────────────────── */

const POINTS = [{ lat: MAKRANA.lat, lng: MAKRANA.lng, label: 'Store', tone: 'store' }];

test('the page can be moved after it loads', () => {
  const html = buildZaffMapHtml(POINTS);
  assert.match(html, /window\.__zaffSetRider\s*=\s*function/);
  assert.match(html, /window\.__zaffMapReady\s*=\s*true/);
  /* The dot is created lazily and moved with setLatLng — not re-rendered. */
  assert.match(html, /setLatLng/);
  assert.match(html, /requestAnimationFrame\(step\)/);
});

test('the mover refuses the coordinates the pins refuse', () => {
  const html = buildZaffMapHtml(POINTS);
  const fn = html.slice(html.indexOf('window.__zaffSetRider'));
  assert.match(fn, /lat === 0 && lng === 0\) return/);
  assert.match(fn, /isFinite\(lat\)/);
});

test('the page its own script needs is allowed to run', () => {
  /*
   * The bug this test exists for: `script-src` listed only the Leaflet CDN, so
   * the page's inline script was blocked by its own CSP — Leaflet loaded, the
   * map was never created, and the card was an empty dark rectangle. An inline
   * allowance is required for a page whose script is built as a string.
   */
  const html = buildZaffMapHtml(POINTS);
  const [scriptSrc] = html.match(/script-src ([^;]*);/)?.slice(1) ?? [''];
  assert.match(scriptSrc, /'unsafe-inline'/, `script-src was: ${scriptSrc}`);
  /* Still no blanket allowance: only that one CDN and that one inline block. */
  /* A bare `https:` source would allow any script host; the pinned CDN is a full URL. */
  assert.equal(
    /(^|\s)https:(\s|;|$)/.test(scriptSrc),
    false,
    `no blanket https: for scripts: ${scriptSrc}`,
  );
  /* And the inline block really is on the page. */
  assert.match(html, /<script>\s*\(function \(\) \{/);
});

test('the credit survives a live rider', () => {
  const html = buildZaffMapHtml(POINTS, { rider: MAKRANA, compact: true });
  /* ODbL: the credit is not conditional on the map having a dot. */
  assert.match(html, /OpenStreetMap/);
  assert.match(html, /ZAFFMAP/);
});
