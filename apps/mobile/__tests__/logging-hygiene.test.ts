/**
 * One seam for logging, enforced rather than hoped for.
 *
 * The app used to have twelve `console.warn('[tag] …')` call sites, each with its own
 * tagging convention and no way to route a release build anywhere. `core/logging`
 * replaced them so that a real transport (Sentry) is a one-line `setLogSink`.
 *
 * This test is what keeps that true: a new `console.log` in a screen fails CI instead
 * of quietly becoming the thirteenth.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../src', import.meta.url).pathname;
const ALLOWED = new Set(['core/logging/logger.ts']);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/** Drop comments — several docblocks legitimately name `console.error`. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
}

test('no module calls the console directly; logging goes through core/logging', () => {
  const offenders: string[] = [];
  for (const file of walk(ROOT)) {
    const relative = file.slice(ROOT.replace(/\/$/, '').length + 1);
    if (ALLOWED.has(relative)) continue;
    if (
      /\bconsole\.(log|warn|error|info|debug)\s*\(/.test(stripComments(readFileSync(file, 'utf8')))
    ) {
      offenders.push(relative);
    }
  }
  assert.deepEqual(offenders, [], 'route these through `log` from core/logging/logger');
});
