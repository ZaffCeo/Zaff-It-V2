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
  /**
   * `format` is CI's own Prettier invocation, byte for byte. It was missing
   * here, so a round could pass all thirteen local gates and still fail the
   * pretty-check job — which is exactly what happened on 2026-12-23: seven
   * files unformatted, one CI cycle spent on whitespace.
   */
  format: {
    cmd: 'npx',
    args: [
      'prettier',
      '--check',
      'apps/mobile/src/**/*.{ts,tsx}',
      'apps/mobile/App.tsx',
      'apps/mobile/index.ts',
      'packages/shared/src/**/*.ts',
      'scripts/**/*.mjs',
    ],
  },
  security: { cmd: 'node', args: ['scripts/security-check.mjs'] },
  db: { cmd: 'node', args: ['scripts/check-db-invariants.mjs'] },
  /**
   * `grants` is the second half of the database gate, split into its own file.
   * `db` answers "is the schema shaped safely" (RLS, deny-all, search_path);
   * `grants` answers "can a role reach something it should not". Both run on
   * every PR. The rules exist because production got each one wrong on
   * 2026-12-06 — anon could execute the cache writer and truncate 72 tables.
   */
  grants: { cmd: 'node', args: ['scripts/check-grant-hygiene.mjs'] },
  /**
   * `drift` is static-only: it compares the migration files, the app's `.rpc(`
   * call sites, and — when PSQL_URL is present — the live database. Without a
   * URL it still validates that every called RPC appears somewhere in the
   * migrations, which is the half that can run in CI without credentials.
   */
  drift: { cmd: 'node', args: ['scripts/check-migration-drift.mjs', '--static'] },
  features: { cmd: 'node', args: ['scripts/audit-features.mjs'] },
  /**
   * `permissions` is the charter's Level 1/2/3 policy, checked statically.
   *
   * `_shared/permissions.ts` refuses an untiered tool at runtime, which fails
   * closed — safe, but the user experiences "Zaffy can't do that" for a tool
   * that exists. This gate moves that discovery to the PR: every registered
   * tool must have exactly one tier, and no restricted action may be executable.
   *
   * It also locks the direction that costs money: if someone later adds
   * `place_order` to `ALL_TOOLS` (or demotes it to Level 2 to unblock a demo),
   * this check fails with the reason spelled out.
   */
  permissions: { cmd: 'node', args: ['scripts/check-permissions.mjs'] },
  /**
   * `logging` is the ratchet that keeps Edge Function logs structured.
   *
   * A bare `console.error(err)` produces a line that cannot be grouped by request
   * or filtered by function, which is why the four orphaned `created` razorpay
   * payments took days to explain. `_shared/log.ts` writes one JSON object per
   * line with the same `request_id` the error body carries; this gate fails a
   * function that adds bare `console.*` (and one that removes it without
   * lowering `scripts/edge-logging-baseline.json`).
   */
  logging: { cmd: 'node', args: ['scripts/check-edge-logging.mjs'] },
  /**
   * `export` is the only gate that looks at *bytes the customer downloads*.
   * Every other check asks "is the source correct?"; this one asks "is what we
   * ship to a phone on 4G lean and current?". It exists because dist/ carried
   * 19 icon-font families (3,971 KB) while the app imported one, and nothing
   * could have noticed — a stale bundle and an obese one look the same on disk.
   */
  export: { cmd: 'node', args: ['scripts/verify-export.mjs'] },
  /**
   * `boundaries` enforces docs/ARCHITECTURE_BOUNDARY_POLICY.md — which tier owns
   * which decision. Every other gate here asks "is this specific thing correct";
   * this one asks "is this thing in the right place at all".
   *
   * It exists because all five serious incidents in this repo were layer
   * violations, not bugs: the ?role=admin backdoor, the rider screen accepting
   * any 4 digits, `cod_cash_collected: true`, client-supplied cart totals, and a
   * service-role key in the bundle. Each was a correct-looking implementation of
   * the wrong layer's job, and nothing in the build could see it.
   *
   * The ten rules are mutation-tested: injecting each violation makes this gate
   * fail, verified 2026-11-26.
   */
  /**
   * `variant-isolation` is the only gate that proves the *acceptance criterion*
   * for the three APKs: that a customer build physically excludes the merchant,
   * rider and admin screens. It builds three real Android bundles and greps the
   * Hermes bytecode, because a source check cannot see a branch the bundler
   * resolves after it has already walked the imports — which is exactly how all
   * three trees once shipped inside the customer APK.
   *
   * Slow (three exports). `npm run variant:isolation:fast` reuses the last
   * build, for a quick loop while working on navigation.
   */
  variants: { cmd: 'node', args: ['scripts/check-variant-isolation.mjs'] },
  boundaries: { cmd: 'node', args: ['scripts/check-boundaries.mjs'] },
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
  console.error(
    `\nverify: ${failed.length} gate(s) failed — ${failed.map((f) => f.name).join(', ')}`,
  );
  process.exit(1);
}
console.log(`\nverify: all ${results.length} gates green`);
