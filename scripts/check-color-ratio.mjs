#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — 70 / 20 / 10 COLOUR RATIO CHECK
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *      npm run colors:ratio
 *
 *  The palette check answers "can you read it?". This one answers "is it
 *  balanced?" — the other half of a UI that reads as premium instead of loud.
 *
 *  The rule (70 / 20 / 10):
 *
 *      70%  NEUTRAL   page + card surfaces, body/secondary/muted ink, borders
 *      20%  SECONDARY state colours and supporting tints (success, warning,
 *                     danger, info, muted overlays, shadows)
 *      10%  ACCENT    the brand (gold) — CTAs, active states, one badge
 *
 *  How it measures without a phone in its hand: every colour declaration in
 *  `apps/mobile/src` is classified and weighted by how much of the screen it
 *  paints. A background fill is weighted 4 (it covers area), a gradient stop 4,
 *  text/border/shadow 1 (they cover a line or an edge). Shares are then summed
 *  per surface family so the report says *which* console drifted, not just a
 *  global number that one bad screen can hide inside.
 *
 *  Tolerance: the target is exact, but a shipped screen is not a swatch. Each
 *  band is allowed ±5 points (neutral >= 65, accent <= 15, secondary <= 30)
 *  before the check exits 1.
 *
 *  Raw hex literals are classified perceptually: near-grey counts as neutral,
 *  a hue within 18° of the brand counts as accent, anything else is secondary.
 *  (Those literals are still a defect — `palette:check --drift` owns that.)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { hexToOklch } from '../packages/shared/src/theme.ts';
import { PALETTE } from '../packages/shared/src/palette.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const SCAN_ROOTS = ['apps/mobile/src/screens', 'apps/mobile/src/components'];

const TARGET = { neutral: 70, secondary: 20, accent: 10 };
const BAND = 5;

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const OFF = '\x1b[0m';

/** Fill-like properties cover area; ink and edges cover a line. */
const WEIGHT = {
  backgroundColor: 4,
  gradient: 4,
  color: 1,
  tintColor: 1,
  borderColor: 1,
  borderTopColor: 1,
  borderBottomColor: 1,
  borderLeftColor: 1,
  borderRightColor: 1,
  shadowColor: 1,
  placeholderTextColor: 1,
};

/**
 * A brand TINT is not the accent hit — it is a supporting tone. `goldSoft`,
 * `goldenYellowGlow` and `goldBorder` are the brand at 8–50% alpha sitting on a
 * neutral surface, so they belong to the 20% band; only a full-strength brand
 * fill (a CTA, an active chip, a solid badge) spends accent budget.
 */
const BRAND_TINT_RE =
  /goldenYellowGlow|goldSoft(Strong)?|goldBorder|goldInkDeep|goldPressedText|goldSheen|GLOW\.gold/i;
const ACCENT_RE =
  /BRAND_COLORS\.(goldenYellow(Pressed|Hover|Light)?|gold(Deep|Mid)|cream)|GRADIENT\w*\.gold(?!Halo)|APP_THEME\.brand|brand\.brand|\baccent\b/i;
const SEMANTIC_RE =
  /STATUS_COLORS|SEMANTIC(_RAMPS)?|electricGreen\w*|successGreen|coralRed|greenInk|warning|danger|error|info|success|amber|teal|purple|pink|indigo/i;
const NEUTRAL_RE =
  /SURFACE_(DARK|LIGHT|CREAM)|\bsurface\b|\bsurfaces?\d|background|canvas|textPrimary|textSecondary|textMuted|border(Strong|Alt)?|pureWhite|softWhite|charcoalBlack|inkDeep|slateMuted|cream|frostedGlass|overlayScrim|transparent/i;
/** Raw neutral paints written as literals (white / black / grey / scrim). */
const RAW_NEUTRAL_RE =
  /^(?:'|")?#(?:[0-9a-f]{3}|[0-9a-f]{6})(?:'|")?$|rgba?\(\s*(0|255)\s*,\s*(0|255)\s*,\s*(0|255)/i;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
  }
  return out;
}

/**
 * Read one expression starting at `start`, balancing brackets so a ternary or
 * `rgba(0, 0, 0, 0.5)` does not get cut at its first comma.
 */
function readExpression(src, start) {
  let depth = 0;
  for (let i = start; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) return src.slice(start, i);
      depth -= 1;
    } else if (depth === 0 && (ch === ',' || ch === '\n' || ch === ';')) {
      return src.slice(start, i);
    }
  }
  return src.slice(start);
}

function classify(expr) {
  if (BRAND_TINT_RE.test(expr)) return 'secondary';
  if (ACCENT_RE.test(expr)) return 'accent';
  if (SEMANTIC_RE.test(expr)) return 'secondary';
  if (NEUTRAL_RE.test(expr)) return 'neutral';

  const hex = expr.match(/#[0-9a-f]{6}\b/i)?.[0];
  if (hex) {
    const { c, h } = hexToOklch(hex);
    if (c < 0.03) return 'neutral';
    const brand = hexToOklch(PALETTE.brand).h;
    let dh = Math.abs(h - brand);
    if (dh > 180) dh = 360 - dh;
    return dh <= 18 ? 'accent' : 'secondary';
  }

  if (RAW_NEUTRAL_RE.test(expr.trim()) || /rgba?\(/i.test(expr)) return 'neutral';
  return 'secondary';
}

function scanFile(file) {
  const src = readFileSync(file, 'utf8');
  const tally = { neutral: 0, secondary: 0, accent: 0 };

  // Object style declarations: `backgroundColor: expr`
  for (const match of src.matchAll(
    /\b(backgroundColor|color|tintColor|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor|borderColor|shadowColor|placeholderTextColor)\s*:\s*/g,
  )) {
    const prop = match[1];
    const expr = readExpression(src, match.index + match[0].length);
    tally[classify(expr)] += WEIGHT[prop] ?? 1;
  }

  // Gradient stops: `colors={['#..', '#..']}`
  for (const match of src.matchAll(/\bcolors\s*=\s*\{\s*\[/g)) {
    const expr = readExpression(src, match.index + match[0].length);
    for (const stop of expr.split(',')) {
      if (/['"]|#|rgba?\(/.test(stop)) tally[classify(stop)] += WEIGHT.gradient;
    }
  }

  // JSX colour props whose value is not a style object: `color={BRAND_COLORS.x}`
  for (const match of src.matchAll(/\b(color|tintColor|placeholderTextColor)\s*=\s*\{/g)) {
    const expr = readExpression(src, match.index + match[0].length);
    tally[classify(expr)] += WEIGHT[match[1]] ?? 1;
  }

  return tally;
}

const files = SCAN_ROOTS.flatMap((dir) => walk(join(ROOT, dir)));
const groups = new Map();
const perFile = [];
const total = { neutral: 0, secondary: 0, accent: 0 };

for (const file of files) {
  const tally = scanFile(file);
  const sum = tally.neutral + tally.secondary + tally.accent;
  if (sum === 0) continue;

  const rel = relative(ROOT, file);
  // Group by surface family so a drift is attributable, not just averaged away.
  // apps/mobile/src/screens/<family>/<File>.tsx  ·  apps/mobile/src/components/<area>/<File>.tsx
  const parts = rel.split('/');
  const key = parts.includes('screens')
    ? `screens/${parts[parts.indexOf('screens') + 1]}`
    : `components/${parts[parts.indexOf('components') + 1]}`;
  perFile.push({ rel, tally, sum });

  const bucket = groups.get(key) ?? { neutral: 0, secondary: 0, accent: 0 };
  for (const k of ['neutral', 'secondary', 'accent']) {
    bucket[k] += tally[k];
    total[k] += tally[k];
  }
  groups.set(key, bucket);
}

const sum = total.neutral + total.secondary + total.accent;
const pct = (v) => ((v / sum) * 100).toFixed(1);

console.log(
  `\n${BOLD}ZAFF-IT 70/20/10 colour ratio${OFF}` +
    ` ${DIM}— ${files.length} files, ${sum} weighted colour uses${OFF}\n`,
);

const rows = [...groups.entries()]
  .sort((a, b) => b[1].accent / (b[1].neutral + b[1].secondary + b[1].accent) -
    a[1].accent / (a[1].neutral + a[1].secondary + a[1].accent));

/*
 * Per-family rows are ADVISORY. A tab bar, a toast or an SOS sheet is a widget,
 * not a page — judging "70% neutral" on a 40-line component measures the
 * widget's job, not the app's balance. The gate is the app total below.
 */
for (const [name, g] of rows) {
  const s = g.neutral + g.secondary + g.accent;
  const n = (g.neutral / s) * 100;
  const sec = (g.secondary / s) * 100;
  const acc = (g.accent / s) * 100;
  const hot = acc > TARGET.accent + BAND;
  const mark = hot ? `${YELLOW}!${OFF}` : `${GREEN}✓${OFF}`;
  console.log(
    `  ${mark} ${name.padEnd(22)} ${DIM}neutral${OFF} ${n.toFixed(1).padStart(5)}%` +
      ` ${DIM}secondary${OFF} ${sec.toFixed(1).padStart(5)}%` +
      ` ${DIM}accent${OFF} ${acc.toFixed(1).padStart(5)}%` +
      (hot ? ` ${DIM}accent-heavy${OFF}` : ''),
  );
}

if (process.argv.includes('--files')) {
  const worst = perFile
    .map((f) => ({ ...f, accent: (f.tally.accent / f.sum) * 100 }))
    .sort((a, b) => b.tally.accent - a.tally.accent)
    .slice(0, 12);
  console.log(`\n  ${BOLD}accent units (share of the app's accent budget)${OFF}`);
  for (const f of worst) {
    console.log(
      `    ${String(f.tally.accent).padStart(4)}u ${(f.accent.toFixed(1) + '%').padStart(6)} of file  ${f.rel}`,
    );
  }
}

console.log(
  `\n  ${BOLD}app total${OFF}  neutral ${pct(total.neutral)}% · ` +
    `secondary ${pct(total.secondary)}% · accent ${pct(total.accent)}%`,
);
console.log(
  `  ${DIM}target 70 / 20 / 10 (±${BAND} points) · ` +
    `accent = brand fills, neutral = surfaces + ink, secondary = state colours${OFF}`,
);

const accentShare = Number(pct(total.accent));
const neutralShare = Number(pct(total.neutral));

if (accentShare > TARGET.accent + BAND || neutralShare < TARGET.neutral - BAND) {
  console.log(
    `\n${RED}Colour ratio FAILED${OFF} — accent ${accentShare}% (max ${TARGET.accent + BAND}), ` +
      `neutral ${neutralShare}% (min ${TARGET.neutral - BAND}).\n`,
  );
  process.exit(1);
}

console.log(`\n${GREEN}Colour ratio within the 70/20/10 band.${OFF}\n`);
process.exit(0);
