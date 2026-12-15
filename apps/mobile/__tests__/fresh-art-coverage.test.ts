/**
 * Every matched fresh label must have a photograph — and every photograph must be
 * reachable.
 *
 * `freshArtIndex` decides *which* photo a product deserves; `freshArt` holds the
 * `require()` lines. The two are edited by hand, in different files, and the file
 * header of `freshArt.ts` already names the failure mode:
 *
 *   "a word with no source matches and then shows nothing, and a source with no
 *    word is dead weight in the bundle"
 *
 * The founder said the vegetable images "never get used". Matching was fine; the
 * table and the vocabulary had simply drifted apart. This test makes that drift
 * fail loudly instead of quietly showing an emoji.
 *
 * `freshArt.ts` cannot be imported here — it calls `require()` on binary assets,
 * which only Metro can resolve — so its `SOURCES` keys are read as text.
 */

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { FRESH_VOCABULARY } from '../src/features/fresh/freshArtIndex.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const SOURCES_FILE = join(APP, 'src/features/fresh/freshArt.ts');
const ASSETS_DIR = join(APP, 'assets/cutouts/fresh');

const sourceText = readFileSync(SOURCES_FILE, 'utf8');

/** The image keys `SOURCES` actually provides. */
const providedKeys = new Set(
  [...sourceText.matchAll(/^\s*'?([A-Za-z0-9_]+)'?\s*:/gm)]
    .map((m) => m[1])
    .filter((key) => key.startsWith('fresh')),
);

/** Every label the vocabulary can produce. */
const wantedKeys = new Set(Object.values(FRESH_VOCABULARY).map((entry) => entry.labelKey));

test('the vocabulary and the source table agree', () => {
  assert.ok(providedKeys.size > 0, 'no image keys found — did SOURCES change shape?');
  assert.ok(wantedKeys.size > 0, 'no vocabulary labels found');
});

/*
 * Known gap, listed rather than hidden.
 *
 * These nine names are in the vocabulary but have no photograph in the bundle, so
 * a shopper who searches for them gets an emoji on a tile that is otherwise
 * image-first. Listing them keeps the sheet honest: the test fails if a *new*
 * label appears without art, and each entry must be deleted as its photo lands —
 * the list can only ever shrink.
 */
const AWAITING_ART = new Set([
  'freshAmla',
  'freshChikoo',
  'freshCoconut',
  'freshCustardApple',
  'freshGuarPhali',
  'freshKachri',
  'freshPear',
  'freshSangri',
  'freshSweetLime',
]);

test('every matched label has a photograph behind it, except the listed gaps', () => {
  const missing = [...wantedKeys]
    .filter((key) => !providedKeys.has(key) && !AWAITING_ART.has(key))
    .sort();
  assert.deepEqual(
    missing,
    [],
    `these products match a photo that does not exist, so they render as an emoji: ${missing.join(', ')}`,
  );
});

test('the waiting list only shrinks', () => {
  const resolved = [...AWAITING_ART].filter((key) => providedKeys.has(key)).sort();
  assert.deepEqual(
    resolved,
    [],
    `art now exists for ${resolved.join(', ')} — delete those entries`,
  );
  const unknown = [...AWAITING_ART].filter((key) => !wantedKeys.has(key)).sort();
  assert.deepEqual(unknown, [], `${unknown.join(', ')} is not in the vocabulary any more`);
});

test('every bundled photograph is reachable from the vocabulary', () => {
  const unreachable = [...providedKeys].filter((key) => !wantedKeys.has(key)).sort();
  assert.deepEqual(
    unreachable,
    [],
    `these images ship in the bundle but no product name can ever select them: ${unreachable.join(', ')}`,
  );
});

test('every file in assets/cutouts/fresh is referenced somewhere', () => {
  /*
   * The folder holds both catalogue photographs and grocery pack art, and pack art
   * is required from `packArt.ts`. So the search is across all of `src`, not just
   * this one table — the question is whether the file reaches the bundle at all.
   */
  const files = execSync(`ls "${ASSETS_DIR}"`, { encoding: 'utf8' })
    .split('\n')
    .filter((name) => name.trim().length > 0);
  const referenced = execSync(`grep -rl "assets/cutouts/fresh/" "${APP}/src" || true`, {
    encoding: 'utf8',
  });
  const text = referenced
    .split('\n')
    .filter(Boolean)
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  const orphaned = files.filter((name) => !text.includes(name));
  assert.deepEqual(orphaned, [], `unused files in assets/cutouts/fresh: ${orphaned.join(', ')}`);
});
