#!/usr/bin/env node
/**
 * verify:live — is the deployed Worker serving the export that is in this repo?
 *
 * ## The failure this exists to catch
 *
 * On 2026-12-04 the deploy workflow reported `success` in 7 seconds. It had
 * skipped: `CLOUDFLARE_API_TOKEN` was not present in the runner's environment,
 * so the "Check deploy credentials" step took the `ready=false` branch and every
 * following step was `if:`-gated away. A green check and an unchanged site look
 * identical from the Actions UI, and the site was still serving the previous
 * build while the repo claimed a new one.
 *
 * `wrangler deploy` succeeding is not proof either — the 500-per-request
 * incident earlier had a successful upload whose ASSETS binding pointed at a
 * directory that was not there.
 *
 * So this script asks the only question that matters: fetch the exact asset
 * filenames named in the local `dist/index.html`, and compare their bytes with
 * the local files. If the deployed bytes match the repo's, the deploy is real.
 *
 * ## Usage
 *
 *   node scripts/verify-live.mjs                      # default Worker URL
 *   node scripts/verify-live.mjs https://example.com  # any host
 *   DEPLOYED_BASE=https://… node scripts/verify-live.mjs
 *
 * Exit codes: 0 deployed == local · 1 mismatch or unreachable · 2 local export
 * missing (run `npm run build` first).
 *
 * Only `https` URLs are accepted: this script sends no data, but a plain-http
 * check would let a proxy answer for the Worker and call it healthy.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DIST = join(ROOT, 'apps', 'mobile', 'dist');

const BASE = (
  process.argv[2] ??
  process.env.DEPLOYED_BASE ??
  'https://zaff-it-v2.ripplebitceo.workers.dev'
).replace(/\/$/, '');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function main() {
  if (!BASE.startsWith('https://')) {
    console.error(`verify-live: refusing a non-https base URL (${BASE})`);
    process.exit(1);
  }

  let indexHtml;
  try {
    indexHtml = await readFile(join(DIST, 'index.html'), 'utf8');
  } catch {
    console.error('verify-live: apps/mobile/dist/index.html is missing — run `npm run build`.');
    process.exit(2);
  }

  /*
   * Assets are discovered from the local HTML rather than hardcoded: a new
   * build renames them (content-hashed), so a hardcoded list would silently
   * check last week's file and pass.
   */
  const refs = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((p) => p.startsWith('/') || p.startsWith('http'))
    .filter((p) => !p.startsWith('data:'));

  const unique = [...new Set(refs)];
  if (unique.length === 0) {
    console.error('verify-live: no asset references found in dist/index.html.');
    process.exit(1);
  }

  let failures = 0;
  for (const ref of unique) {
    const url = ref.startsWith('http') ? ref : `${BASE}${ref}`;
    const localPath = ref.startsWith('http') ? null : join(DIST, ref.replace(/^\//, ''));

    try {
      const res = await fetch(url, { redirect: 'follow', headers: { accept: '*/*' } });
      if (!res.ok) {
        console.error(`  MISMATCH ${ref} — HTTP ${res.status}`);
        failures += 1;
        continue;
      }

      const remote = Buffer.from(await res.arrayBuffer());
      const remoteType = res.headers.get('content-type') ?? '';

      /*
       * A Worker with an SPA fallback answers 200 with index.html for any
       * unknown path. Without this check a missing asset would "pass" as
       * long as it returned 200 — the exact trap the 500 incident set.
       */
      if (ref.endsWith('.js') && !/javascript|ecmascript/i.test(remoteType)) {
        console.error(`  FALLBACK ${ref} — served ${remoteType || 'unknown type'}, not JavaScript`);
        failures += 1;
        continue;
      }

      if (localPath === null) {
        console.log(`  ok       ${ref} — ${remote.length} bytes (external)`);
        continue;
      }

      const local = await readFile(localPath);
      const same = sha256(local) === sha256(remote);
      if (!same) {
        console.error(
          `  STALE    ${ref} — local ${local.length}B ${sha256(local).slice(0, 12)} ` +
            `vs live ${remote.length}B ${sha256(remote).slice(0, 12)}`,
        );
        failures += 1;
        continue;
      }
      console.log(`  ok       ${ref} — ${local.length} bytes match`);
    } catch (err) {
      console.error(`  ERROR    ${ref} — ${err instanceof Error ? err.message : String(err)}`);
      failures += 1;
    }
  }

  if (failures > 0) {
    console.error(
      `\nverify-live: ${failures} asset(s) do not match this repo. The deploy did not ` +
        'publish the current build — check that CLOUDFLARE_API_TOKEN and ' +
        'CLOUDFLARE_ACCOUNT_ID exist as repository secrets, then re-run the workflow.',
    );
    process.exit(1);
  }

  console.log(`\nverify-live: OK — ${unique.length} asset(s) served by ${BASE} match this build`);
}

await main();
