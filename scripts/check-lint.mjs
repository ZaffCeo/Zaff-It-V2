#!/usr/bin/env node
/**
 * Lint gate — ESLint errors are blocking, `exhaustive-deps` has a ratchet.
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────
 * `npm run lint` existed but no workflow ran it, so nothing forced anyone to
 * read its output. That is how three real bugs sat in the rider surface:
 *
 *   - `useRiderHandover` memoised `verify` with `[]` while reading `t.*`, so a
 *     rider who switched language kept getting the old language's message;
 *   - `RiderDeliveryOtpView` memoised the submit handler without `t`, same;
 *   - `RiderTasksView`'s SOS handler without `t`, same.
 *
 * `react-hooks/exhaustive-deps` reported all three. As warnings. On a script
 * nobody ran. ESLint exit-codes on errors only, so CI would have been green.
 *
 * ── WHAT IS BLOCKING AND WHAT IS NOT ───────────────────────────────────────
 * Errors: blocking. There are zero today; keep it that way.
 *
 * `exhaustive-deps`: a RATCHET at LINT_DEPS_BUDGET. It is not an error because
 * a missing dependency is not always a bug — `viewerSalt` is a mount-time
 * `useRef` constant, and adding it to the deps list would be noise. Those sites
 * are `eslint-disable-next-line` with the reason written above them, which is
 * deliberate and visible. The budget is what catches the *undeliberate* ones.
 *
 * Everything else (`react-hooks/refs`, `set-state-in-effect`, `purity`,
 * `immutability`, …) is the React Compiler analysis that eslint.config.js
 * explicitly keeps at `warn` until the compiler is adopted — 301 of them, all
 * pre-dating the compiler adoption decision. Reporting their count here keeps
 * the number moving in a visible direction without pretending they block.
 *
 * Usage:
 *   node scripts/check-lint.mjs            # gate (errors 0, deps <= budget)
 *   node scripts/check-lint.mjs --verbose  # also print the warning breakdown
 */
import { execFileSync } from 'node:child_process';

/** `exhaustive-deps` may not grow. Currently 0 — the three rider bugs and the
 *  five older ones are fixed; anything new must be fixed or disabled-with-reason. */
const LINT_DEPS_BUDGET = 0;

const verbose = process.argv.includes('--verbose');

// ONCE per run: `eslint -f json` returns every message with its severity.
// Exit code 1 is expected whenever there is any message at all, so the JSON is
// the source of truth and the exit code is deliberately not trusted.
let report;
try {
  const out = execFileSync('npx', ['eslint', '.', '-f', 'json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  report = JSON.parse(out);
} catch (e) {
  // eslint exits 1 when it finds messages — that is not a failure of the run.
  const out = typeof e.stdout === 'string' ? e.stdout : '';
  try {
    report = JSON.parse(out);
  } catch {
    console.error('lint-gate: eslint could not run:', String(e.message).slice(0, 200));
    process.exit(1);
  }
}

const byRule = new Map();
const errors = [];
let warnings = 0;

for (const file of report) {
  for (const m of file.messages ?? []) {
    const rule = m.ruleId ?? '(fatal)';
    if (m.severity === 2) {
      errors.push(`${file.filePath.split('/Zaff-It-V2/').pop()}:${m.line} ${rule} — ${m.message}`);
    } else {
      warnings += 1;
      byRule.set(rule, (byRule.get(rule) ?? 0) + 1);
    }
  }
}

const deps = byRule.get('react-hooks/exhaustive-deps') ?? 0;
let failed = false;

if (errors.length > 0) {
  failed = true;
  console.error(`lint-gate: ${errors.length} ESLint error(s):`);
  for (const e of errors) console.error('  ' + e);
}

if (deps > LINT_DEPS_BUDGET) {
  failed = true;
  console.error(
    `lint-gate: react-hooks/exhaustive-deps ${deps} > budget ${LINT_DEPS_BUDGET}. ` +
      'A missing dependency in a useCallback/useEffect is a stale-closure bug waiting ' +
      'for a language switch or a param change. Fix it, or disable the line with a ' +
      'comment that says why it is deliberate.',
  );
}

if (failed) process.exit(1);

const breakdown = [...byRule.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([r, n]) => `${r} ${n}`)
  .join(' · ');
console.log(
  `lint-gate: OK — 0 errors, exhaustive-deps ${deps}/${LINT_DEPS_BUDGET}, ${warnings} compiler warnings (non-blocking)`,
);
if (verbose) console.log(`  by rule: ${breakdown}`);
