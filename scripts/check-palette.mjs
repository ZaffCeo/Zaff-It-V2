#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — PALETTE CHECK
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  The safety net that makes "one brand colour re-themes the app" trustworthy.
 *
 *      npm run palette:check              # the active palette
 *      npm run palette:check -- saffron   # one preset by name
 *      npm run palette:check -- all       # every preset
 *
 *  It derives the FULL theme for a palette and measures every foreground /
 *  background pair that actually occurs in the app — light ramp, dark ramp,
 *  cream ramp, brand buttons, tinted chips, semantic status colours — then
 *  fails with exit code 1 if any of them falls below WCAG AA.
 *
 *  Why this matters more than a screenshot: picking a brand colour is a design
 *  choice, but *readability* is not. You cannot see a 3.9:1 caption on a phone
 *  in Jaipur sunlight. This check is what lets a non-designer change the palette
 *  and still ship something accessible.
 */
import { PALETTE, PALETTE_PRESETS, SEMANTIC } from '../packages/shared/src/palette.ts';
import {
  AA_LARGE,
  AA_TEXT,
  contrast,
  deriveTheme,
  hexToOklch,
} from '../packages/shared/src/theme.ts';
import { LEAF, OFFER, GOLD, SAND, WARM } from '../packages/shared/src/warm.ts';

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const OFF = '\x1b[0m';

/**
 * Every contrast pair the UI actually renders, derived from a theme.
 * Adding a pair here is how you lock a new surface against regressions.
 */
function pairs(t) {
  const p = [];
  const add = (label, fg, bg, min) => p.push({ label, fg, bg, min });

  // ── light / cream surfaces (customer) ──
  add('body text on cream page', t.light.textPrimary, t.cream.background, AA_TEXT);
  add('body text on white card', t.light.textPrimary, t.light.surface1, AA_TEXT);
  add('secondary on cream page', t.light.textSecondary, t.cream.background, AA_TEXT);
  add('muted caption on cream page', t.light.textMuted, t.cream.background, AA_TEXT);
  add('muted caption on white card', t.light.textMuted, t.light.surface1, AA_TEXT);
  add('faint label on canvas', t.light.faint, t.light.canvas, AA_TEXT);
  add('caption on surface2 fill', t.light.textMuted, t.light.surface2, AA_TEXT);

  // ── brand fills (buttons, chips, discs) ──
  add('button label on brand', t.brand.onBrand, t.brand.brand, AA_TEXT);
  add('button label on brand hover', t.brand.onBrand, t.brand.brandHover, AA_TEXT);
  add('button label on brand pressed', t.brand.onBrand, t.brand.brandPressed, AA_TEXT);
  add('button label on brand light', t.brand.onBrand, t.brand.brandLight, AA_TEXT);
  add('body on brand soft tint', t.brand.brandInk, t.brand.brandSoft, AA_TEXT);
  add('fine print on brand soft tint', t.brand.brandInkOnSoft, t.brand.brandSoft, AA_TEXT);
  add('fine print on strong tint', t.brand.brandInkOnSoft, t.brand.brandSoftStrong, AA_TEXT);
  add('brand text on white', t.brand.brandText, t.light.surface1, AA_TEXT);

  // ── dark surfaces (merchant / rider) ──
  add('body on dark background', t.dark.textPrimary, t.dark.background, AA_TEXT);
  add('body on dark card', t.dark.textPrimary, t.dark.surface1, AA_TEXT);
  add('secondary on dark card', t.dark.textSecondary, t.dark.surface1, AA_TEXT);
  add('muted on dark background', t.dark.textMuted, t.dark.background, AA_TEXT);
  add('muted on dark chip', t.dark.textMuted, t.dark.surface3, AA_TEXT);
  add('brand accent on dark background', t.brand.brandOnDark, t.dark.background, AA_LARGE);

  // ── semantic states (must NOT follow brand) ──
  for (const key of ['success', 'warning', 'danger', 'info']) {
    const s = t.semantics[key];
    add(`${key} fill label`, s.onBase, s.base, AA_TEXT);
    add(`${key} text on white`, s.textOnLight, t.light.surface1, AA_TEXT);
    add(`${key} text on tint`, s.textOnSurface, s.surface, AA_TEXT);
    add(`${key} text on dark`, s.textOnDark, t.dark.background, AA_TEXT);
  }

  return p;
}

function check(name, spec) {
  const t = deriveTheme(spec);
  const rows = pairs(t).map((r) => {
    const ratio = contrast(r.fg, r.bg);
    return { ...r, ratio, pass: ratio >= r.min };
  });

  const failed = rows.filter((r) => !r.pass);
  const tightest = rows.reduce((a, b) => (a.ratio - a.min < b.ratio - b.min ? a : b));

  console.log(`\n${BOLD}${name}${OFF} ${DIM}(brand ${spec.brand})${OFF}`);

  for (const r of rows) {
    const mark = r.pass ? `${GREEN}✓${OFF}` : `${RED}✗${OFF}`;
    console.log(
      `  ${mark} ${r.ratio.toFixed(2).padStart(5)}:1 ${DIM}(min ${r.min})${OFF}  ${r.label}`,
    );
  }

  console.log(
    `  ${DIM}→ ink on brand measured as ${t.brand.onBrand}` +
      ` (${contrast(t.brand.onBrand, t.brand.brand).toFixed(2)}:1)` +
      ` · tightest margin: ${tightest.label} ${tightest.ratio.toFixed(2)}:1${OFF}`,
  );

  return failed;
}

/**
 * Warn (do not fail) when the brand hue is close enough to a semantic colour
 * that a "Delivered" chip could be mistaken for a branded badge.
 *
 * Contrast ratio is the WRONG metric here — it only measures lightness, so a
 * blue and a green of equal lightness score 1.0:1 and look like a collision
 * when they are obviously different colours. We compare perceptual hue/ chroma
 * distance in OKLCH instead, which is what the eye actually uses.
 */
function collisions(spec) {
  const warnings = [];
  const brand = hexToOklch(spec.brand);

  for (const [key, value] of Object.entries(SEMANTIC)) {
    if (key === 'premium') continue;
    const s = hexToOklch(value);

    // Hue is meaningless near grey, so weight it by how colourful both are.
    let dh = Math.abs(brand.h - s.h);
    if (dh > 180) dh = 360 - dh;
    const chromaWeight = Math.min(brand.c, s.c) / 0.12; // 1.0 at full chroma
    const dist = Math.sqrt((brand.l - s.l) ** 2 + ((dh / 360) * chromaWeight) ** 2);

    if (dist < 0.14) {
      warnings.push(
        `brand ${spec.brand} reads close to semantic "${key}" ${value} ` +
          `(perceptual distance ${dist.toFixed(3)}) — check states stay distinct`,
      );
    }
  }
  return warnings;
}

// ── drift guard ────────────────────────────────────────────────────────────
//
// The palette file only works if it is the ONLY place a brand colour exists.
// A stray `#FFC703` in a screen is invisible in review and silently survives
// every re-brand — which is exactly how the app ended up with 304 hardcoded
// hex values the first time.
//
// `npm run palette:check -- --drift` scans the app for hex literals whose HUE
// matches the active brand closely enough to be a copy of it, and reports the
// file:line. Semantic greens/reds are ignored: those are states, not brand.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SCAN = ['apps/mobile/src', 'packages/shared/src'];
const SKIP = ['palette.ts', 'color.ts', 'tokens.ts', 'theme.ts'];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

function drift() {
  const brand = hexToOklch(PALETTE.brand);
  const hits = [];

  for (const dir of SCAN) {
    for (const file of walk(join(ROOT, dir))) {
      if (SKIP.some((s) => file.endsWith(s))) continue;
      const lines = readFileSync(file, 'utf8').split('\n');

      lines.forEach((line, i) => {
        // Ignore comment lines: prose is allowed to mention a colour.
        const code = line.trim();
        if (code.startsWith('*') || code.startsWith('//')) return;

        for (const match of line.matchAll(/#([0-9a-f]{6})\b/gi)) {
          const hex = `#${match[1]}`;
          const { c, h } = hexToOklch(hex);
          if (c < 0.03) continue; // near-grey: not a brand copy

          let dh = Math.abs(h - brand.h);
          if (dh > 180) dh = 360 - dh;
          if (dh <= 18) {
            hits.push({
              file: relative(ROOT, file),
              line: i + 1,
              hex,
              dh: dh.toFixed(0),
            });
          }
        }
      });
    }
  }

  if (hits.length === 0) {
    console.log(`\n${GREEN}No brand-coloured literals outside the palette.${OFF}\n`);
    return 0;
  }

  console.log(
    `\n${RED}${hits.length} hardcoded brand-hued literal(s) bypass the palette${OFF}` +
      ` ${DIM}(brand ${PALETTE.brand}, hue ${brand.h.toFixed(0)}°)${OFF}\n`,
  );
  let last = '';
  for (const hit of hits) {
    if (hit.file !== last) {
      console.log(`  ${BOLD}${hit.file}${OFF}`);
      last = hit.file;
    }
    console.log(
      `    ${String(hit.line).padStart(4)}  ${hit.hex}  ${DIM}${hit.dh}° from brand${OFF}`,
    );
  }
  console.log(`\n${DIM}Use BRAND_COLORS / APP_THEME from @zaff-it/shared/tokens instead.${OFF}\n`);
  return 1;
}

if (process.argv.includes('--drift')) {
  process.exit(drift());
}

const arg = (process.argv[2] ?? 'active').toLowerCase();

let targets;
if (arg === 'all') {
  targets = Object.entries(PALETTE_PRESETS);
} else if (arg === 'active') {
  targets = [['active palette', PALETTE]];
} else {
  const found = Object.entries(PALETTE_PRESETS).find(([k]) => k.toLowerCase() === arg);
  if (!found) {
    console.error(
      `${RED}Unknown palette "${arg}".${OFF} Available: ` + Object.keys(PALETTE_PRESETS).join(', '),
    );
    process.exit(2);
  }
  targets = [found];
}

console.log(
  `${BOLD}ZAFF-IT palette check${OFF} ${DIM}— ${targets.length} theme(s), ` +
    `WCAG AA enforced${OFF}`,
);

let failures = 0;
let warns = 0;
for (const [name, spec] of targets) {
  const failed = check(name, spec);
  if (failed.length > 0) {
    failures += failed.length;
    console.log(`\n  ${RED}${failed.length} contrast failure(s) in "${name}"${OFF}`);
    for (const f of failed) {
      console.log(`    ${f.label}: ${f.fg} on ${f.bg} = ${f.ratio.toFixed(2)}:1, needs ${f.min}`);
    }
  }
  const collide = collisions(spec);
  if (collide.length > 0) {
    warns += collide.length;
    for (const w of collide) console.log(`  ${YELLOW}!${OFF} ${w}`);
  }
}

/*
 * ── reserved roles ────────────────────────────────────────────────────────
 *
 * `warm.ts` names four colours the engine has no opinion about. Two of them
 * carry text and must clear AA; two are decoration and must *keep failing* AA,
 * because the day a decorative sand silently passes is the day someone puts a
 * caption on it and no gate notices.
 *
 * So this block asserts both directions: readable roles must pass, and
 * tint-only roles are asserted to be tint-only. If leaf ever becomes legible
 * enough to be text, the check says so instead of quietly allowing a new use.
 */
function checkWarmRoles() {
  const must = [
    ['white on offer', '#FFFFFF', OFFER, AA_TEXT],
    ['gold on ink', GOLD, WARM.ink, AA_TEXT],
    ['ink on canvas', WARM.ink, WARM.canvas, 7],
    ['muted on canvas', WARM.muted, WARM.canvas, AA_TEXT],
    ['faint on canvas', WARM.faint, WARM.canvas, AA_TEXT],
    ['white on cta', '#FFFFFF', WARM.cta, AA_TEXT],
  ];
  const tintOnly = [
    ['leaf on canvas', LEAF, WARM.canvas],
    ['sand on canvas', SAND, WARM.canvas],
  ];

  const bad = [];
  console.log(`\n${BOLD}warm roles${OFF} ${DIM}(packages/shared/src/warm.ts)${OFF}`);
  for (const [label, fg, bg, min] of must) {
    const ratio = contrast(fg, bg);
    const pass = ratio >= min;
    console.log(
      `  ${pass ? `${GREEN}✓${OFF}` : `${RED}✗${OFF}`} ${ratio.toFixed(2).padStart(5)}:1 ` +
        `${DIM}(min ${min})${OFF}  ${label}`,
    );
    if (!pass) bad.push({ label, ratio, min });
  }
  for (const [label, fg, bg] of tintOnly) {
    const ratio = contrast(fg, bg);
    const ok = ratio < AA_TEXT;
    console.log(
      `  ${ok ? `${GREEN}✓${OFF}` : `${YELLOW}!${OFF}`} ${ratio.toFixed(2).padStart(5)}:1 ` +
        `${DIM}(tint only, < ${AA_TEXT})${OFF}  ${label}`,
    );
    if (!ok) {
      console.log(
        `    ${YELLOW}${label} is now legible: either promote it to a text role on purpose, ` +
          `or pick a quieter tint.${OFF}`,
      );
    }
  }
  return bad;
}

/* Reserved roles are palette-independent, so they are checked once. */
const warmFailures = checkWarmRoles();
for (const b of warmFailures) {
  console.log(`    ${b.label}: ${b.ratio.toFixed(2)}:1, needs ${b.min}`);
}
failures += warmFailures.length;

if (failures > 0) {
  console.log(
    `\n${RED}Palette check FAILED${OFF} — adjust \`brand\` in ` +
      `packages/shared/src/palette.ts\n`,
  );
  process.exit(1);
}

console.log(
  `\n${GREEN}All ${targets.length} palette(s) pass WCAG AA${OFF}` +
    (warns > 0 ? ` ${YELLOW}(${warns} warning(s))${OFF}` : '') +
    '\n',
);
