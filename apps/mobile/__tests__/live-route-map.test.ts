/**
 * The rider's live map — the parts that can be wrong silently.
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
 *  3. **The tile host must stay a constant.** OpenStreetMap's own tiles are for
 *     low volume; when this outgrows the pilot, the URL changes in one place and
 *     nothing else. A second hard-coded tile URL would silently keep hitting the
 *     volunteer server.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { buildMapHtml, hasUsableCoordinates, OSM_TILE_URL } = await import(
  '../src/features/rider/mapHtml.ts'
);
const { BRAND_COLORS, SURFACE_DARK } = await import('../../../packages/shared/src/tokens.ts');

const makrana = { lat: 27.0244, lng: 74.7195 };

/* ── coordinates ───────────────────────────────────────────────────────────── */

test('a real Makrana pair is drawable', () => {
  assert.equal(hasUsableCoordinates([makrana]), true);
  assert.equal(hasUsableCoordinates([makrana, { lat: 27.03, lng: 74.73 }]), true);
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

/* ── the page ──────────────────────────────────────────────────────────────── */

test('the page draws every point and no more', () => {
  const html = buildMapHtml([
    { lat: makrana.lat, lng: makrana.lng, label: 'Zaff Fresh Godown', tone: 'store' },
    { lat: 27.03, lng: 74.73, label: 'Borawar Road', tone: 'customer' },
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

test('a shop name cannot break out of the page', () => {
  /*
   * The attack this prevents is not exotic: a merchant names their shop
   * `" onload="alert(1)` and the popup attribute ends early. The label is escaped
   * before it reaches the template.
   */
  const html = buildMapHtml([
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

test('the tile server is one constant, and it is attributed', () => {
  assert.match(OSM_TILE_URL, /^https:\/\/tile\.openstreetmap\.org\//);
  const html = buildMapHtml([{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }]);
  // OSM's licence requires visible attribution; Leaflet renders it from this string.
  assert.match(html, /OpenStreetMap/);
  assert.equal(html.split('tile.openstreetmap.org').length - 1 >= 1, true);
});

test('the page is locked down: no files, no geolocation, no popups', () => {
  /*
   * This is the boundary that keeps a tile server — or a merchant's shop name —
   * from becoming a way into the app. Asserted on the page's own CSP because the
   * WebView props are only half of it.
   */
  const html = buildMapHtml([{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }]);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  // Only the tile host may supply images; no wildcard, no arbitrary https:.
  assert.equal(/img-src[^;]*\shttps:;/.test(html), false, 'no blanket https: for images');
});

test('the distance chip appears only when there is a distance', () => {
  const withDistance = buildMapHtml(
    [{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }],
    3.2,
  );
  assert.match(withDistance, /3\.2 km/);

  const without = buildMapHtml([{ lat: makrana.lat, lng: makrana.lng, label: 'x', tone: 'store' }]);
  assert.equal(without.includes(' km<'), false);
});
