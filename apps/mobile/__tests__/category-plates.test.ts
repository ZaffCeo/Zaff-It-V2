/**
 * Category artwork must not carry its own plate.
 *
 * The 16 tiles in `assets/categories` were exported with a warm cream plate
 * (F8F0E8) and a drop shadow baked in. The card's own surface is white, so every
 * tile rendered as a frame inside a frame — visible in the 2026-12-23 Home
 * screenshot as a darker rectangle inside each card. `scripts/catalogue/
 * whiten-tile-plates.mjs` maps that plate to white; this test keeps a future
 * export from quietly bringing it back.
 *
 * The rule is the script's own: a warm near-white is a plate. Pure white is not,
 * which is what makes the check meaningful after the migration.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '../../..');
const DIR = join(ROOT, 'apps/mobile/assets/categories');

test('no category tile ships a baked cream plate', async () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.webp'));
  assert.ok(files.length >= 16, `expected the category set, found ${files.length} files`);

  const offenders: string[] = [];
  for (const file of files) {
    const { data, info } = await sharp(join(DIR, file))
      .resize(64, 64, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let plate = 0;
    let opaque = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i + 3] < 200) continue;
      opaque += 1;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r >= 240 && g >= 232 && r - b >= 10 && r - b <= 28) plate += 1;
    }
    /* The plate was 43% of the frame before the migration; a soft product edge can
     * contribute a couple of percent, so 10% separates the two cleanly. */
    const share = plate / Math.max(opaque, 1);
    if (share > 0.1) offenders.push(`${file}: ${(share * 100).toFixed(1)}% plate`);
  }

  assert.deepEqual(
    offenders,
    [],
    `these tiles still carry the baked plate — run: node scripts/catalogue/whiten-tile-plates.mjs`,
  );
});
