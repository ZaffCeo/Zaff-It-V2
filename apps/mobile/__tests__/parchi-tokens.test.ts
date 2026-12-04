/**
 * Pins the parchi list-splitting rules.
 *
 * The splitting rules live in `parchiTokens.ts` — no imports, no React — so
 * they can be exercised directly. Every rule below is load-bearing:
 *
 *  - a list pasted from WhatsApp arrives newline-separated, but people also use
 *    commas and semicolons in the same message;
 *  - one-character tokens are noise (a stray "2" or "-") and resolve to nothing;
 *  - the RPC is called once per line, so the count must be bounded.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SRC = join(import.meta.dirname, '..', 'src', 'features', 'home', 'parchiTokens.ts');

const tmp = mkdtempSync(join(tmpdir(), 'parchi-'));
const outfile = join(tmp, 'parchiTokens.mjs');
await build({
  entryPoints: [SRC],
  outfile,
  format: 'esm',
  platform: 'neutral',
  logLevel: 'silent',
});

const { splitParchiTokens, PARCHI_MAX_ITEMS } = (await import(pathToFileURL(outfile).href)) as {
  splitParchiTokens: (raw: string) => string[];
  PARCHI_MAX_ITEMS: number;
};

test('parchi: newline-separated list becomes one token per line', () => {
  assert.deepEqual(splitParchiTokens('doodh\natta\nchawal'), ['doodh', 'atta', 'chawal']);
});

test('parchi: commas and semicolons split as well as newlines', () => {
  assert.deepEqual(splitParchiTokens('doodh, atta; chawal\ncheeni'), [
    'doodh',
    'atta',
    'chawal',
    'cheeni',
  ]);
});

test('parchi: surrounding whitespace is trimmed from each line', () => {
  assert.deepEqual(splitParchiTokens('  doodh  \n\t atta \t'), ['doodh', 'atta']);
});

test('parchi: one-character noise is dropped', () => {
  // A stray "2" or "-" would otherwise become an RPC call that cannot match.
  assert.deepEqual(splitParchiTokens('2\n-\na\n\ndoodh'), ['doodh']);
});

test('parchi: empty input produces no tokens', () => {
  assert.deepEqual(splitParchiTokens(''), []);
  assert.deepEqual(splitParchiTokens('   \n\n , ; '), []);
});

test('parchi: the line count is capped at PARCHI_MAX_ITEMS', () => {
  const many = Array.from({ length: 40 }, (_, i) => `item${i}`).join('\n');
  const tokens = splitParchiTokens(many);
  assert.equal(tokens.length, PARCHI_MAX_ITEMS);
  // The cap keeps the first lines, not the last: a person lists what matters
  // first, and silently resolving the tail instead would be surprising.
  assert.equal(tokens[0], 'item0');
  assert.equal(tokens[PARCHI_MAX_ITEMS - 1], `item${PARCHI_MAX_ITEMS - 1}`);
});

test('parchi: two-character tokens are kept (the minimum is inclusive)', () => {
  assert.deepEqual(splitParchiTokens('al\nki'), ['al', 'ki']);
});

test('parchi: a realistic WhatsApp paste parses cleanly', () => {
  const paste = `Shopping list:
Doodh 2 packet
Atta 5kg, Chawal 1kg
;-)
Surf excel`;
  // "Shopping list:" and ":-)" survive the length filter — that is correct:
  // they are plausible lookups that simply will not match, and the screen
  // reports unmatched lines honestly rather than guessing.
  const tokens = splitParchiTokens(paste);
  assert.ok(tokens.includes('Doodh 2 packet'));
  assert.ok(tokens.includes('Atta 5kg'));
  assert.ok(tokens.includes('Surf excel'));
});
