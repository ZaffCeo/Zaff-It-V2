/**
 * The icon-font barrel must stay closed.
 *
 * ── THE BUG THIS PINS ───────────────────────────────────────────────────────
 * The app draws one icon family — Ionicons, 74 call sites. The web export shipped
 * nineteen:
 *
 *     AntDesign · Entypo · EvilIcons · Feather · FontAwesome ×5 · FontAwesome6 ×5
 *     Fontisto · Foundation · MaterialCommunityIcons · MaterialIcons · Octicons
 *     SimpleLineIcons · Zocial
 *
 * 3,971 KB of TrueType, of which 380 KB can ever be rendered. MaterialCommunityIcons
 * alone was 1,280 KB. That was 24.6% of a ~14.5 MB first load — on the phones this
 * product is for, several seconds of spinner for glyphs no screen draws.
 *
 * The cause is one character of syntax. `@expo/vector-icons` ships a barrel
 * (`build/Icons.js`) whose every entry does
 *
 *     import font from './vendor/…/Fonts/<Family>.ttf'
 *
 * Metro's web export follows all of them, and `sideEffects: false` does not save
 * you: the asset graph is built before tree-shaking decides what is dead.
 *
 *     import { Ionicons } from '@expo/vector-icons'          // 19 fonts
 *     import Ionicons      from '@expo/vector-icons/Ionicons' // 1 font
 *
 * Switching the import dropped the export from 3,971 KB to 384 KB of fonts and
 * 7,087 KB to 6,669 KB of JS — 4,002 KB, 26.9% of first load — with no code change
 * anywhere else. `scripts/verify-export.mjs` now budgets the bytes, but a budget
 * fails late (after a 90-second build); this fails in eight seconds and says why.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'apps/mobile/src'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));

test('nothing imports from the @expo/vector-icons barrel', () => {
  const offenders: string[] = [];
  for (const rel of sourceFiles()) {
    const src = readFileSync(join(root, rel), 'utf8');
    /* Match the module specifier exactly — `@expo/vector-icons/Ionicons` is fine,
     * `@expo/vector-icons` (with any quote or trailing space) is not. */
    if (/from\s+['"]@expo\/vector-icons['"]/.test(src)) offenders.push(rel);
  }
  assert.deepEqual(
    offenders,
    [],
    `these files import the barrel, which bundles all 19 icon-font families:\n  ${offenders.join('\n  ')}\n` +
      `Use: import Ionicons from '@expo/vector-icons/Ionicons';`,
  );
});

test('Ionicons is imported the deep way, as a default export', () => {
  const iconUsers = sourceFiles().filter((rel) =>
    /from\s+['"]@expo\/vector-icons\/Ionicons['"]/.test(readFileSync(join(root, rel), 'utf8')),
  );
  assert.ok(
    iconUsers.length >= 60,
    `expected the Ionicons import in >=60 files, found ${iconUsers.length}`,
  );
  for (const rel of iconUsers) {
    const src = readFileSync(join(root, rel), 'utf8');
    const deepImports = [
      ...src.matchAll(
        /import\s+(type\s+)?(\{[^}]*\}|\w+)\s+from\s+['"]@expo\/vector-icons\/Ionicons['"]/g,
      ),
    ];
    assert.ok(
      deepImports.length > 0,
      `${rel} matches the deep path but not the expected import form`,
    );
    for (const m of deepImports) {
      /* The deep module has a default export; a named import would be undefined
       * at runtime and render nothing — a silent blank icon, not an error. */
      assert.equal(
        m[2].startsWith('{'),
        false,
        `${rel} uses a named import from the deep path, which has only a default export`,
      );
    }
  }
});

test('the barrel is genuinely the cause: it references every font file', () => {
  /* Read the installed package. If a future version of @expo/vector-icons makes
   * the barrel lazy (per-family dynamic import), the deep-import rule stops being
   * necessary — but this assertion tells the next person that, instead of leaving
   * a rule nobody can explain. */
  const barrelPath = join(root, 'node_modules/@expo/vector-icons/build/Icons.js');
  let barrel: string;
  try {
    barrel = readFileSync(barrelPath, 'utf8');
  } catch {
    /* Not installed (CI runs without node_modules for this test? it does not —
     * but do not fail a source rule because of a missing dependency tree). */
    return;
  }
  /* The barrel is a re-export list — `export { default as Ionicons } from './Ionicons'` —
   * so every entry resolves to a module that imports its own .ttf. Count them: 19
   * families is what the export shipped, and the count is the thing to watch. */
  const entries = [...barrel.matchAll(/export \{ default as (\w+) \}/g)].map((m) => m[1]);
  const families = ['AntDesign', 'Entypo', 'MaterialCommunityIcons', 'Zocial', 'Ionicons'];
  for (const f of families) {
    assert.ok(entries.includes(f), `barrel no longer exports ${f}; re-check the font budget`);
  }
  assert.ok(
    entries.length >= 19,
    `barrel exports ${entries.length} families — if this dropped, the deep-import rule may be obsolete`,
  );
});

test('the export actually ships one font family', () => {
  /* Last line of defence, and the assertion a reader can act on: whatever the
   * source says, the committed bundle is what a phone downloads. */
  const dist = join(root, 'apps/mobile/dist');
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (full.endsWith('.ttf')) files.push(full);
    }
  };
  try {
    walk(dist);
  } catch {
    return; // dist not present (fresh clone before a build) — verify-export covers it
  }
  const names = files.map((f) => f.split('/').pop()?.split('.')[0] ?? '');
  assert.deepEqual(
    names,
    ['Ionicons'],
    `dist/ ships ${names.length} icon-font families (${names.join(', ')}); it must ship only Ionicons.\n` +
      `Run 'npm run build' — and if that does not fix it, an import went back to the barrel.`,
  );
  const kb = Math.round(files.reduce((n, f) => n + statSync(f).size, 0) / 1024);
  assert.ok(kb < 450, `dist/ fonts are ${kb} KB; Ionicons alone is ~384 KB`);
});
