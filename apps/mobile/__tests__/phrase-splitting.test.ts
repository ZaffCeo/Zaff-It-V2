/**
 * Phrase splitting — the shape of the i18n modules, not their behaviour.
 *
 * The behaviour (fallback, template filling, English as source) is covered by
 * `phrase-bundles.rntl.test.tsx`. This file guards the thing that actually cost
 * 320 KB and that no behaviour test can see: a runtime module importing the
 * interleaved catalogue.
 *
 * One `import { PHRASE_CATALOG } from './catalog'` anywhere in `src/` puts every
 * language back in the entry chunk. Nothing breaks, no screen changes, only the
 * download grows — which is exactly why the import itself is the assertion.
 *
 * It also checks the generated bundles are current. A translator edit that is not
 * followed by `npm run i18n:bundles` ships stale copy, and the failure is a wrong
 * word on a screen nobody looks at twice.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const REPO = join(ROOT, '..', '..');
const PHRASES = join(ROOT, 'src', 'i18n', 'phrases');

test('no runtime module imports the interleaved catalogue', () => {
  const runtime = readFileSync(join(PHRASES, 'index.ts'), 'utf8');
  const imports = [...runtime.matchAll(/^import [^;]*from '([^']+)';/gm)].map((m) => m[1]);
  assert.ok(
    !imports.includes('./catalog'),
    'phrases/index.ts imports ./catalog — that puts every language back in the entry chunk',
  );
  for (const specifier of imports) {
    assert.ok(
      ![
        './extra',
        './customer',
        './ops',
        './app-customer',
        './app-flows',
        './app-ops',
        './app-hero',
      ].includes(specifier),
      `phrases/index.ts imports ${specifier} — the translator files are generator input, not runtime`,
    );
  }
});

test('the catalogue is only read by the generator', () => {
  const catalog = readFileSync(join(PHRASES, 'catalog.ts'), 'utf8');
  assert.match(
    catalog,
    /export const PHRASE_CATALOG/,
    'catalog.ts no longer exports PHRASE_CATALOG',
  );
  assert.match(
    catalog,
    /export const PHRASE_TEMPLATES/,
    'catalog.ts no longer exports PHRASE_TEMPLATES',
  );
  // Data only: a function here would be logic that the app cannot reach.
  assert.ok(
    !/export function/.test(catalog),
    'catalog.ts grew a function — it is supposed to be data the generator reads',
  );
});

test('every launched language has a generated bundle and a loader', async () => {
  const { LAUNCHED_LANGUAGES } = await import('../src/i18n/languages.ts');
  const registry = readFileSync(join(ROOT, 'src', 'i18n', 'index.ts'), 'utf8');
  for (const language of LAUNCHED_LANGUAGES) {
    if (language === 'en') continue;
    const generated = join(PHRASES, 'generated', `${language}.ts`);
    assert.ok(readFileSync(generated, 'utf8').includes('export const PHRASES'), generated);
    assert.ok(
      registry.includes(`./phrases/generated/${language}`),
      `no phrase loader for ${language} in i18n/index.ts`,
    );
  }
});

test('the generated bundles match the catalogue', () => {
  // Same script the build runs, so a stale bundle fails here first.
  execFileSync(process.execPath, [join(REPO, 'scripts', 'gen-phrase-bundles.mjs'), '--check'], {
    cwd: REPO,
    stdio: 'pipe',
  });
});
