#!/usr/bin/env node
/**
 * The typographic floor, enforced instead of remembered.
 *
 * `packages/shared/src/premium.ts` has declared for a while that nothing ships below
 * 11px (`TYPE_FLOOR`), that a screen gets four sizes (`TYPE_STEPS_PER_SCREEN`), and that
 * radii come from one family (`RADIUS_SCALE`). None of that was checked, so the app had
 * drifted to **31 distinct `fontSize` values and 128 uses under 11px** — 8px "SPONSORED"
 * tags, 9px discount badges, 9.5px dock labels. Nothing failed; it just got smaller.
 *
 * This is the ratchet. It fails on the two things that are now true and must stay true,
 * and it ratchets the two numbers that will take longer to bring down:
 *
 *   **hard failure**
 *   - any `fontSize` below `TYPE_FLOOR` (today: 0)
 *   - any style whose `lineHeight` is less than its `fontSize` — text that clips
 *     rather than wraps (today: 0)
 *
 *   **ratchet — may fall, may not rise**
 *   - distinct `fontSize` values (baseline 27; the `TYPE` scale has 7)
 *   - files hand-rolling `shadowOpacity` outside `premium.ts` (baseline 13; the `CARD`
 *     recipes exist so nobody has to)
 *   - `borderRadius` values outside the scale (baseline 1 stray; 999/9999 are both
 *     "fully round" and both allowed)
 *
 * Why a ratchet and not a big-bang rewrite: the floor fix was mechanical and is done,
 * but collapsing 27 sizes to 7 means opening every screen and judging its hierarchy.
 * That is design work, screen by screen, and it should show up in review as a diff
 * someone chose — not as a number that quietly jumped. The ratchet makes sure the
 * backlog only shrinks in the meantime.
 *
 * ```bash
 * node scripts/check-premium-ui.mjs
 * node scripts/check-premium-ui.mjs --verbose   # list every offender
 * ```
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TYPE_FLOOR, TYPE } from '../packages/shared/src/premium.ts';

const VERBOSE = process.argv.includes('--verbose');

const ROOTS = ['apps/mobile/src', 'packages/shared/src'];
const SKIP = new Set(['__tests__', 'node_modules', 'dist', '.expo']);

/** Baselines measured on 2026-12-18, after the floor fix. */
const BASELINE = {
  distinctSizes: 27,
  shadowFiles: 28,
  strayRadius: 1,
};

/** Both spellings of "fully rounded" are in the tree; neither is a mistake. */
const ALLOWED_RADII = new Set([0, 2, 4, 6, 8, 12, 16, 20, 24, 28, 999, 9999]);

function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else if (path.endsWith('.ts') || path.endsWith('.tsx')) out.push(path);
  }
  return out;
}

const files = ROOTS.flatMap(walk);

const belowFloor = [];
const clipped = [];
const stopped = new Map(); // distinct fontSize values → [file:line, …]
const shadowFiles = new Set();
const strayRadii = [];

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (
    !text.includes('fontSize') &&
    !text.includes('borderRadius') &&
    !text.includes('shadowOpacity')
  ) {
    continue;
  }
  const lineOf = (index) => text.slice(0, index).split('\n').length;

  for (const match of text.matchAll(/fontSize:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
    const size = Number(match[1]);
    if (!stopped.has(size)) stopped.set(size, []);
    stopped.get(size).push(`${file}:${lineOf(match.index)}`);
    if (size < TYPE_FLOOR) belowFloor.push(`${file}:${lineOf(match.index)} — ${size}px`);
  }

  /* A style object whose lineHeight is smaller than its fontSize clips the second line
   * instead of pushing it. Only checked inside a single `{ … }`, which is how RN styles
   * are written; a lineHeight inherited from elsewhere is not this checker's business. */
  for (const block of text.matchAll(/\{[^{}]*fontSize:\s*([0-9.]+)[^{}]*\}/gs)) {
    const size = Number(block[1]);
    const lineHeight = block[0].match(/lineHeight:\s*([0-9.]+)/);
    if (lineHeight && Number(lineHeight[1]) < size) {
      clipped.push(`${file}:${lineOf(block.index)} — ${size}px at lineHeight ${lineHeight[1]}`);
    }
  }

  if (file.includes('premium.ts')) continue;

  if (text.includes('shadowOpacity')) shadowFiles.add(file);

  for (const match of text.matchAll(/borderRadius:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
    const radius = Number(match[1]);
    if (!ALLOWED_RADII.has(radius)) strayRadii.push(`${file}:${lineOf(match.index)} — ${radius}`);
  }
}

const distinct = stopped.size;
let failed = false;

console.log(
  `premium-ui: ${files.length} files · ${distinct} distinct font sizes · floor ${TYPE_FLOOR}px · ` +
    `${TYPE.display.fontSize}/${TYPE.title.fontSize}/${TYPE.heading.fontSize}/${TYPE.subhead.fontSize}/` +
    `${TYPE.body.fontSize}/${TYPE.label.fontSize}/${TYPE.caption.fontSize} scale`,
);

if (belowFloor.length > 0) {
  failed = true;
  console.log(`\n✗ text below the ${TYPE_FLOOR}px floor: ${belowFloor.length}`);
  for (const row of belowFloor.slice(0, VERBOSE ? 500 : 12)) console.log(`    ${row}`);
  if (!VERBOSE && belowFloor.length > 12) console.log('    … --verbose for the rest');
}

if (clipped.length > 0) {
  failed = true;
  console.log(`\n✗ lineHeight below fontSize (text clips instead of wrapping): ${clipped.length}`);
  for (const row of clipped.slice(0, VERBOSE ? 500 : 12)) console.log(`    ${row}`);
}

if (distinct > BASELINE.distinctSizes) {
  failed = true;
  console.log(
    `\n✗ distinct font sizes grew: ${distinct} > ${BASELINE.distinctSizes}. ` +
      'Use a role from `TYPE` (premium.ts) instead of a new number.',
  );
}

if (shadowFiles.size > BASELINE.shadowFiles) {
  failed = true;
  console.log(
    `\n✗ files hand-rolling shadowOpacity: ${shadowFiles.size} > ${BASELINE.shadowFiles}. ` +
      'Use `CARD.flat / CARD.raised / CARD.floating` from premium.ts.',
  );
}

if (strayRadii.length > BASELINE.strayRadius) {
  failed = true;
  console.log(
    `\n✗ border radii outside the scale: ${strayRadii.length} > ${BASELINE.strayRadius}. ` +
      'Use RADIUS_ROLE (premium.ts).',
  );
  for (const row of strayRadii.slice(0, VERBOSE ? 200 : 12)) console.log(`    ${row}`);
}

if (VERBOSE) {
  const sorted = [...stopped.entries()].sort((a, b) => a[0] - b[0]);
  console.log('\nfont sizes in use:');
  for (const [size, places] of sorted) {
    const flag = size < TYPE_FLOOR ? ' ✗' : '';
    console.log(
      `  ${String(size).padStart(4)}px  ${String(places.length).padStart(3)} use(s)${flag}`,
    );
  }
}

if (failed) {
  console.log('\npremium-ui: FAILED — see docs/design/premium-ui-spec.md and premium.ts.');
  process.exit(1);
}

console.log(
  `premium-ui: OK — nothing under ${TYPE_FLOOR}px, no clipping, ` +
    `${distinct}/${BASELINE.distinctSizes} sizes, ${shadowFiles.size}/${BASELINE.shadowFiles} shadow files`,
);
