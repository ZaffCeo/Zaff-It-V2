#!/usr/bin/env node
/**
 * Edge functions log through `_shared/log.ts`, not through bare `console.*`.
 *
 * ── WHY ────────────────────────────────────────────────────────────────────
 * Production debugging here means reading `supabase functions logs`, and a bare
 * `console.error(err)` writes a line that cannot be grouped by request or
 * filtered by function. That is not hypothetical: the four orphaned `created`
 * razorpay payments were found days late because the failure line carried an
 * order id but no request id, so the order row, the payment row and the log line
 * could not be put in one story.
 *
 * `log.ts` exists (one JSON object per line, `request_id` matching the error
 * body, sensitive keys redacted). This script is the ratchet that stops new
 * code from going around it: a function may not *add* bare `console.*`, and a
 * function that loses one must have its baseline lowered in the same commit —
 * the same shape as `check-structure.mjs`'s line budgets.
 *
 * Usage:
 *   node scripts/check-edge-logging.mjs           # check
 *   node scripts/check-edge-logging.mjs --write   # after removing calls
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const FUNCTIONS = join(ROOT, 'supabase/functions');
const BASELINE_PATH = join(ROOT, 'scripts/edge-logging-baseline.json');

/** `log.ts` is the sink; it is the one file allowed to touch the console. */
const ALLOWED = new Set(['_shared/log.ts']);

const CALL = /\bconsole\s*\.\s*(log|info|warn|error|debug|trace)\s*\(/g;

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === '.git') continue;
      walk(p, out);
    } else if (name.endsWith('.ts') && !name.endsWith('.d.ts') && !name.endsWith('.test.ts')) {
      out.push(p);
    }
  }
  return out;
};

const counts = {};
for (const file of walk(FUNCTIONS)) {
  const rel = relative(FUNCTIONS, file).split('\\').join('/');
  if (ALLOWED.has(rel)) continue;
  const found = readFileSync(file, 'utf8').match(CALL);
  if (found?.length) counts[rel] = found.length;
}

const total = Object.values(counts).reduce((a, b) => a + b, 0);

if (process.argv.includes('--write')) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE_PATH, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(
    `edge-logging: baseline written — ${total} console.* in ${Object.keys(counts).length} files`,
  );
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
const failures = [];

for (const [file, actual] of Object.entries(counts)) {
  const allowed = baseline[file] ?? 0;
  if (actual > allowed) {
    failures.push(
      `${file}: ${actual} bare console.* (baseline ${allowed}) — use createLogger()/withRequestLog() from _shared/log.ts`,
    );
  } else if (actual < allowed) {
    failures.push(
      `${file}: ${actual} bare console.* (baseline ${allowed}) — lower the baseline in this commit`,
    );
  }
}
for (const file of Object.keys(baseline)) {
  if (!(file in counts)) {
    failures.push(`${file}: in the baseline but has no console.* left — remove the entry`);
  }
}

if (failures.length) {
  console.error('edge-logging: FAILED');
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

const baselineTotal = Object.values(baseline).reduce((a, b) => a + b, 0);
console.log(
  `edge-logging: ok — ${total} bare console.* left in ${Object.keys(counts).length} functions (baseline ${baselineTotal})`,
);
