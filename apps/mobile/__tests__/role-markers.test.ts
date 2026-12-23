/**
 * The variant-isolation markers must be screen identifiers, never shared copy.
 *
 * `scripts/check-variant-isolation.mjs` greps three built bundles for these
 * strings and fails when one role's marker appears in another role's APK. It is
 * the only gate that can honestly claim "the customer app does not contain the
 * admin console", and it costs ~100 s per run.
 *
 * It reported a leak that did not exist: `'Verifications queue'` was listed as an
 * admin marker, but it is an accessibility string in the shared catalogue
 * (`src/i18n/locales/en.ts`), so it is compiled into every variant by design. The
 * gate was correct about what it found and wrong about what it meant.
 *
 * A marker is only evidence if it is *unique* to its role. These tests pin that
 * property in a second, so the list cannot rot back into shared copy.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROLE_MARKERS } from '../../../scripts/role-markers.mjs';

const ROOT = new URL('../../..', import.meta.url).pathname;
const APP_SRC = join(ROOT, 'apps/mobile/src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/**
 * Comments do not ship: the bundler drops them before the bytes are written, so a
 * screen name in a docstring cannot contaminate a bundle. Only compiled strings
 * can, and only those are what this test is about.
 */
function compiledSource(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const ALL_MARKERS = Object.entries(ROLE_MARKERS).flatMap(([role, markers]) =>
  markers.map((marker) => ({ role, marker })),
);

test('every marker is rendered by some screen, so a rename cannot silently disarm the gate', () => {
  const srcFiles = walk(APP_SRC).map(compiledSource);
  for (const { role, marker } of ALL_MARKERS) {
    const found = srcFiles.some((source) => source.includes(marker));
    assert.ok(
      found,
      `admin/merchant/rider/customer marker "${marker}" (${role}) is in no screen file`,
    );
  }
});

test('no marker lives in the shared i18n catalogue — it would ship in every variant', () => {
  const i18nFiles = walk(join(APP_SRC, 'i18n'));
  const offenders: string[] = [];
  for (const path of i18nFiles) {
    const source = compiledSource(path);
    for (const { role, marker } of ALL_MARKERS) {
      if (source.includes(marker))
        offenders.push(`${role}: "${marker}" in ${path.slice(ROOT.length)}`);
    }
  }
  assert.deepEqual(offenders, [], `markers found in shared copy:\n${offenders.join('\n')}`);
});

test('no marker lives in packages/shared — same reason, one level further out', () => {
  const sharedFiles = walk(join(ROOT, 'packages/shared/src'));
  const offenders: string[] = [];
  for (const path of sharedFiles) {
    const source = compiledSource(path);
    for (const { role, marker } of ALL_MARKERS) {
      if (source.includes(marker))
        offenders.push(`${role}: "${marker}" in ${path.slice(ROOT.length)}`);
    }
  }
  assert.deepEqual(offenders, [], `markers found in packages/shared:\n${offenders.join('\n')}`);
});
