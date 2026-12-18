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
import {
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..', 'apps', 'mobile', 'src', 'i18n', 'phrases');
const OUT = join(ROOT, 'generated');
const CHECK = process.argv.includes('--check');

/**
 * Load the catalogue as real modules.
 *
 * The catalogue is data with type-only imports, so transpiling it and letting **Node
 * itself** load the result is enough — no bundler, no test runner, no browser.
 *
 * ## Why the transpiled tree goes to a temp directory instead of being evaluated
 *
 * The previous version transpiled one file and ran it through `new Function(...)` with a
 * hand-written `require` shim. It worked, and it was `eval` with extra steps — the SAST
 * gate (`.semgrep/zaff.yml`, rule `zaff-new-function`) blocked the build on it, correctly:
 * a build script that can execute arbitrary strings is a hole a translation file should not
 * be able to open.
 *
 * So each `.ts` is transpiled to CommonJS and written under a temp mirror of the `i18n/`
 * folder, preserving relative layout, and `require()` loads it through Node's own resolver.
 * Sibling imports (`./bundle`) and the parent type import (`../types`) resolve the way they
 * always did, with no shim and nothing evaluated as a string. The temp tree is removed on
 * every exit path.
 */
function transpileToCjs(file, outFile) {
  const source = readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  mkdirSync(join(outFile, '..'), { recursive: true });
  writeFileSync(outFile, js);
}

function loadPhrases() {
  const i18nRoot = join(ROOT, '..');
  const sandbox = mkdtempSync(join(tmpdir(), 'zaff-phrases-'));
  const mirror = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        // `generated/` is this script's own output; loading it back would be circular.
        if (entry.name === 'generated') continue;
        mirror(join(dir, entry.name));
      } else if (entry.name.endsWith('.ts')) {
        const from = join(dir, entry.name);
        transpileToCjs(
          from,
          join(sandbox, from.slice(i18nRoot.length + 1)).replace(/\.ts$/, '.js'),
        );
      }
    }
  };
  try {
    mirror(ROOT);
    transpileToCjs(join(i18nRoot, 'types.ts'), join(sandbox, 'types.js'));
    const requireFromSandbox = createRequire(join(sandbox, 'noop.js'));
    return requireFromSandbox(join(sandbox, 'phrases', 'catalog.js'));
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

const { PHRASE_CATALOG, PHRASE_TEMPLATES } = loadPhrases();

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
