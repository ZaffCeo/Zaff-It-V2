#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — HEX LITERAL RATCHET
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  Why this exists
 *  ---------------
 *  "Change the theme" sounds like a config change. It is not, because 257 colour
 *  literals live in 59 files that never consult a token: change the palette and
 *  those files keep their old colour, so the result is half a theme — worse than
 *  either. The fix is not a heroic sweep; it is a ratchet. Freeze today's debt,
 *  let it shrink, and refuse to let it grow.
 *
 *  Rules
 *  -----
 *    - `*Theme.ts`, `theme.ts`, `*tokens*.ts`, `*palette*.ts` may hold literals:
 *      that is where a colour is *supposed* to be named.
 *    - Every other file is compared against `scripts/theme-hex-baseline.json`
 *      (per file, per literal count). More than the baseline fails; a file that is
 *      not in the baseline at all and has a literal fails.
 *    - Fewer than the baseline never fails — paying debt down is the point — but it
 *      prints, so `--write` can be run to lock in the improvement.
 *
 *  Usage
 *  -----
 *      node scripts/check-hex-literals.mjs            # verify (CI)
 *      node scripts/check-hex-literals.mjs --report   # list, do not judge
 *      node scripts/check-hex-literals.mjs --write    # re-freeze at today's numbers
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/*
 * Overridable so the self-test can run against a throwaway tree. Mutating
 * `apps/mobile/src` during a test run is not hermetic: node --test runs files in
 * parallel, and a probe file appearing mid-run can change a file count another test
 * is asserting on. CI caught exactly that; the test now writes to a temp dir instead.
 */
const ROOT = process.env.HEX_ROOT ?? 'apps/mobile/src';
const BASELINE = process.env.HEX_BASELINE ?? 'scripts/theme-hex-baseline.json';
const ALLOWED = /(\/|^)([^/]*[Tt]heme|theme|tokens|[^/]*[Pp]alette)[^/]*\.tsx?$/;

const args = process.argv.slice(2);
const write = args.includes('--write');
const report = args.includes('--report');

const HEX = /#[0-9A-Fa-f]{6}\b/g;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

const counts = {};
for (const file of walk(ROOT)) {
  const rel = relative('.', file).split('\\').join('/');
  if (ALLOWED.test(rel)) continue;
  const hits = readFileSync(file, 'utf8').match(HEX);
  if (hits?.length) counts[rel] = hits.length;
}

const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
const files = Object.keys(counts).length;

if (write) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE, `${JSON.stringify({ total, files, perFile: sorted }, null, 2)}\n`);
  console.log(`hex-ratchet: frozen at ${total} literals across ${files} files`);
  process.exit(0);
}

if (report) {
  for (const [file, n] of Object.entries(counts).sort(([, a], [, b]) => b - a)) {
    console.log(`${String(n).padStart(3)}  ${file}`);
  }
  console.log(`\n${total} literals across ${files} files`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
} catch {
  console.error(`hex-ratchet: ${BASELINE} is missing. Run --write once to freeze the debt.`);
  process.exit(1);
}

const grew = [];
const added = [];
let paid = 0;

for (const [file, n] of Object.entries(counts)) {
  const allowed = baseline.perFile[file];
  if (allowed === undefined) added.push(`${file} (${n})`);
  else if (n > allowed) grew.push(`${file}: ${allowed} -> ${n}`);
  else if (n < allowed) paid += allowed - n;
}

if (grew.length || added.length) {
  console.error('hex-ratchet: new colour literals outside a theme file.');
  for (const line of [...grew, ...added]) console.error(`  ${line}`);
  console.error('\nUse a token from packages/shared/src/tokens.ts. If the colour is genuinely');
  console.error('new, name it in a *Theme.ts file — that is where a colour belongs.');
  process.exit(1);
}

const paidNote = paid ? `, ${paid} paid down (run --write to lock it in)` : '';
console.log(`hex-ratchet: OK — ${total} literals across ${files} files, none added${paidNote}`);
