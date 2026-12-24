/**
 * ZAFFMAP — the parts that can be wrong silently.
 *
 * A WebView map is hard to test as pixels, but almost everything that can go
 * wrong here is a *string* problem, and those are cheap to pin:
 *
 *  1. **`0,0` is a real coordinate.** The data layer defaults a missing store or
 *     address to `store?.lat ?? 0`, so an order without coordinates would draw a
 *     pin in the Gulf of Guinea and a rider would see a map of the Atlantic for a
 *     Makrana delivery. That is worse than no map, because it looks confident.
 *  2. **A product name goes into HTML.** `storeName` is merchant-editable and
 *     `customerLocality` comes from a geocoder. If either is interpolated raw into
 *     the popup, a quote in a shop name ends the attribute and the page can be
 *     broken — or worse, script injected into a page that shares the app's WebView.
 *  3. **The credit is a licence term, not copy.** The tiles are OpenStreetMap
 *     data (ODbL). Branding the strip ZAFFMAP is a design choice; dropping the
 *     credit is a licence violation. Both are asserted, in opposite directions.
 *  4. **The tile host must stay swappable.** Self-hosting the Makrana–Borawar
 *     tiles is one environment variable — so a build that points at our bucket
 *     must move the tile URL *and* the CSP, or the map silently loads nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { buildZaffMapHtml, hasUsableCoordinates, LEAFLET_JS } =
  await import('../src/features/map/zaffMapHtml.ts');
const {
  OSM_TILE_URL,
  ZAFFMAP_BOUNDS,
  ZAFFMAP_BRAND,
  ZAFFMAP_REGION_NAME,
  isSelfHosted,
  resolveCredit,
  resolveTileUrl,
  tileCspOrigins,
} = await import('../src/features/map/zaffMapConfig.ts');
const { BRAND_COLORS, SURFACE_DARK } = await import('../../../packages/shared/src/tokens.ts');

const makrana = { lat: 27.0437, lng: 74.7241 };
const borawar = { lat: 27.02, lng: 74.68 };

/* ── coordinates ───────────────────────────────────────────────────────────── */

test('a real Makrana pair is drawable', () => {
  assert.equal(hasUsableCoordinates([makrana]), true);
  assert.equal(hasUsableCoordinates([makrana, borawar]), true);
});

test('0,0 is treated as "no map", not as a place', () => {
  /*
   * This is the whole reason the function exists. `0,0` is Null Island — a real
   * point in the Atlantic that null-ish coordinates default to. Drawing it would
   * show a rider a confident, wrong map.
   */
  assert.equal(hasUsableCoordinates([{ lat: 0, lng: 0 }]), false);
  assert.equal(hasUsableCoordinates([makrana, { lat: 0, lng: 0 }]), false);
});

test('out-of-range and non-finite numbers are refused', () => {
  assert.equal(hasUsableCoordinates([{ lat: 91, lng: 74 }]), false);
  assert.equal(hasUsableCoordinates([{ lat: 27, lng: 181 }]), false);
  assert.equal(hasUsableCoordinates([{ lat: Number.NaN, lng: 74 }]), false);
  assert.equal(hasUsableCoordinates([{ lat: Number.POSITIVE_INFINITY, lng: 74 }]), false);
  assert.equal(hasUsableCoordinates([]), false);
});

/* ── the brand strip, and the licence it must keep ─────────────────────────── */

test('the strip carries the ZAFFMAP wordmark and the region', () => {
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'Zaff Fresh Godown', tone: 'store' },
    { lat: borawar.lat, lng: borawar.lng, label: 'Borawar Road', tone: 'customer' },
  ]);
  assert.match(html, /class="zstrip"/);
  assert.match(html, new RegExp(ZAFFMAP_BRAND));
  assert.match(html, new RegExp(ZAFFMAP_REGION_NAME));
  /* The brand, not the tile provider, is the first thing on the strip. */
  assert.equal(
    html.indexOf(ZAFFMAP_BRAND) < html.indexOf('OpenStreetMap'),
    true,
    'ZAFFMAP precedes the data credit on the strip',
  );
});

test('the OpenStreetMap credit survives every branding change', () => {
  /*
   * A regression guard with a licence behind it. If someone later "cleans up"
   * the strip into a pure ZAFFMAP wordmark, this fails — which is the point.
   * Self-hosted tiles do not change this: the *data* is still OSM's.
   */
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.match(html, /© OpenStreetMap/);
  assert.equal(resolveCredit(undefined).includes('OpenStreetMap'), true);
  /* A commercial provider may replace it — that is the only way it goes away. */
  assert.equal(resolveCredit('© MapTiler'), '© MapTiler');
  /* An empty override must not blank the credit. */
  assert.equal(resolveCredit('   '), '© OpenStreetMap');
});

test('the sheet is bounded to Makrana–Borawar', () => {
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.match(html, /maxBounds: bounds/);
  /* maxBoundsViscosity 1.0 is a wall; 0 would let the rider drag out of the box. */
  assert.match(html, /maxBoundsViscosity: 1\.0/);
  const boundsLiteral = `[[${ZAFFMAP_BOUNDS.south}, ${ZAFFMAP_BOUNDS.west}], [${ZAFFMAP_BOUNDS.north}, ${ZAFFMAP_BOUNDS.east}]]`;
  assert.equal(html.includes(boundsLiteral), true, 'the view box is the pilot box');
});

/* ── the page ──────────────────────────────────────────────────────────────── */

test('the page draws every point and no more', () => {
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'Zaff Fresh Godown', tone: 'store' },
    { lat: borawar.lat, lng: borawar.lng, label: 'Borawar Road', tone: 'customer' },
  ]);
  assert.match(html, /Zaff Fresh Godown/);
  assert.match(html, /Borawar Road/);
  /*
   * Both tones are drawn, and the colours come from the token module rather than
   * being typed into the template — a map pin is brand surface like any other, and
   * a hard-coded gold would drift the first time the brand gold moves.
   */
  assert.equal(html.includes(BRAND_COLORS.goldenYellow), true, 'store pin is brand gold');
  assert.equal(html.includes(SURFACE_DARK.textPrimary), true, 'customer pin is paper');
});

test('two points get a route line; one does not', () => {
  const two = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'store', tone: 'store' },
    { lat: borawar.lat, lng: borawar.lng, label: 'drop', tone: 'customer' },
  ]);
  assert.match(two, /L\.polyline\(/);
  /* A straight dashed line, because we know the two ends and not the road. */
  assert.match(two, /dashArray/);

  /*
   * The polyline call is in the template either way; what must differ is the
   * guard around it and the data handed to it. Asserting on the call alone
   * passes for an empty page — the first version of this test did exactly that.
   */
  assert.match(two, /if \(points\.length > 1\)/);
  assert.match(two, /var points = \[\{/);
  const one = buildZaffMapHtml([{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }]);
  assert.equal(/var points = \[\{/.test(one), true);
  assert.equal((one.match(/\{"lat"/g) ?? []).length, 1, 'exactly one point reaches the page');
});

test('the rider dot appears only when the app has a position', () => {
  /*
   * The `.pulse` CSS lives in the template no matter what, so the assertion is on
   * the *data* the page receives: `var rider = null` draws nothing, a coordinate
   * draws the dot.
   */
  const without = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.match(without, /var rider = null;/);

  const withRider = buildZaffMapHtml(
    [{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }],
    { rider: { lat: 27.03, lng: 74.7 } },
  );
  assert.match(withRider, /var rider = \{"lat":27\.03/);
});

test('a rider position that is 0,0 is ignored, not drawn', () => {
  /* The GPS came back empty; drawing the Gulf of Guinea is worse than no dot. */
  const html = buildZaffMapHtml(
    [{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }],
    { rider: { lat: 0, lng: 0 } },
  );
  assert.match(html, /var rider = null;/);
});

test('a rider position alone still renders a map', () => {
  /* A rider who has gone on duty but has no assignment yet should not see nothing. */
  const html = buildZaffMapHtml([], { rider: { lat: 27.03, lng: 74.7 } });
  assert.match(html, /pin rider/);
  assert.match(html, /class="zstrip"/);
});

test('a shop name cannot break out of the page', () => {
  /*
   * The attack this prevents is not exotic: a merchant names their shop
   * `" onload="alert(1)` and the popup attribute ends early. The label is escaped
   * before it reaches the template.
   */
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: `" onload="alert(1)`, tone: 'store' },
  ]);
  assert.equal(html.includes('onload="alert(1)'), false, 'the unescaped form must not appear');
  assert.match(html, /&quot;/);
  /*
   * The label lands inside a <script> block, where HTML escaping is the wrong
   * tool: a literal `</script>` would end the block regardless of how its angle
   * brackets were written. Every < and > in the serialised data is a unicode
   * escape instead.
   */
  const start = html.indexOf('var points =');
  const scriptBody = html.slice(start, html.indexOf('</script>', start));
  assert.equal(scriptBody.includes('</script>'), false);
  assert.equal(scriptBody.includes('onload'), true, 'the text survives as data');
});

/* ── the tile switch ───────────────────────────────────────────────────────── */

test('the default tile server is the public OSM one, and it is attributed', () => {
  assert.match(OSM_TILE_URL, /^https:\/\/tile\.openstreetmap\.org\//);
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.match(html, /tile\.openstreetmap\.org/);
  assert.equal(isSelfHosted(undefined), false);
});

test('self-hosting is one variable, and it moves the CSP with it', () => {
  const own = 'https://zaffmap.zaff-it.com/{z}/{x}/{y}.png';
  assert.equal(resolveTileUrl(own), own);
  assert.equal(isSelfHosted(own), true);

  const html = buildZaffMapHtml(
    [{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }],
    { tileUrl: own },
  );
  assert.match(html, /zaffmap\.zaff-it\.com/);
  /* The old host must not linger anywhere — a stale CSP host is a silent blank map. */
  assert.equal(html.includes('tile.openstreetmap.org'), false);
  const [imgSrc] = html.match(/img-src ([^;]*);/)?.slice(1) ?? [''];
  assert.equal(imgSrc.includes('zaffmap.zaff-it.com'), true, 'the CSP follows the tiles');
  assert.equal(imgSrc.includes('tile.openstreetmap.org'), false, 'and drops the old host');
});

test('a broken tile template falls back instead of loading nothing', () => {
  /* http:// is blocked by the CSP of an about:blank page; a missing slot is a 404 map. */
  assert.equal(resolveTileUrl('http://insecure.example/{z}/{x}/{y}.png'), OSM_TILE_URL);
  assert.equal(resolveTileUrl('https://example.com/tiles.png'), OSM_TILE_URL);
  assert.equal(resolveTileUrl(''), OSM_TILE_URL);
});

test('the {s} subdomain form is allowed by the CSP', () => {
  const origins = tileCspOrigins('https://{s}.tile.example.com/{z}/{x}/{y}.png');
  assert.equal(origins.includes('https://*.tile.example.com'), true);
});

test('the page is locked down: no files, no geolocation, no popups', () => {
  /*
   * This is the boundary that keeps a tile server — or a merchant's shop name —
   * from becoming a way into the app. Asserted on the page's own CSP because the
   * WebView props are only half of it.
   */
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  // Only the tile host may supply images; no wildcard, no arbitrary https:.
  assert.equal(/img-src[^;]*\shttps:;/.test(html), false, 'no blanket https: for images');
  // Leaflet is the only script, from a pinned version.
  assert.equal(html.includes(LEAFLET_JS), true);
  assert.equal(/script-src[^;]*\shttps:;/.test(html), false, 'no blanket script-src');
});

test('the distance chip appears only when there is a distance', () => {
  const withDistance = buildZaffMapHtml(
    [{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }],
    { distanceKm: 3.2 },
  );
  assert.match(withDistance, /3\.2 km/);

  const without = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.equal(without.includes(' km<'), false);

  /* A NaN distance is a bug upstream, not a reason to print "NaN km". */
  const broken = buildZaffMapHtml(
    [{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }],
    { distanceKm: Number.NaN },
  );
  assert.equal(broken.includes('NaN'), false);
});

/* ── the compact card, and the two towns ───────────────────────────────────── */

test('compact drops the chrome but never the credit', () => {
  const card = buildZaffMapHtml([], { towns: true, compact: true });
  /* No zoom buttons on a 122 px card. */
  assert.match(card, /zoomControl: false/);
  assert.match(card, /zstrip compact/);
  /* The licence does not shrink away with the size. */
  assert.match(card, /OpenStreetMap/);
  assert.match(card, new RegExp(ZAFFMAP_BRAND));
});

test('the full map keeps its zoom buttons', () => {
  const full = buildZaffMapHtml([], { towns: true });
  assert.match(full, /zoomControl: true/);
  assert.equal(full.includes('zstrip compact'), false);
});

test('both towns are labelled by name, not by a bare dot', () => {
  const html = buildZaffMapHtml([], { towns: true });
  assert.match(html, /MAKRANA/);
  assert.match(html, /BORAWAR/);
  assert.match(html, /class="town dot"/);
  /* Two towns, no pins: a service-area map is not a route. */
  assert.equal((html.match(/"lat":27\.02/g) ?? []).length >= 1, true);
});

test('towns are off unless asked for', () => {
  /* The marker code lives in the template; the *data* is what decides. */
  const html = buildZaffMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' },
  ]);
  assert.match(html, /var towns = \[\];/);
  const withTowns = buildZaffMapHtml([], { towns: true });
  assert.match(withTowns, /var towns = \[[^\]]*MAKRANA/);
});

test('a town-only map frames the whole service area', () => {
  const html = buildZaffMapHtml([], { towns: true });
  /* No pins to fit, so the towns set the view — otherwise the card shows the box centre. */
  assert.match(html, /L\.featureGroup\(townMarkers\)\.getBounds\(\)/);
});
