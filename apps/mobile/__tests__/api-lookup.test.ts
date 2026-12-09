/**
 * Pins the API lookup tool: the thing that keeps every other file honest.
 *
 * A tool that quietly stops finding things is worse than no tool, because the
 * failure mode is "the symbol does not exist" — which reads exactly like a true
 * negative. These tests make the tool's own correctness checkable:
 *
 *   1. it reads real token keys out of the real tokens file
 *   2. a nested path resolves, and a fake one fails loudly
 *   3. it finds declarations in installed packages (the pnpm symlink case that
 *      silently returned zero files in the first version)
 *   4. a missing package is reported as missing, never guessed at
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

// apps/mobile/__tests__/ → the repo root is three levels up.
const ROOT = join(import.meta.dirname, '..', '..', '..');
const TOOL = join(ROOT, 'scripts', 'api-lookup.mjs');

/** Run the tool, returning status and stdout/stderr rather than throwing. */
function run(args) {
  try {
    const stdout = execFileSync('node', [TOOL, ...args], { cwd: ROOT, encoding: 'utf8' });
    return { code: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      code: error.status ?? 1,
      stdout: String(error.stdout ?? ''),
      stderr: String(error.stderr ?? ''),
    };
  }
}

test('lists the real token keys, not a remembered list', () => {
  const { code, stdout } = run(['tokens', '--keys', 'TYPOGRAPHY']);
  assert.equal(code, 0);
  const keys = stdout.trim().split('\n');

  // The two keys that actually exist and were both guessed wrong in round 38.
  assert.ok(keys.includes('titleMd'), 'titleMd is the real headline token');
  assert.ok(keys.includes('captionMin'));

  // The one that does not exist, and cost a build cycle when written from memory.
  assert.equal(keys.includes('headlineSm'), false, 'headlineSm never existed');
});

test('a nested token path resolves to its value', () => {
  const { code, stdout } = run(['tokens', '--verify', 'TYPOGRAPHY.titleMd.fontSize']);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /^OK\s+TYPOGRAPHY\.titleMd\.fontSize = \d+/);
});

test('a token path that does not exist fails, and says so', () => {
  const { code, stderr } = run(['tokens', '--verify', 'SURFACE_CREAM.textMutedInk']);
  assert.equal(code, 1, 'a missing token must not exit 0');
  assert.match(stderr, /MISSING\s+SURFACE_CREAM\.textMutedInk/);
});

test('finds declarations inside an installed package', () => {
  /*
   * This is the pnpm-symlink regression: `node_modules/react-native` is a link
   * into .pnpm, so a naive readdir saw a link and reported zero files. Searching
   * a symbol that certainly exists in the React Native typings is the cheapest
   * way to prove the walk still follows links.
   */
  const { code, stdout } = run(['react-native', 'ViewProps']);
  assert.equal(code, 0, 'react-native declarations should be searchable');
  assert.match(stdout, /node_modules\/react-native/);
});

test('a package with TypeScript sources but no .d.ts is still searchable', () => {
  // flash-list v2 ships .ts sources rather than declarations; the first version
  // of the tool reported it as empty for exactly that reason.
  const { code, stdout } = run(['@shopify/flash-list', 'renderItem']);
  assert.equal(code, 0, 'flash-list should be searchable despite shipping .ts');
  assert.match(stdout, /flash-list/);
});

test('an uninstalled package is reported as missing, never guessed', () => {
  const { code, stderr } = run(['definitely-not-a-package-zaff', 'anything']);
  assert.equal(code, 2, 'must be distinguishable from "symbol not found"');
  assert.match(stderr, /is not installed/);
});

test('help text documents the four forms actually implemented', () => {
  const { code, stdout } = run(['--help']);
  assert.equal(code, 0);
  assert.match(stdout, /--packages/);
  assert.match(stdout, /--verify/);
  assert.match(stdout, /--keys/);
});

test('a runtime-assembled group refuses to look empty', () => {
  /*
   * `BRAND_COLORS` is `{ ...DERIVED }`. A text reader can see no keys, and the
   * first version of the tool printed an empty list for it — which reads exactly
   * like "these tokens do not exist". That is the one failure mode a lookup tool
   * may not have, so it now says why it cannot answer and how to answer instead.
   */
  const { code, stderr } = run(['tokens', 'BRAND_COLORS']);
  assert.equal(code, 1, 'must not exit 0 with no output');
  assert.match(stderr, /assembled at runtime/);
  assert.match(stderr, /spreads \.\.\.DERIVED/);
});

test('searches build/ — packages ship their published types there', () => {
  /*
   * The worst bug this tool had, and the least visible. `build/` was in the
   * skip list, so expo-image — whose entire published type surface lives in
   * `build/*.d.ts` — reported "no declaration mentions contentFit". `contentFit`
   * appears seven times in that package, and the prop is used in this app.
   *
   * A false negative is worse than a crash here: it reads as proof that the API
   * does not exist, which is precisely the wrong conclusion to hand a model that
   * was already unsure.
   */
  const { code, stdout } = run(['expo-image', 'contentFit']);
  assert.equal(code, 0, 'expo-image types live in build/ and must be searched');
  assert.match(stdout, /contentFit/);
});
