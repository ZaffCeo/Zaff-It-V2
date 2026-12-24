#!/usr/bin/env node
/**
 * Generates `docs/rider-track-preview.html` — a rider dot you can watch move.
 *
 * The tracking card in the app is cheap because the map page is built once and
 * the dot is *moved* into it (`__zaffSetRider`), interpolated with `rAF` between
 * polls. That is exactly the part a reviewer cannot see from a diff, so this
 * page runs the **real** page builder and drives it the way the app does:
 *
 *   - waypoints are sampled along the Makrana → Borawar drop at ~40 m;
 *   - every tick the dot is sent the next one with `animateMs = tick`, so the
 *     motion between ticks is the same interpolated glide the app shows;
 *   - the ETA chip is computed with the app's own `ROUTE_ROAD_FACTOR` and
 *     `TOWN_SPEED_KMH`, so the number on screen is the number a customer sees.
 *
 * ```text
 * node scripts/gen-rider-track-preview.mjs      # write docs/rider-track-preview.html
 * ```
 *
 * The demo ticks faster than the app (5 s instead of 15 s) so a full delivery
 * fits in a coffee break; the page says so, because a demo that hides its speed
 * is a demo that lies.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { buildZaffMapHtml } = await import(
  join(ROOT, 'apps/mobile/src/features/map/zaffMapHtml.ts')
);
const { ROUTE_ROAD_FACTOR, TOWN_SPEED_KMH, PICKUP_ALLOWANCE_MIN } = await import(
  join(ROOT, 'apps/mobile/src/features/tracking/riderTrack.ts')
);

/** Same numbers the app's tracking card uses. */
const STORE = { lat: 27.0437, lng: 74.7241 };
const DROP = { lat: 27.02433, lng: 74.67811 };
const TICK_MS = 5000;
const STEPS = 140;

const route = Array.from({ length: STEPS + 1 }, (_, i) => {
  const t = i / STEPS;
  return {
    lat: STORE.lat + (DROP.lat - STORE.lat) * t,
    lng: STORE.lng + (DROP.lng - STORE.lng) * t,
  };
});

const map = buildZaffMapHtml(
  [
    { lat: STORE.lat, lng: STORE.lng, label: 'Zaff Fresh · Station Road, Makrana', tone: 'store' },
    { lat: DROP.lat, lng: DROP.lng, label: 'Drop · Borawar bus stand', tone: 'customer' },
  ],
  { towns: true },
);

/*
 * The driver runs *inside* the map page and reports to the parent by
 * `postMessage`. Two reasons it is not driven from outside the iframe:
 *
 *   - same-origin access to a `srcdoc` frame is not guaranteed under every
 *     scheme this file may be opened from (`file:` especially), and a demo that
 *     silently stops moving is worse than no demo;
 *   - `postMessage` is the same one-way shape the app uses (`injectJavaScript`
 *     into the page), so the demo drives the page the way the phone does.
 */
const driver = `
<script>
  (function () {
    var ROUTE = ${JSON.stringify(route)};
    var DROP = ${JSON.stringify(DROP)};
    var TICK_MS = ${TICK_MS};
    var ROAD_FACTOR = ${ROUTE_ROAD_FACTOR};
    var SPEED_KMH = ${TOWN_SPEED_KMH};
    var PICKUP_ALLOWANCE_MIN = ${PICKUP_ALLOWANCE_MIN};
    var STALE_AFTER_MS = 90000;

    var index = 0, playing = true, polls = 0, travelledM = 0, lastPingAt = Date.now(), last = null;

    function metres(a, b) {
      var R = 6371000, rad = Math.PI / 180;
      var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
      var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
      return R * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
    }

    /* "/" = same-origin only. This page and its srcdoc frame share one origin
       (http(s) or file:), so no other window can receive these pings. */
    function report() {
      var point = ROUTE[index];
      var km = (metres(point, DROP) / 1000) * ROAD_FACTOR;
      var minutes = Math.max(1, Math.ceil((km / SPEED_KMH) * 60));
      var ageMs = Date.now() - lastPingAt;
      var stale = ageMs > STALE_AFTER_MS;
      var eta = km < 0.05 ? 'at the door' : '~' + minutes + ' min';
      if (stale && km >= 0.05) eta = '~' + minutes + ' min';
      parent.postMessage({
        type: 'zaff-track',
        polls: polls,
        km: km,
        minutes: minutes,
        eta: eta,
        stale: stale,
        ageSeconds: Math.round(ageMs / 1000),
        travelledM: travelledM,
        done: index >= ROUTE.length - 1
      }, '/');
    }

    function push(animateMs) {
      var point = ROUTE[index];
      if (last) travelledM += metres(last, point);
      last = point;
      if (typeof window.__zaffSetRider === 'function') {
        window.__zaffSetRider(point.lat, point.lng, animateMs);
        polls += 1;
        lastPingAt = Date.now();
      }
      /* The map's own chip, updated the same way the app does it: injection,
       * not a rebuild — so the tiles are never refetched. */
      if (typeof window.__zaffSetDistance === 'function') {
        window.__zaffSetDistance((metres(point, DROP) / 1000) * ROAD_FACTOR);
      }
      report();
    }

    setInterval(function () {
      if (!playing) { report(); return; }
      if (index >= ROUTE.length - 1) { playing = false; report(); return; }
      index += 1;
      push(TICK_MS);
    }, TICK_MS);
    setInterval(report, 1000);

    window.addEventListener('message', function (event) {
      var cmd = event && event.data && event.data.cmd;
      if (cmd === 'pause') { playing = false; report(); }
      if (cmd === 'resume') { playing = true; report(); }
      if (cmd === 'restart') {
        index = 0; playing = true; polls = 0; travelledM = 0; last = null;
        lastPingAt = Date.now(); push(0);
      }
      if (cmd === 'jump') {
        index = Math.max(0, ROUTE.length - 13); playing = true; push(TICK_MS);
      }
    });

    /* The first ping: the dot is created by the page, not by a rebuild. */
    setTimeout(function () { push(0); }, 250);
  })();
</script>
`;

const mapWithDriver = map.replace('</body>', `${driver}</body>`);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ZAFF-IT — live rider tracking (demo)</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0d0f; color: #e9edf1;
         font: 14px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 520px; margin: 0 auto; padding: 28px 18px 56px; }
  h1 { font-size: 18px; margin: 0 0 4px; letter-spacing: -0.2px; }
  h1 b { color: #f4c453; letter-spacing: .16em; font-size: 12px; display: block; margin-bottom: 6px; }
  .lede { color: #8f99a4; font-size: 12.5px; margin: 0 0 18px; }
  .card { background: #14171a; border: 1px solid #23282d; border-radius: 18px; padding: 12px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
  .who { display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: 13.5px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #3ddc97; }
  .dot.paused { background: #8f99a4; }
  .sub { color: #8f99a4; font-size: 11.5px; margin-top: 2px; }
  .eta { font-weight: 800; font-size: 15px; padding: 6px 12px; border-radius: 999px;
         border: 1px solid #2f363c; background: #1a1e22; white-space: nowrap; }
  iframe { width: 100%; height: 300px; border: 0; border-radius: 14px; display: block; }
  .controls { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
  button { font: inherit; font-size: 12.5px; font-weight: 600; padding: 8px 14px; border-radius: 10px;
           border: 1px solid #2f363c; background: #1a1e22; color: #e9edf1; cursor: pointer; }
  button:hover { border-color: #4a545d; }
  button.primary { background: #f4c453; border-color: #f4c453; color: #12140f; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
  .stat { background: #101315; border: 1px solid #23282d; border-radius: 12px; padding: 8px 10px; }
  .stat b { display: block; font-size: 15px; }
  .stat span { color: #8f99a4; font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; }
  .note { margin-top: 18px; color: #8f99a4; font-size: 12px; }
  .note code { background: #101315; border: 1px solid #23282d; border-radius: 5px; padding: 1px 5px; }
</style>
</head>
<body>
<main>
  <h1><b>ZAFF-IT</b>Rider tracking — the smooth dot</h1>
  <p class="lede">
    This is the real ZAFFMAP page, built by <code>buildZaffMapHtml</code>, driven the way
    the app drives it: one poll every ${TICK_MS / 1000}s (the app uses 15s), each answer
    <em>injected</em> into the living page. No reload, no tile refetch — the dot glides.
  </p>

  <div class="card">
    <div class="head">
      <div>
        <div class="who"><span class="dot" id="dot"></span><span id="name">Salim is on the way</span></div>
        <div class="sub" id="sub">waiting for the first ping…</div>
      </div>
      <div class="eta" id="eta">—</div>
    </div>
    <iframe id="map" title="ZAFFMAP live tracking demo" srcdoc="${esc(mapWithDriver)}"></iframe>
    <div class="stats">
      <div class="stat"><b id="polls">0</b><span>polls</span></div>
      <div class="stat"><b id="km">—</b><span>road km left</span></div>
      <div class="stat"><b id="moved">0 m</b><span>drawn travel</span></div>
    </div>
    <div class="controls">
      <button class="primary" id="toggle">Pause rider</button>
      <button id="restart">Restart delivery</button>
      <button id="jump">Jump to last 500 m</button>
    </div>
  </div>

  <p class="note">
    The ETA is arithmetic on the same payload the map uses
    (${ROUTE_ROAD_FACTOR}× crow-flies ÷ ${TOWN_SPEED_KMH} km/h, plus
    ${PICKUP_ALLOWANCE_MIN} min counter allowance before pickup) — it costs
    <b>zero</b> extra requests. Pause the rider and the label goes to
    “location paused” after 90 s, exactly as the app does: a frozen dot is never
    presented as a live one.
  </p>
</main>
<script>
  var frame = document.getElementById('map');
  var etaEl = document.getElementById('eta');
  var subEl = document.getElementById('sub');
  var dotEl = document.getElementById('dot');
  var pollsEl = document.getElementById('polls');
  var kmEl = document.getElementById('km');
  var movedEl = document.getElementById('moved');
  var toggle = document.getElementById('toggle');
  var playing = true;

  /* Same-origin only: the map is a srcdoc frame, so it has this page's origin. */
  function send(cmd) {
    if (frame.contentWindow) frame.contentWindow.postMessage({ cmd: cmd }, '/');
  }

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || data.type !== 'zaff-track') return;
    etaEl.textContent = data.eta;
    kmEl.textContent = data.km.toFixed(1) + ' km';
    pollsEl.textContent = String(data.polls);
    movedEl.textContent = data.travelledM >= 1000
      ? (data.travelledM / 1000).toFixed(1) + ' km'
      : Math.round(data.travelledM) + ' m';
    dotEl.className = data.stale ? 'dot paused' : 'dot';
    subEl.textContent = data.stale
      ? 'location paused a while ago'
      : 'updated ' + data.ageSeconds + 's ago';
    if (data.done) toggle.textContent = 'Restart delivery';
  });

  toggle.addEventListener('click', function () {
    if (toggle.textContent === 'Restart delivery') { send('restart'); playing = true; toggle.textContent = 'Pause rider'; return; }
    playing = !playing;
    send(playing ? 'resume' : 'pause');
    toggle.textContent = playing ? 'Pause rider' : 'Resume rider';
  });
  document.getElementById('restart').addEventListener('click', function () {
    send('restart');
    playing = true;
    toggle.textContent = 'Pause rider';
  });
  document.getElementById('jump').addEventListener('click', function () { send('jump'); });
</script>
</body>
</html>`;

const out = join(ROOT, 'docs/rider-track-preview.html');
writeFileSync(out, page);
console.log(`wrote ${out} (${Math.round(page.length / 1024)} KB, ${route.length} waypoints)`);
