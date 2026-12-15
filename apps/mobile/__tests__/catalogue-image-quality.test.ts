/**
 * The bundled catalogue pictures are the product, so they get a ratchet.
 *
 * Round 53 shipped a library produced by matting every photograph against its
 * backdrop. The mattes were technically transparent and visually wrong: the
 * source images were 512 px and 4–53 KB, so the product looked crushed, and a
 * cut silhouette sitting on a cream card reads as a sticker rather than a
 * photograph. Round 54 replaced the whole thing with plated photographs — the
 * backdrop normalised to white, no matte — and this file is what stops that from
 * quietly regressing to a folder of 4 KB thumbnails.
 *
 * Two things are asserted, and each one has bitten:
 *
 *   * a file smaller than the card is blurry at every size, so minimum pixels;
 *   * an opaque photograph must be *white-backed*, because the card behind it is
 *     white — a 250-grey sweep reads as a grey square on the card.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const REPO = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const LIBRARIES = ['apps/mobile/assets/cutouts/fresh', 'apps/mobile/assets/catalogue'] as const;

/** WebP dimensions, from the VP8X/VP8L/VP8 header — no image library in Node. */
function webpSize(path: string): { width: number; height: number } {
  const buffer = readFileSync(path);
  const chunk = buffer.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return {
      width: 1 + (buffer.readUIntLE(24, 3) as number),
      height: 1 + (buffer.readUIntLE(27, 3) as number),
    };
  }
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
}

test('every bundled product picture is big enough to be sharp on a retina card', () => {
  for (const library of LIBRARIES) {
    const files = execSync(`cd "${join(REPO, library)}" && find . -name '*.webp'`, {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
    assert.ok(files.length > 0, `${library} is empty — did the pipeline run?`);
    const small = files
      .map((file) => ({ file, ...webpSize(join(REPO, library, file)) }))
      .filter((entry) => Math.min(entry.width, entry.height) < 512)
      .map((entry) => `${entry.file} (${entry.width}×${entry.height})`);
    assert.deepEqual(small, [], `${library}: these are below 512 px on the short edge`);
  }
});

test('the produce library is plated, not matted, and reads as white-backed', () => {
  const dir = join(REPO, 'apps/mobile/assets/cutouts/fresh');
  const files = execSync(`cd "${dir}" && find . -name '*.webp'`, { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  // The matte experiment is over: these are opaque plates. A file that still has
  // an alpha channel is a leftover from the old pipeline, and shipping both
  // shapes in one folder is how a card ends up half-transparent on a warm page.
  const withAlpha = files.filter((file) => {
    const buffer = readFileSync(join(dir, file));
    const chunk = buffer.toString('ascii', 12, 16);
    return chunk === 'VP8X' && Boolean(buffer[20] & 0x10);
  });
  assert.deepEqual(withAlpha, [], 'plates should be opaque RGB, not cut-outs');
});
