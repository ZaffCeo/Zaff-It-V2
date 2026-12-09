#!/usr/bin/env node
// Deploy the committed export to Cloudflare, refusing to ship a stale bundle.
//
//   npm run deploy:web                 # verify + deploy
//   npm run deploy:web -- --dry-run    # verify + package, upload nothing
//
// Why a script instead of `npx wrangler deploy` in package.json: two steps have
// to run in order, and the first one is only useful if it can STOP the second.
// A shell `&&` would do, but this runs on Node everywhere and can explain
// itself when it refuses.
//
// There is no build step and no install step. `apps/mobile/dist` is committed,
// and `verify:export` proves it is complete and matches this source tree. That
// is why a deploy costs zero Cloudflare build minutes: nothing runs on their
// builder, `wrangler deploy` uploads what is already in the repo.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const passthrough = process.argv.slice(2);
const dryRun = passthrough.includes('--dry-run');

/**
 * Run one command, and say so before it starts.
 *
 * `shell: process.platform === 'win32'` used to be here, because `npx` is a
 * `.cmd` shim on Windows and Node cannot exec one without a shell. The cost of
 * that shortcut is that every argument is re-parsed by `cmd.exe`, and this
 * script forwards `process.argv` to wrangler — a path with a space, or a `&`,
 * would change the command rather than the argument.
 *
 * The shim is named directly instead. `npx.cmd` is executable without a shell,
 * so nothing re-parses anything, and Windows still gets its shim.
 */
function exe(command) {
  return process.platform === 'win32' && command === 'npx' ? 'npx.cmd' : command;
}

function step(label, command, args) {
  process.stdout.write(`\n▶ ${label}\n`);
  const result = spawnSync(exe(command), args, {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.error) {
    process.stderr.write(`\n✖ could not start "${command}": ${result.error.message}\n`);
    process.exit(1);
  }
  return result.status ?? 1;
}

// ── 1. Is the committed export actually this source tree? ────────────────────
// Non-zero here means dist/ is stale or partial. Deploying anyway is how the
// site ends up serving last week's screens while the repo says otherwise.
if (step('verify the committed export', process.execPath, ['scripts/verify-export.mjs']) !== 0) {
  process.stderr.write(
    '\n✖ deploy refused: apps/mobile/dist does not match the source tree.\n' +
      '  Fix it with `npm run build`, then commit apps/mobile/dist.\n' +
      '  (Skipping this check would ship whatever bytes happen to be on disk.)\n',
  );
  process.exit(1);
}

// ── 2. Credentials, before we upload rather than in the middle of it ─────────
if (!dryRun) {
  const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter(
    (name) => !process.env[name] || !process.env[name].trim(),
  );
  if (missing.length) {
    process.stderr.write(
      `\n✖ deploy needs ${missing.join(' and ')}.\n` +
        '  Token:      Cloudflare dashboard → My Profile → API Tokens\n' +
        '              → Create Token → template "Edit Cloudflare Workers"\n' +
        '  Account ID: Workers & Pages → right sidebar → Account ID\n' +
        '  Set them in your shell or a local .env — never in a tracked file.\n' +
        '  For a package-only check that needs no credentials: --dry-run\n',
    );
    process.exit(1);
  }
}

// ── 3. Upload ────────────────────────────────────────────────────────────────
if (!existsSync(join(root, 'wrangler.jsonc'))) {
  process.stderr.write('\n✖ wrangler.jsonc not found at the repository root.\n');
  process.exit(1);
}

const status = step(
  dryRun ? 'package the Worker (upload nothing)' : 'deploy to Cloudflare',
  'npx',
  ['--yes', 'wrangler@4.170.0', 'deploy', ...passthrough],
);

if (status !== 0) {
  process.stderr.write(
    '\n✖ wrangler exited non-zero. Nothing is known about the live site from here;\n' +
      '  check `node scripts/verify-live.mjs <url>` before assuming a deploy landed.\n',
  );
  process.exit(status);
}

process.stdout.write(
  dryRun
    ? '\n✔ packaged. No upload was made (--dry-run).\n'
    : '\n✔ deployed.\n' +
        '  Confirm the live bytes are THIS build, not an older one:\n' +
        '  node scripts/verify-live.mjs https://zaff-it-v2.ripplebitceo.workers.dev\n',
);
