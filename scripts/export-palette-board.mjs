/**
 * The palette board: five complete themes, rendered side by side.
 *
 * The founder cannot run the app in this sandbox and I cannot screenshot it, so
 * the cheapest honest way to show a colour decision is to paint each palette's
 * *derived* tokens — not swatches, the actual page, card, chip, price ink and
 * CTA — and print the measured contrast next to each one.
 *
 *   node scripts/export-palette-board.mjs
 *   → docs/design/palette-board.html
 *
 * Every colour comes from `deriveTheme`, so the board is the app's real output.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { contrast, deltaEOk } from '../packages/shared/src/color.ts';
import { ACTIVE_PALETTE_ID, PALETTES } from '../packages/shared/src/palette.ts';
import { deriveBrand, deriveCreamSurfaces, deriveTheme } from '../packages/shared/src/theme.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'docs', 'design');
mkdirSync(OUT, { recursive: true });

/** The marks a customer sees beside ours (published colours, named by hue). */
const RIVALS = {
  'rival gold': '#F8CB46',
  'rival magenta': '#FF2D55',
  'rival orange': '#FC8019',
  'rival lime': '#A5CD39',
  'rival red': '#E23744',
};

const nearest = (brand) =>
  Object.entries(RIVALS)
    .map(([name, hex]) => ({ name, distance: deltaEOk(brand, hex) }))
    .sort((a, b) => a.distance - b.distance)[0];

/** A 200px "phone" painted from the derived tokens of one palette. */
const phone = (entry) => {
  const spec = entry.spec;
  const cream = deriveCreamSurfaces(spec);
  const brand = deriveBrand(spec);
  const dark = deriveTheme(spec).dark;
  const ink = cream.textPrimary;
  const isActive = entry.id === ACTIVE_PALETTE_ID;
  return `
    <section class="phone-wrap">
      <header>
        <h3>${entry.name}${isActive ? ' <span class="tag">active</span>' : ''}</h3>
        <p class="character">${entry.character}</p>
      </header>
      <div class="phone" style="background:${cream.background}">
        <div class="status" style="color:${cream.textMuted}">
          <span>9:41</span><span>ZAFF-IT</span>
        </div>
        <div class="search" style="background:${cream.surface1};border-color:${cream.creamBorder};color:${cream.textMuted}">
          Search atta, doodh, sabzi
        </div>
        <div class="rail">
          <div class="chip" style="background:${brand.brandSoft};color:${brand.brandInkOnSoft}">Sabzi</div>
          <div class="chip" style="background:${cream.surface2};color:${ink}">Dairy</div>
          <div class="chip" style="background:${cream.surface2};color:${ink}">Atta</div>
        </div>
        <div class="tile" style="background:${cream.surface1};border-color:${cream.creamBorder}">
          <div class="thumb" style="background:${cream.surface2}"></div>
          <div class="name" style="color:${ink}">Tata Salt 1 kg</div>
          <div class="row">
            <span class="price" style="color:${ink}">₹28</span>
            <span class="mrp" style="color:${cream.textMuted}">₹32</span>
          </div>
          <div class="cta" style="background:${spec.brand};color:${brand.onBrand}">Add</div>
        </div>
        <div class="bar" style="background:${dark.surface1};color:${dark.textPrimary}">
          <span style="color:${brand.brandOnDark}">Zaff Coins</span>
          <span style="color:${dark.textMuted}">checkout</span>
        </div>
      </div>
      <dl class="metrics">
        <div><dt>white on brand</dt><dd>${contrast(brand.onBrand, spec.brand).toFixed(2)}:1</dd></div>
        <div><dt>brand as text</dt><dd>${contrast(brand.brandText, cream.background).toFixed(2)}:1</dd></div>
        <div><dt>body ink</dt><dd>${contrast(cream.textPrimary, cream.background).toFixed(2)}:1</dd></div>
        <div><dt>nearest rival</dt><dd>${nearest(spec.brand).name} · ΔE ${nearest(spec.brand).distance.toFixed(1)}</dd></div>
      </dl>
      <p class="why">${entry.why}</p>
    </section>`;
};

const rivalTable = Object.entries(RIVALS)
  .map(([name, hex]) => {
    const cells = Object.values(PALETTES)
      .map((entry) => {
        const d = deltaEOk(entry.spec.brand, hex);
        const cls = d < 6 ? 'bad' : d < 15 ? 'warn' : 'good';
        return `<td class="${cls}">${d.toFixed(1)}</td>`;
      })
      .join('');
    return `<tr><th>${name} <code>${hex}</code></th>${cells}</tr>`;
  })
  .join('');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Zaff-It — palette board</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 36px clamp(16px, 4vw, 56px) 72px; background: #121416; color: #F4F2EE;
         font: 15px/1.5 -apple-system, "Segoe UI", Roboto, system-ui, sans-serif; font-variant-numeric: tabular-nums; }
  h1 { font-size: clamp(24px, 3.4vw, 34px); margin: 0 0 6px; letter-spacing: -0.02em; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.16em; color: #B45309; margin: 46px 0 16px; }
  p.lede { color: #B9B5AD; max-width: 72ch; margin: 0; }
  .row { display: flex; gap: 22px; flex-wrap: wrap; margin-top: 26px; }
  .phone-wrap { flex: 1 1 240px; max-width: 300px; }
  .phone-wrap h3 { font-size: 16px; margin: 0 0 2px; }
  .tag { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; background: #B45309; color: #fff;
         padding: 2px 6px; border-radius: 999px; vertical-align: middle; }
  .character { margin: 0 0 12px; font-size: 12px; color: #B9B5AD; }
  .phone { border-radius: 22px; padding: 14px; min-height: 300px; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
  .status { display: flex; justify-content: space-between; font-size: 9px; letter-spacing: 0.12em; }
  .search { margin-top: 10px; border: 1px solid; border-radius: 12px; padding: 8px 10px; font-size: 10px; }
  .rail { display: flex; gap: 6px; margin-top: 10px; }
  .chip { font-size: 9px; padding: 4px 8px; border-radius: 999px; }
  .tile { margin-top: 12px; border: 1px solid; border-radius: 16px; padding: 8px; }
  .thumb { aspect-ratio: 1; border-radius: 12px; }
  .name { font-size: 11px; font-weight: 700; margin-top: 6px; }
  .row { display: flex; gap: 6px; align-items: baseline; margin-top: 2px; font-size: 11px; }
  .price { font-weight: 800; }
  .mrp { text-decoration: line-through; font-size: 10px; }
  .cta { margin-top: 8px; border-radius: 8px; text-align: center; padding: 7px; font-size: 11px; font-weight: 800; }
  .bar { margin-top: 12px; border-radius: 12px; padding: 10px; display: flex; justify-content: space-between; font-size: 10px; }
  .metrics { display: grid; grid-template-columns: 1fr; gap: 2px; margin: 12px 0 6px; font-size: 11px; }
  .metrics div { display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.08); padding: 3px 0; }
  .metrics dt { color: #B9B5AD; }
  .metrics dd { margin: 0; font-variant-numeric: tabular-nums; }
  .why { font-size: 11px; color: #8F8B84; margin: 6px 0 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; background: #1A1B1E; border-radius: 12px; overflow: hidden; }
  th, td { padding: 9px 12px; text-align: right; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.07); }
  th:first-child, td:first-child { text-align: left; }
  thead th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; color: #B9B5AD; }
  td.good { color: #5FD08A; } td.warn { color: #E8B84B; } td.bad { color: #F2705B; font-weight: 700; }
  code { font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: #8F8B84; }
  footer { margin-top: 48px; font-size: 12px; color: #8F8B84; }
</style>
</head>
<body>
  <h1>Palette board — five themes, measured</h1>
  <p class="lede">
    Every colour below is derived by the app's own engine from one brand hex plus one pinned canvas,
    so this is what the app actually paints, not a moodboard. Numbers are WCAG 2.1 ratios on this
    palette's own page; the ΔE column is OKLab distance to the brands we share a home screen with
    (under ~6 is "the same colour").
  </p>

  <h2>The five</h2>
  <div class="row">
    ${Object.values(PALETTES).map(phone).join('\n')}
  </div>

  <h2>Distance from the competition (OKLab ΔE)</h2>
  <table>
    <thead>
      <tr><th>rival brand</th>${Object.values(PALETTES)
        .map((e) => `<th>${e.name}</th>`)
        .join('')}</tr>
    </thead>
    <tbody>${rivalTable}</tbody>
  </table>

  <footer>
    Flip with one line: <code>ACTIVE_PALETTE_ID</code> in <code>packages/shared/src/palette.ts</code>.
    Re-generate with <code>node scripts/export-palette-board.mjs</code>.
  </footer>
</body>
</html>
`;

writeFileSync(join(OUT, 'palette-board.html'), html);
console.log(
  `wrote docs/design/palette-board.html (${Object.keys(PALETTES).length} palettes, active: ${ACTIVE_PALETTE_ID})`,
);
