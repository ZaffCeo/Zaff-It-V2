#!/usr/bin/env node
/**
 * Generates `docs/zaffmap-preview.html` from the **real** page builder.
 *
 * Why a generator rather than a hand-written preview: a preview that is copied by
 * hand is a preview that shows the map as it was on the day someone typed it. This
 * runs `buildZaffMapHtml` itself, so the file in `docs/` is the component's own
 * output — branding, bounds, tile host and all.
 *
 * ```
 * node scripts/gen-zaffmap-preview.mjs        # write docs/zaffmap-preview.html
 * ```
 *
 * The gallery answers the founder's question in one screen: the full rider map,
 * the compact service-area card, and the card *beside* text the way it appears on
 * a phone. Makrana and Borawar are labelled in all three.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { buildZaffMapHtml } = await import(
  join(ROOT, 'apps/mobile/src/features/map/zaffMapHtml.ts')
);
const { MAKRANA, BORAWAR } = await import(
  join(ROOT, 'apps/mobile/src/features/map/zaffMapConfig.ts')
);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );

/** A built map page, escaped for a `srcdoc` iframe. */
const frame = (html, title, height) =>
  `<iframe title="${esc(title)}" height="${height}" srcdoc="${esc(html)}"></iframe>`;

/* 1. The rider's task map: store → drop, with the rider's own dot. */
const route = buildZaffMapHtml(
  [
    { lat: 27.0437, lng: 74.7241, label: 'Zaff Fresh · Station Road, Makrana', tone: 'store' },
    { lat: 27.02, lng: 74.68, label: 'Drop · Borawar bus stand', tone: 'customer' },
  ],
  { distanceKm: 4.6, rider: { lat: 27.031, lng: 74.702 }, towns: true },
);

/* 2. The service-area card: both towns, nothing else. */
const area = buildZaffMapHtml([], { towns: true });

/* 3. The same card, compact — the one that sits beside text. */
const areaCompact = buildZaffMapHtml([], { towns: true, compact: true });

/* 4. A drop-only map, compact, with the rider dot — the "next 200 m" card. */
const nearDrop = buildZaffMapHtml(
  [{ lat: 27.02, lng: 74.68, label: 'Drop · Borawar bus stand', tone: 'customer' }],
  { rider: { lat: 27.026, lng: 74.693 }, compact: true, distanceKm: 1.2, towns: true },
);

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ZAFFMAP — Makrana · Borawar</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0d0f; color: #e9edf1;
         font: 14px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1080px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 22px; letter-spacing: -0.3px; margin: 0 0 4px; }
  h1 span { color: #f4c453; letter-spacing: .18em; }
  p.lede { color: #9aa4af; margin: 0 0 28px; max-width: 70ch; }
  h2 { font-size: 13px; letter-spacing: .14em; color: #9aa4af; text-transform: uppercase;
       margin: 36px 0 10px; font-weight: 700; }
  .note { color: #7f8993; font-size: 12.5px; margin: 8px 0 0; max-width: 78ch; }
  iframe { border: 0; width: 100%; border-radius: 16px; background: #121416; display: block; }
  .pair { display: flex; gap: 16px; align-items: stretch; flex-wrap: wrap; }
  .card { flex: 1 1 240px; background: #14171a; border: 1px solid #23282d; border-radius: 18px;
          padding: 16px; display: flex; gap: 14px; align-items: flex-start; }
  .card .txt { flex: 1 1 auto; min-width: 0; }
  .card .txt strong { display: block; font-size: 14px; margin-bottom: 4px; }
  .card .txt p { margin: 0; color: #9aa4af; font-size: 12.5px; }
  .thumb { flex: 0 0 150px; }
  .thumb iframe { height: 122px; border-radius: 12px; }
  .pill { display: inline-block; margin-top: 8px; font-size: 10.5px; letter-spacing: .12em;
          color: #f4c453; border: 1px solid #3a3324; background: #1b1810; border-radius: 999px;
          padding: 3px 9px; }
  code { background: #14171a; border: 1px solid #23282d; border-radius: 6px; padding: 1px 5px;
         font-size: 12px; }
</style>
</head>
<body>
<main>
  <h1><span>◈ ZAFFMAP</span> — Makrana · Borawar</h1>
  <p class="lede">
    Ye file component ke apne <code>buildZaffMapHtml</code> se generate hoti hai —
    <code>node scripts/gen-zaffmap-preview.mjs</code>. Neeche wahi map hai jo rider app
    chalata hai, phir wahi map chhota karke, side me.
  </p>

  <h2>1 · Rider ka task map (bada)</h2>
  ${frame(route, 'Rider task map', 340)}
  <p class="note">
    Store (gold) → drop (white), dashed line, rider ka apna dot. Strip: brand,
    credit, region. Zoom buttons unreduced.
  </p>

  <h2>2 · Service-area card (chhota, side me)</h2>
  <div class="pair">
    <div class="card">
      <div class="txt">
        <strong>Hum yahan deliver karte hain</strong>
        <p>Makrana · Borawar. Subah 7 se raat 11. 25–30 minute average.</p>
        <span class="pill">SERVICE AREA</span>
      </div>
      <div class="thumb">${frame(areaCompact, 'Service area compact', 122)}</div>
    </div>
    <div class="card">
      <div class="txt">
        <strong>Drop 1.2 km door</strong>
        <p>Borawar bus stand. Rider dot se drop tak seedhi doori.</p>
        <span class="pill">COMPACT + RIDER</span>
      </div>
      <div class="thumb">${frame(nearDrop, 'Compact with rider dot', 122)}</div>
    </div>
  </div>
  <p class="note">
    Compact me: zoom buttons band, strip 18 px, type chhota, par <b>credit aur brand
    dono rehte hain</b> — 150 px par bhi licence poori.
  </p>

  <h2>3 · Bada service-area map (dono sheher)</h2>
  ${frame(area, 'Service area', 300)}
  <p class="note">Town labels pins nahi, naam hain — "kahan" ka jawab naam deta hai, dot nahi.</p>
</main>
</body>
</html>`;

const out = join(ROOT, 'docs/zaffmap-preview.html');
writeFileSync(out, page);
console.log(`zaffmap-preview.html: ${page.length} bytes (${(page.length / 1024).toFixed(1)} KB)`);
