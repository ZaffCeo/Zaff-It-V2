/**
 * Locale splitting — the shape of `i18n/index.ts`, not its behaviour.
 *
 * The behaviour (fallback, caching, the real dictionaries) is covered by
 * `i18n-lazy-locales.rntl.test.tsx`, which runs through Metro's resolution. This
 * file guards the thing that actually regressed and that a behaviour test cannot
 * see: the *static imports* that put three unused languages in every visitor's
 * entry chunk.
 *
 * `import { hi } from './locales/hi'` at the top of the registry is a one-line
 * edit that silently re-adds ~400 KB to the boot for a customer who reads
 * English — no test fails, no screen changes, only the download grows. So the
 * edit itself is the assertion.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const REGISTRY = join(ROOT, 'src', 'i18n', 'index.ts');
const source = readFileSync(REGISTRY, 'utf8');
const { LAUNCHED_LANGUAGES } = await import('../src/i18n/languages.ts');

test('only English is imported statically by the registry', () => {
  const staticImports = [...source.matchAll(/^import [^;]*from '([^']+)';/gm)].map((m) => m[1]);
  const localeImports = staticImports.filter((spec) => spec.includes('/locales/'));
  assert.deepEqual(
    localeImports,
    ['./locales/en'],
    'the registry must import English only — every other locale belongs behind import()',
  );
});

test('every launched language except English is reachable through a dynamic import', () => {
  const dynamic = [...source.matchAll(/import\('([^']+)'\)/g)].map((m) => m[1]);
  for (const language of LAUNCHED_LANGUAGES) {
    if (language === 'en') continue;
    const spec = `./locales/${language}`;
    assert.ok(
      dynamic.includes(spec),
      `no dynamic import for ${language} — it would fall back to English forever`,
    );
    assert.ok(
      existsSync(join(ROOT, 'src', 'i18n', 'locales', `${language}.ts`)),
      `locale file missing: src/i18n/locales/${language}.ts`,
    );
  }
});

test('the boot gate exists and reads the active language', () => {
  // Without the gate a Hindi customer sees an English splash for as long as the
  // chunk takes, which is worse than the bytes it saves.
  const gate = readFileSync(join(ROOT, 'src', 'i18n', 'LocaleGate.tsx'), 'utf8');
  assert.match(gate, /loadLanguage\(language\)/, 'the gate no longer loads the language');
  assert.match(gate, /isLanguageLoaded\(language\)/, 'the gate no longer checks residency');
  const app = readFileSync(join(ROOT, 'App.tsx'), 'utf8');
  assert.match(app, /<LocaleGate>/, 'App.tsx does not wrap the tree in LocaleGate');
});

test('the language pickers load before they commit', () => {
  // A picker that calls setLanguage() first renders one frame of the previous
  // language's leftovers before the chunk lands.
  for (const screen of [
    'src/screens/customer/auth/SplashAndOnboardingScreen.tsx',
    'src/screens/customer/auth/LoginOtpScreen.tsx',
    'src/screens/customer/account/AccountComplianceScreen.tsx',
  ]) {
    const code = readFileSync(join(ROOT, screen), 'utf8');
    assert.match(code, /loadLanguage\(/, `${screen} switches language without loading it`);
    const loadAt = code.indexOf('loadLanguage(');
    const setAt = code.indexOf('setLanguage(');
    assert.ok(loadAt !== -1 && setAt !== -1, `${screen} is missing one of the two calls`);
    assert.ok(
      loadAt < setAt,
      `${screen} calls setLanguage() before loadLanguage() — that is the flash`,
    );
  }
});
