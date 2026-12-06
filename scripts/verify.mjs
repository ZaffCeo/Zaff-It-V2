#!/usr/bin/env node
/**
 * Run every local gate and report a single verdict — by EXIT CODE, not by eye.
 *
 * ── WHY ────────────────────────────────────────────────────────────────────
 * Pass 32 shipped a `tsc` error to CI that was already present locally. It was
 * missed because the check was `npx tsc --noEmit -p apps/mobile 2>&1 | head -3`:
 * the pipe's exit status is `head`'s (always 0), and `head -3` cut the error off
 * before anyone could see it. The compiler had said the exact line.
 *
 * So each gate here runs as a child process and is judged by `status !== 0`.
 * No pipes, no `head`, no reading a wall of output to decide whether it passed.
 *
 * Usage:
 *   node scripts/verify.mjs            # all gates
 *   node scripts/verify.mjs tsc lint   # a subset, for a quick loop
 *
 * Gates that touch the network or a database are deliberately NOT here — CI
 * owns those (`supabase`, `deno check`, `arch:check`).
 */
import { spawnSync } from 'node:child_process';

const GATES = {
  tsc: { cmd: 'npx', args: ['tsc', '--noEmit', '-p', 'apps/mobile'] },
  tests: { cmd: 'npm', args: ['test'] },
  structure: { cmd: 'node', args: ['scripts/check-structure.mjs'] },
  lint: { cmd: 'node', args: ['scripts/check-lint.mjs'] },
  security: { cmd: 'node', args: ['scripts/security-check.mjs'] },
  db: { cmd: 'node', args: ['scripts/check-db-invariants.mjs'] },
  features: { cmd: 'node', args: ['scripts/audit-features.mjs'] },
};

const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const names = only.length > 0 ? only : Object.keys(GATES);

const unknown = names.filter((n) => !(n in GATES));
if (unknown.length > 0) {
  console.error(`verify: unknown gate(s): ${unknown.join(', ')}`);
  console.error(`        known: ${Object.keys(GATES).join(', ')}`);
  process.exit(2);
}

const results = [];
for (const name of names) {
  const gate = GATES[name];
  const started = Date.now();
  const run = spawnSync(gate.cmd, gate.args, { stdio: 'pipe', encoding: 'utf8' });
  const ms = Date.now() - started;
  const ok = run.status === 0;
  results.push({ name, ok, ms });
  const time = `${(ms / 1000).toFixed(1)}s`;
  console.log(`${ok ? '✔' : '✘'} ${name.padEnd(10)} ${time}`);

  // Keep the tail of a failure — the part that says what broke. The whole
  // output is unreadable; the last lines name the file and the reason.
  if (!ok) {
    const text = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.trimEnd().split('\n');
    for (const line of text.slice(-12)) console.log(`    ${line}`);
  }
}

const failed = results.filter((r) => !r.ok);
if (failed.length > 0) {
  console.error(`\nverify: ${failed.length} gate(s) failed — ${failed.map((f) => f.name).join(', ')}`);
  process.exit(1);
}
console.log(`\nverify: all ${results.length} gates green`);
