/**
 * Split the translator-facing phrase catalogue into one bundle per language.
 *
 * ## Why a generator instead of hand-written files
 *
 * `apps/mobile/src/i18n/phrases/*.ts` holds every string as
 * `'English source': { hi, 'hi-Latn', mwr }` — the shape a translator works in,
 * all languages side by side, so a missing one is visible next to its siblings.
 * The app cannot ship that shape: bundling it puts every language's copy in the
 * entry chunk, and a session reads one (~320 KB of dead weight, measured in
 * `docs/PERFORMANCE.md`).
 *
 * Splitting by hand would create four files that must be edited in lockstep — the
 * classic way a translation silently goes missing. So the interleaved files stay
 * the only source of truth and this script derives the per-language bundles. A
 * `--check` mode fails the build when the derived files no longer match, which
 * makes drift impossible rather than unlikely.
 *
 * ## Usage
 *
 *   node scripts/gen-phrase-bundles.mjs           # write generated/<lang>.ts
 *   node scripts/gen-phrase-bundles.mjs --check   # exit 1 if they are stale
 *
 * Run it after any edit to `phrases/*.ts`. `npm run i18n:check` (which guards
 * coverage) and this generator are complementary: coverage asks "is every string
 * translated", this asks "does what ships match what was translated".
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..', 'apps', 'mobile', 'src', 'i18n', 'phrases');
const OUT = join(ROOT, 'generated');
const CHECK = process.argv.includes('--check');

/**
 * Load a TypeScript module of pure data.
 *
 * The catalogue is data with type-only imports, so transpiling it and running the
 * result is enough — no bundler, no test runner, no browser. A `require` shim
 * resolves the sibling modules so `phrases/catalog.ts` can keep composing them
 * the way it always has.
 */
const cache = new Map();

function loadModule(file) {
  const resolved = cache.get(file);
  if (resolved) return resolved.exports;

  const source = readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;

  const module = { exports: {} };
  cache.set(file, module);
  const localRequire = (specifier) => {
    if (!specifier.startsWith('.')) {
      throw new Error(`${file}: unexpected non-relative import '${specifier}'`);
    }
    return loadModule(join(file, '..', specifier.endsWith('.ts') ? specifier : `${specifier}.ts`));
  };
  // eslint-disable-next-line no-new-func
  new Function('exports', 'module', 'require', js)(module.exports, module, localRequire);
  return module.exports;
}

const { PHRASE_CATALOG, PHRASE_TEMPLATES } = loadModule(join(ROOT, 'catalog.ts'));

/** The languages the catalogue carries, in the order the picker shows them. */
const LANGUAGES = ['hi', 'hi-Latn', 'mwr'];

/**
 * Flatten one language out of a `{ hi, 'hi-Latn', mwr }` table.
 *
 * Marwari falls back to Hindi where the translator left the Marwari column out —
 * the same rule the runtime used to apply per lookup (`entry.mwr ?? entry.hi`),
 * applied once here so the runtime stays a plain map.
 */
function flatten(table, language) {
  const out = {};
  for (const [source, entry] of Object.entries(table)) {
    const value = language === 'mwr' ? (entry.mwr ?? entry.hi) : entry[language];
    if (typeof value === 'string' && value.length > 0) out[source] = value;
  }
  return out;
}

/** Deterministic output: sorted keys, so a re-run is a byte-for-byte no-op. */
function render(language, catalog, templates) {
  const body = (table) =>
    Object.keys(table)
      .sort()
      .map((key) => `    ${JSON.stringify(key)}: ${JSON.stringify(table[key])},`)
      .join('\n');
  return `/**
 * GENERATED FILE — do not edit.
 *
 * ${language} phrases, derived from \`src/i18n/phrases/*.ts\` by
 * \`scripts/gen-phrase-bundles.mjs\`. Edit the translator-facing files there and
 * re-run the generator; \`npm run i18n:bundles:check\` fails the build when this
 * file is stale.
 *
 * Loaded on demand: see \`i18n/index.ts\` (one chunk per language) and
 * \`docs/PERFORMANCE.md\` for why it is not in the entry chunk.
 */
import type { PhraseBundle } from '../bundle';

export const PHRASES: PhraseBundle = {
  catalog: {
${body(catalog)}
  },
  templates: {
${body(templates)}
  },
};
`;
}

mkdirSync(OUT, { recursive: true });

const stale = [];
for (const language of LANGUAGES) {
  const file = join(OUT, `${language}.ts`);
  const content = render(
    language,
    flatten(PHRASE_CATALOG, language),
    flatten(PHRASE_TEMPLATES, language),
  );
  // No file yet reads as "different", which is what a first run should do.
  const current = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (current === content) {
    console.log(`unchanged  ${language}.ts`);
    continue;
  }
  if (CHECK) {
    stale.push(`${language}.ts`);
    continue;
  }
  writeFileSync(file, content);
  console.log(`written    ${language}.ts  (${(content.length / 1024).toFixed(0)} KB)`);
}

if (stale.length) {
  console.error(
    `\ni18n:bundles — STALE: ${stale.join(', ')}.\n` +
      'The phrase catalogue changed but the generated bundles did not.\n' +
      'Run: npm run i18n:bundles',
  );
  process.exit(1);
}

if (CHECK) console.log('i18n:bundles — OK (generated bundles match the catalogue)');
