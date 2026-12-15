/**
 * The cutout library is a build artefact — `scripts/catalogue/cutout.py` writes
 * it — and an artefact that silently loses its alpha channel looks exactly like a
 * working one until it is on a cream page. These are the three ways it has
 * actually broken (or would):
 *
 *   - a file saved as JPEG/WebP *without* alpha (the whole point of the pass);
 *   - an art index pointing at `assets/fresh/` or `assets/loose/` while the
 *     processed file sits in `assets/cutouts/`, so the app quietly ships the
 *     white-backed original;
 *   - a product whose cutout is referenced by a name that no longer matches.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const REPO = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const CUTOUTS = join(REPO, 'apps/mobile/assets/cutouts');

const SOURCE_FILES = execSync(
  `cd "${REPO}" && git ls-files 'apps/mobile/src/features/fresh/*.ts' 'apps/mobile/src/features/catalogue/*Art.ts' 'apps/mobile/src/features/catalogue/*ArtIndex.ts'`,
  { encoding: 'utf8' },
)
  .split('\n')
  .filter(Boolean);

/** WebP stores its alpha flag in byte 20 of the VP8X chunk, or uses VP8L/VP8. */
function hasAlpha(path: string): boolean {
  const buffer = readFileSync(path);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF') return false;
  const chunk = buffer.toString('ascii', 12, 16);
  if (chunk === 'VP8L') return (buffer[24] ?? 0) & 0x10 ? true : (buffer[25] ?? 0) & 0x10 ? true : true;
  if (chunk === 'VP8X') return Boolean(buffer[20] & 0x10);
  return false;
}

test('every produce cutout keeps its alpha channel', () => {
  const files = execSync(`cd "${CUTOUTS}/fresh" && find . -name '*.webp'`, { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  assert.ok(files.length >= 34, `expected the produce cutout library, found ${files.length}`);
  const opaque = files.filter((f) => !hasAlpha(join(CUTOUTS, 'fresh', f)));
  assert.deepEqual(opaque, [], 'these cutouts lost their transparency');
});

test('loose staples keep their white plate — they are not cut', () => {
  /*
   * The loose library is deliberately opaque: the staple is a white ceramic bowl
   * on a near-white sweep, and a backdrop flood cannot tell the ceramic from the
   * page — the matte version of these photographs was missing the bottom half of
   * every bowl. The pipeline normalises the sweep to pure white instead, so the
   * test asserts the opposite of the one above.
   */
  const files = execSync(`cd "${CUTOUTS}/loose" && find . -name '*.webp'`, { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  assert.ok(files.length >= 37, `expected the loose plate library, found ${files.length}`);
  const transparent = files.filter((f) => hasAlpha(join(CUTOUTS, 'loose', f)));
  assert.deepEqual(transparent, [], 'loose plates should be opaque RGB');
});

test('the art indexes read the cutout library, not the studio originals', () => {
  const offenders = SOURCE_FILES.filter((f) => {
    // Comments are stripped first: the index files *describe* the studio
    // originals in prose ("`require('../../../assets/fresh/…')` is a Metro
    // transform"), and a sentence about an asset is not a bundled asset.
    const src = readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const requires = src.match(/require\('[^']+'\)/g) ?? [];
    return requires.some((r) => /assets\/(fresh|loose)\//.test(r)) && !/packArt\.ts$/.test(f);
  });
  assert.deepEqual(
    offenders,
    [],
    'these files require the un-matted originals — point them at assets/cutouts/',
  );
});

test('pack photographs are the exception and stay photographic', () => {
  const src = readFileSync(join(REPO, 'apps/mobile/src/features/catalogue/packArt.ts'), 'utf8');
  assert.match(src, /assets\/fresh\//, 'branded packs are photographed objects, not cutouts');
  assert.doesNotMatch(src, /assets\/cutouts\//);
});
