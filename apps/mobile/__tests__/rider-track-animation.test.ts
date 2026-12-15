/**
 * The dot actually glides — proved by running the page's own script.
 *
 * The map page is a string, so the usual temptation is to assert on the string
 * ("does it contain `requestAnimationFrame`?"). That passes for code that never
 * animates. This file takes the inline script **out of the built page**, runs it
 * against a fake Leaflet, and drives `requestAnimationFrame` by hand, so what is
 * asserted is the arithmetic a customer would see:
 *
 *   - a move is interpolated over the requested window, one frame at a time;
 *   - an update that lands *during* an animation continues from where the dot was
 *     drawn, instead of snapping back to the previous target;
 *   - the coordinates the pins refuse (`0,0`, `NaN`, out of range) do not move it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

const { buildZaffMapHtml } = await import('../src/features/map/zaffMapHtml.ts');

const POINTS = [
  { lat: 27.0437, lng: 74.7241, label: 'Store', tone: 'store' },
  { lat: 27.02433, lng: 74.67811, label: 'Drop', tone: 'customer' },
];

interface Marker {
  icon: { html: string };
  positions: { lat: number; lng: number }[];
  setLatLng: (latlng: [number, number]) => void;
}

/**
 * A page run: the built HTML's own script, a fake `L`, and a hand-cranked `rAF`.
 */
function runPage({ rider = null }: { rider?: { lat: number; lng: number } | null } = {}) {
  const html = buildZaffMapHtml(POINTS, { rider });
  /* The page has one external script tag (Leaflet) and one inline block. */
  const inline = html.split('<script>')[1]?.split('</script>')[0] ?? '';
  assert.ok(inline.length > 0, 'the page has an inline script');

  const markers: Marker[] = [];
  const chain = (extra: Record<string, unknown> = {}) => {
    const node: Record<string, unknown> = { addTo: () => node, ...extra };
    return node;
  };

  /* `L.map(...).setView(...)` is assigned to `map`, so setView must return it. */
  const mapObject: Record<string, unknown> = {
    setView: () => mapObject,
    fitBounds: () => undefined,
    addTo: () => mapObject,
  };

  const L = {
    map: () => mapObject,
    tileLayer: () => chain(),
    polyline: () => chain(),
    featureGroup: () => ({ getBounds: () => ({}) }),
    latLngBounds: () => ({}),
    divIcon: (opts: { html: string }) => ({ html: opts.html }),
    marker: (_latlng: [number, number], opts: { icon: { html: string } }) => {
      const marker: Marker = {
        icon: opts.icon,
        positions: [],
        setLatLng([lat, lng]: [number, number]) {
          marker.positions.push({ lat, lng });
        },
      };
      /* The initial placement is recorded too, so "created at" is observable. */
      marker.positions.push({ lat: _latlng[0], lng: _latlng[1] });
      markers.push(marker);
      const node = chain({ setLatLng: marker.setLatLng, bindPopup: () => node });
      return node;
    },
  };

  /* The distance chip lives in the DOM; only `__zaffSetDistance` touches it. */
  const chips = new Map<string, { id: string; className: string; textContent: string }>();
  const document = {
    getElementById: (id: string) => chips.get(id) ?? null,
    createElement: () => ({ id: '', className: '', textContent: '' }) as never,
    body: {
      appendChild: (el: { id: string; className: string; textContent: string }) => {
        chips.set(el.id, el);
      },
    },
  };

  const frames: ((t: number) => void)[] = [];
  const window: Record<string, unknown> = {};
  const sandbox = {
    window,
    document,
    L,
    Math,
    isFinite,
    requestAnimationFrame: (cb: (t: number) => void) => {
      frames.push(cb);
      return frames.length;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(inline, sandbox);

  const setRider = window.__zaffSetRider as (lat: number, lng: number, ms: number) => void;
  const riderAt = window.__zaffRiderAt as () => [number, number] | null;
  assert.equal(typeof setRider, 'function', 'the page exposes a mover');

  const riderPin = () => markers.find((m) => m.icon.html.includes('pin rider'));
  const riderPulse = () => markers.find((m) => m.icon.html.includes('pulse'));

  /** Runs one frame at time `t`, then a frame at every `step` ms until quiet. */
  const advance = (fromMs: number, toMs: number, stepMs: number) => {
    const seen: { lat: number; lng: number }[] = [];
    for (let t = fromMs; t <= toMs; t += stepMs) {
      const batch = frames.splice(0, frames.length);
      if (batch.length === 0) break;
      for (const cb of batch) cb(t);
      const pin = riderPin();
      if (pin) seen.push(pin.positions[pin.positions.length - 1]);
    }
    return seen;
  };

  const setDistance = window.__zaffSetDistance as (km: number) => void;
  return {
    setRider,
    riderAt,
    setDistance,
    advance,
    frames,
    markers,
    riderPin,
    riderPulse,
    window,
    chips,
  };
}

const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) <= tolerance;

test('nothing is drawn until the first ping arrives', () => {
  const page = runPage();
  assert.equal(page.riderPin(), undefined, 'no rider marker before a position');
  page.setRider(27.03, 74.71, 1000);
  const pin = page.riderPin();
  assert.ok(pin, 'the first ping creates the dot');
  assert.equal(pin.positions[0].lat, 27.03);
});

test('a move is interpolated frame by frame, and lands exactly on the target', () => {
  const page = runPage();
  page.setRider(27.02, 74.72, 0);
  page.setRider(27.03, 74.72, 1000);

  const seen = page.advance(0, 1000, 250);
  /* ~4 frames: 0, 250, 500, 750, 1000. */
  assert.ok(seen.length >= 4, `expected several frames, got ${seen.length}`);
  const lats = seen.map((p) => p.lat);
  for (let i = 1; i < lats.length; i += 1) {
    assert.ok(lats[i] >= lats[i - 1], `the dot must not move backwards: ${lats.join(',')}`);
  }
  const last = seen[seen.length - 1];
  assert.ok(near(last.lat, 27.03, 1e-9), `final frame lands on the target, got ${last.lat}`);
  /* The pulse rides with the pin. */
  const pulse = page.riderPulse();
  assert.ok(pulse);
  assert.ok(near(pulse.positions[pulse.positions.length - 1].lat, 27.03, 1e-9));
});

test('an update during an animation continues from the drawn position', () => {
  const page = runPage();
  page.setRider(27.0, 74.72, 0);
  /* Head for 27.04 over 4 s, then change destination halfway. */
  page.setRider(27.04, 74.72, 4000);
  page.advance(0, 2000, 1000);
  const midway = page.riderPin()!.positions.at(-1)!.lat;
  assert.ok(midway > 27.005 && midway < 27.035, `halfway should be between: ${midway}`);

  page.setRider(27.02, 74.72, 2000);
  const firstAfterRetarget = page.advance(2100, 2100, 1000)[0];
  /*
   * The new animation must start where the dot *was*, not where the old target
   * was (27.04) — a snap there is the visible "teleport" this fix removes.
   */
  assert.ok(
    Math.abs(firstAfterRetarget.lat - midway) < 0.004,
    `retarget snapped from ${midway} to ${firstAfterRetarget.lat}`,
  );
});

test('the mover refuses what the pins refuse', () => {
  const page = runPage();
  page.setRider(27.02, 74.72, 0);
  const before = page.riderPin()!.positions.length;
  page.setRider(0, 0, 0);
  page.setRider(Number.NaN, 74.72, 0);
  page.setRider(91, 74.72, 0);
  assert.equal(page.riderPin()!.positions.length, before, 'no marker moved for a bad fix');
  const at = page.riderAt()!;
  assert.ok(near(at[0], 27.02) && near(at[1], 74.72), `dot stayed at ${at.join(',')}`);
});

test('the distance chip is created and kept live without a reload', () => {
  const page = runPage();
  assert.equal(typeof page.setDistance, 'function', 'the page exposes a distance setter');
  page.setDistance(6.8);
  assert.equal(page.chips.get('zaff-dist')?.textContent, '6.8 km');
  page.setDistance(6.24);
  /* One decimal: the chip is a glance, not a measurement. */
  assert.equal(page.chips.get('zaff-dist')?.textContent, '6.2 km');
});

test('the distance setter refuses nonsense', () => {
  const page = runPage();
  page.setDistance(3);
  page.setDistance(Number.NaN);
  page.setDistance(-1);
  assert.equal(page.chips.get('zaff-dist')?.textContent, '3 km');
});

test('a static rider in the HTML is placed before any injection', () => {
  const page = runPage({ rider: { lat: 27.01, lng: 74.7 } });
  assert.ok(page.riderPin(), 'a static rider draws immediately');
  assert.ok(near(page.riderAt()![0], 27.01));
});
