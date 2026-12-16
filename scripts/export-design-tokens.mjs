/**
 * Export the live design system as Figma-importable artefacts.
 *
 * Figma's API on our connection is read-only (no node creation), so the design
 * system cannot be authored *into* Figma — but it can be handed over in a format
 * Figma eats. This script reads the same modules the app reads and writes:
 *
 *   docs/design/figma/zaff-design-tokens.json   W3C DTCG tokens
 *       → Figma "Variables" import, or Tokens Studio / Variables Sync plugins
 *   docs/design/figma/zaff-spec-board.html      a self-contained spec board
 *       → open anywhere; print to PDF; or screenshot into a Figma frame
 *
 * Because it is generated from `packages/shared/src`, the file cannot drift
 * from the app: `npm run design:export` re-derives it.
 *
 *   node scripts/export-design-tokens.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BRAND_GRADIENTS,
  MOTION,
  RADII,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
  BRAND_COLORS,
} from '../packages/shared/src/tokens.ts';
import { DURATION, RECIPES, SPRING } from '../packages/shared/src/motion.ts';
import {
  ACCENT_BUDGET,
  CARD,
  INK,
  RADIUS_ROLE,
  RHYTHM,
  SKELETON,
  SURFACE_BUDGET,
  TYPE_FLOOR,
} from '../packages/shared/src/premium.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'docs', 'design', 'figma');
mkdirSync(OUT, { recursive: true });

/** DTCG colour. */
const color = (value) => ({ $type: 'color', $value: value });
/** DTCG dimension. */
const dim = (value) => ({ $type: 'dimension', $value: `${value}px` });
const num = (value) => ({ $type: 'number', $value: value });

const tokens = {
  $description:
    'Zaff-It design tokens — generated from packages/shared/src. Do not edit by hand; run `node scripts/export-design-tokens.mjs`.',
  color: {
    brand: {
      base: color(BRAND_COLORS.goldenYellow),
      hover: color(BRAND_COLORS.goldenYellowHover),
      pressed: color(BRAND_COLORS.goldenYellowPressed),
      soft: color(BRAND_COLORS.goldSoft),
      softStrong: color(BRAND_COLORS.goldSoftStrong),
      onBrand: color(BRAND_COLORS.onGold ?? '#121416'),
    },
    surface: {
      'cream-page': color(SURFACE_CREAM.background),
      'cream-card': color(SURFACE_CREAM.surface1),
      'cream-border': color(SURFACE_CREAM.creamBorder),
      'light-page': color(SURFACE_LIGHT.background),
      'light-card': color(SURFACE_LIGHT.surface1),
      'light-border': color(SURFACE_LIGHT.border),
      'dark-page': color(SURFACE_DARK.background),
      'dark-card': color(SURFACE_DARK.surface1),
      'dark-border': color(SURFACE_DARK.border),
    },
    ink: {
      primary: color(INK.primary),
      secondary: color(INK.secondary),
      tertiary: color(INK.tertiary),
    },
    skeleton: {
      base: color(SKELETON.base),
      highlight: color(SKELETON.highlight),
    },
  },
  fontSize: Object.fromEntries(
    Object.entries(TYPOGRAPHY)
      .filter(([, v]) => typeof v === 'object' && v !== null && 'fontSize' in v)
      .map(([name, v]) => [name, dim(v.fontSize)]),
  ),
  lineHeight: Object.fromEntries(
    Object.entries(TYPOGRAPHY)
      .filter(([, v]) => typeof v === 'object' && v !== null && 'lineHeight' in v)
      .map(([name, v]) => [name, dim(v.lineHeight)]),
  ),
  spacing: Object.fromEntries(Object.entries(SPACING).map(([k, v]) => [k, dim(v)])),
  borderRadius: {
    ...Object.fromEntries(Object.entries(RADII).map(([k, v]) => [k, dim(v)])),
    ...Object.fromEntries(Object.entries(RADIUS_ROLE).map(([k, v]) => [`role-${k}`, dim(v)])),
  },
  duration: Object.fromEntries(
    Object.entries(DURATION).map(([k, v]) => [k, { $type: 'duration', $value: `${v}ms` }]),
  ),
  motion: {
    ...Object.fromEntries(
      Object.entries(MOTION)
        .filter(([, v]) => typeof v === 'number')
        .map(([k, v]) => [k, num(v)]),
    ),
  },
  gradient: Object.fromEntries(
    Object.entries(BRAND_GRADIENTS)
      .filter(([, v]) => Array.isArray(v))
      .map(([k, v]) => [
        k,
        {
          $type: 'gradient',
          $value: v.map((stop, index) => ({
            color: stop,
            position: index / Math.max(1, v.length - 1),
          })),
        },
      ]),
  ),
};

writeFileSync(join(OUT, 'zaff-design-tokens.json'), `${JSON.stringify(tokens, null, 2)}\n`);

// ── the board ───────────────────────────────────────────────────────────────
const swatch = (name, hex, note = '') => `
      <figure class="sw">
        <span class="chip" style="background:${hex}"></span>
        <figcaption><strong>${name}</strong><code>${hex}</code>${note ? `<em>${note}</em>` : ''}</figcaption>
      </figure>`;

const cardLayer = (name, recipe) => `
      <div class="card-demo">
        <div class="card-ambient" style="box-shadow:0 ${recipe.layers.ambient.shadowOffset.height}px ${recipe.layers.ambient.shadowRadius}px rgba(0,0,0,${recipe.layers.ambient.shadowOpacity})">
          <div class="card-key" style="border-radius:${recipe.radius}px;background:${recipe.backgroundColor};border:${recipe.borderWidth}px solid ${recipe.borderColor};box-shadow:0 ${recipe.layers.key.shadowOffset.height}px ${recipe.layers.key.shadowRadius}px rgba(0,0,0,${recipe.layers.key.shadowOpacity})">
            <span>${name}</span>
          </div>
        </div>
      </div>`;

const typeRow = ([name, spec]) =>
  typeof spec === 'object' && spec !== null && 'fontSize' in spec
    ? `<tr><td><code>${name}</code></td><td style="font-size:${Math.max(11, spec.fontSize)}px;font-weight:${spec.fontWeight ?? 400}">Zaff-It ₹1,248</td><td>${spec.fontSize} / ${spec.lineHeight}</td></tr>`
    : '';

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Zaff-It — Premium Spec Board</title>
<style>
  :root {
    --brand: ${BRAND_COLORS.goldenYellow};
    --page: ${SURFACE_DARK.background};
    --card: ${SURFACE_DARK.surface1};
    --border: ${SURFACE_DARK.border};
    --ink: ${INK.primary};
    --ink-2: ${INK.secondary};
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 40px clamp(16px, 5vw, 64px) 80px;
    background: var(--page); color: var(--ink);
    font: 15px/1.5 -apple-system, "Segoe UI", Roboto, system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
  }
  h1 { font-size: clamp(26px, 4vw, 40px); margin: 0 0 6px; letter-spacing: -0.02em; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.14em; color: var(--brand); margin: 56px 0 18px; }
  p.lede { color: var(--ink-2); max-width: 68ch; margin: 0; }
  .rule { height: 1px; background: var(--border); margin: 22px 0; }
  .grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); }
  .sw { margin: 0; display: flex; gap: 10px; align-items: center; background: var(--card);
        border: 1px solid var(--border); border-radius: 12px; padding: 10px; }
  .chip { width: 42px; height: 42px; border-radius: 8px; flex: none; border: 1px solid rgba(255,255,255,0.14); }
  figcaption { display: flex; flex-direction: column; font-size: 12px; color: var(--ink-2); }
  figcaption strong { color: var(--ink); font-size: 13px; }
  figcaption code { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 11px; }
  figcaption em { font-style: normal; opacity: 0.75; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; background: var(--card); border-radius: 12px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid var(--border); font-size: 13px; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--ink-2); }
  td code { color: var(--brand); }
  .cards { display: flex; gap: 28px; flex-wrap: wrap; }
  .card-demo { padding: 18px 26px 26px; }
  .card-key { padding: 22px 26px; color: #121416; font-weight: 700; font-size: 13px; }
  .budget { display: flex; gap: 18px; flex-wrap: wrap; }
  .bar { flex: 1 1 240px; }
  .bar-track { height: 12px; border-radius: 999px; background: #242424; overflow: hidden; }
  .bar-fill { height: 100%; background: var(--brand); }
  .bar small { display: block; color: var(--ink-2); margin-top: 8px; font-size: 12px; }
  .note { color: var(--ink-2); font-size: 12px; margin-top: 10px; }
  ol.rules { max-width: 70ch; color: var(--ink-2); padding-left: 20px; }
  ol.rules li { margin: 6px 0; }
  footer { margin-top: 64px; color: var(--ink-2); font-size: 12px; }
</style>
</head>
<body>
  <h1>Zaff-It — premium spec board</h1>
  <p class="lede">Generated from the tokens the app actually ships. Measured from all 99 reference screens: half a frame is quiet surface, the brand is 3.6% of the pixels, and black is charcoal, never <code>#000</code>.</p>
  <div class="rule"></div>

  <h2>Colour</h2>
  <div class="grid">
    ${swatch('brand', BRAND_COLORS.goldenYellow, 'the only accent')}
    ${swatch('brand soft', BRAND_COLORS.goldSoft, 'chips, washes')}
    ${swatch('cream page', SURFACE_CREAM.background, 'customer canvas')}
    ${swatch('cream card', SURFACE_CREAM.surface1, 'cards')}
    ${swatch('light page', SURFACE_LIGHT.background)}
    ${swatch('charcoal', SURFACE_DARK.background, 'never #000')}
    ${swatch('charcoal card', SURFACE_DARK.surface1)}
    ${swatch('ink', INK.primary)}
    ${swatch('ink secondary', INK.secondary)}
    ${swatch('ink tertiary', INK.tertiary, 'AA floor')}
    ${swatch('skeleton base', SKELETON.base)}
    ${swatch('skeleton highlight', SKELETON.highlight)}
  </div>

  <h2>Budgets</h2>
  <div class="budget">
    <div class="bar">
      <div class="bar-track"><div class="bar-fill" style="width:${(ACCENT_BUDGET * 100).toFixed(1)}%"></div></div>
      <small>accent budget — ${(ACCENT_BUDGET * 100).toFixed(1)}% of the frame (references: 3.59%)</small>
    </div>
    <div class="bar">
      <div class="bar-track"><div class="bar-fill" style="width:${(SURFACE_BUDGET * 100).toFixed(0)}%;opacity:0.5"></div></div>
      <small>quiet surface — at least this much (references: 50.45% near-white)</small>
    </div>
  </div>

  <h2>Type — floor ${TYPE_FLOOR}px, at most 4 steps per screen</h2>
  <table>
    <thead><tr><th>token</th><th>specimen</th><th>size / line</th></tr></thead>
    <tbody>
${Object.entries(TYPOGRAPHY).map(typeRow).filter(Boolean).join('\n')}
    </tbody>
  </table>

  <h2>Radius — by role, never by screenshot</h2>
  <div class="cards">
    ${Object.entries(RADIUS_ROLE)
      .map(
        ([role, value]) => `<div class="card-demo">
        <div class="card-key" style="border-radius:${value}px;background:${BRAND_COLORS.goldSoft};color:#121416;padding:16px 20px">${role} · ${value}</div>
      </div>`,
      )
      .join('')}
  </div>

  <h2>Elevation — two layers, always</h2>
  <div class="cards">
    ${Object.entries(CARD)
      .map(([name, recipe]) => cardLayer(name, recipe))
      .join('')}
  </div>

  <h2>Rhythm</h2>
  <div class="grid">
    ${Object.entries(RHYTHM)
      .map(
        ([k, v]) =>
          `<figure class="sw"><span class="chip" style="background:${SURFACE_DARK.surface2};width:${Math.min(42, v)}px;height:${Math.min(42, v)}px"></span><figcaption><strong>${k}</strong><code>${v}</code></figcaption></figure>`,
      )
      .join('')}
  </div>

  <h2>Motion — 16.7 ms a frame, opacity and transform only</h2>
  <table>
    <thead><tr><th>interaction</th><th>gesture</th><th>spring</th><th>duration</th><th>reduce-motion</th></tr></thead>
    <tbody>
${Object.entries(RECIPES)
  .map(
    ([name, r]) =>
      `<tr><td><code>${name}</code></td><td>${r.gesture}</td><td>${r.spring ?? '—'}</td><td>${
        r.spring ? `${r.durationMs} ms` : `${r.durationMs} ms`
      }</td><td>${r.reducedMotion}</td></tr>`,
  )
  .join('\n')}
    </tbody>
  </table>
  <div class="grid" style="margin-top:18px">
    ${Object.entries(SPRING)
      .map(
        ([name, spring]) =>
          `<figure class="sw"><span class="chip" style="background:${BRAND_COLORS.goldSoft};width:34px;height:34px;border-radius:999px"></span><figcaption><strong>spring ${name}</strong><code>d ${spring.damping} · k ${spring.stiffness} · m ${spring.mass}</code></figcaption></figure>`,
      )
      .join('')}
  </div>

  <h2>The rules</h2>
  <ol class="rules">
    <li>Brand fill + accents stay near ${(ACCENT_BUDGET * 100).toFixed(1)}% of the screen.</li>
    <li>At least ${(SURFACE_BUDGET * 100).toFixed(0)}% of a customer screen is quiet surface.</li>
    <li>Dark chrome is charcoal (${SURFACE_DARK.background}), never pure black.</li>
    <li>No text below ${TYPE_FLOOR}px; no more than 4 sizes on one screen.</li>
    <li>Radii come from the scale; the radius follows the role.</li>
    <li>Every shadow is two layers: brand-tinted ambient + tight neutral key.</li>
    <li>Money uses tabular figures so a column of prices does not shimmer.</li>
    <li>Loading shows a skeleton shaped like the content, never a bare spinner.</li>
    <li>Sections are further apart than the rows inside them.</li>
  </ol>

  <footer>
    Generated ${new Date().toISOString().slice(0, 10)} · source of truth:
    <code>packages/shared/src/tokens.ts</code> + <code>premium.ts</code> ·
    re-run <code>node scripts/export-design-tokens.mjs</code> after a token change.
  </footer>
</body>
</html>
`;

writeFileSync(join(OUT, 'zaff-spec-board.html'), html);

const colorCount = Object.values(tokens.color).reduce(
  (n, group) => n + Object.keys(group).length,
  0,
);
console.log(
  `wrote docs/design/figma/zaff-design-tokens.json (${colorCount} colours, ` +
    `${Object.keys(tokens.fontSize).length} type sizes, ${Object.keys(RADII).length + Object.keys(RADIUS_ROLE).length} radii) ` +
    `and zaff-spec-board.html`,
);
