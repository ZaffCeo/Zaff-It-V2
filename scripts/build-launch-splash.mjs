#!/usr/bin/env node
/**
 * Turns the founder's splash artwork into the one file the app ships.
 *
 * ## What it does, and why it is a script
 *
 * The artwork (`New splash screen`, 1530×2720) arrived as a 4.3 MB PNG with the
 * progress bar and the word "Loading…" **painted into it**. A painted bar cannot
 * move, cannot say the loading label in Hindi, and cannot finish — so it has to
 * come out of the picture and be drawn by the app instead.
 *
 * Removing it by hand in an image editor is a step nobody can repeat, and the
 * asset would silently drift from the design the next time the art is re-shot.
 * So the removal is three measured rectangles filled with the artwork's own
 * background, and the measurements live here, next to the code that uses them:
 *
 * | element            | y range (of 2720) | x range (of 1530) |
 * | ------------------ | ----------------- | ----------------- |
 * | progress bar       | 2452–2516         | 522–1008          |
 * | "Loading…" word    | 2528–2592         | 640–890           |
 *
 * The fill is not one flat colour: the cream ground carries a faint paper
 * gradient, so a single sampled RGB per row left a visible rectangular ghost at
 * both edges. Each erased row instead takes the ground colour just *outside* the
 * rectangle on the left and just outside it on the right, and interpolates
 * between the two — the horizontal gradient runs straight through the patch.
 *
 * ## Resolution
 *
 * 1530×2720 is ~3.9× a 390 dp phone and ~3.6× a 430 dp one, which is more pixels
 * than any phone can show and 4× the bytes decode cost at boot — the worst place
 * in the app to spend them. The output is capped at 1290 px wide (3.3× on a
 * 390 dp phone, still above 3× so it is "HD+" at every density we ship) and
 * encoded as WebP: smooth vector-ish artwork survives WebP far better than PNG
 * at a fraction of the size.
 *
 * Usage:
 *   node scripts/build-launch-splash.mjs [source.png]
 * The source defaults to the Drive download (`google_drive/New splash screen`).
 * Requires `sharp` (already a devDependency for `optimize-images`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = process.argv[2] ?? path.join(ROOT, 'google_drive', 'New splash screen');
const OUT_DIR = path.join(ROOT, 'apps', 'mobile', 'assets');
const OUT = path.join(OUT_DIR, 'splash-art.webp');

/** Source dimensions the rectangles below are measured in. */
const DESIGN = { width: 1530, height: 2720 };
/** Long edge cap. See "Resolution" above. */
const TARGET_WIDTH = 1290;

/** Rectangles to paint out, in design pixels. */
const ERASE = [
  { name: 'progress bar', x: 512, y: 2444, width: 506, height: 80 },
  { name: 'loading label', x: 632, y: 2524, width: 266, height: 74 },
];

/** Width of the untouched strip averaged on each side of a patch, in design px. */
const ANCHOR = 10;

/**
 * Mean colour of one horizontal strip of one row, clamped to the image. Used as
 * the anchor either side of a patch, so the interpolation never samples the
 * pixels it is about to overwrite.
 */
function averageRow(data, channels, width, y, fromX, toX) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let x = Math.max(0, fromX); x <= Math.min(width - 1, toX); x += 1) {
    const i = (y * width + x) * channels;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n += 1;
  }
  return n === 0 ? [0, 0, 0] : [r / n, g / n, b / n];
}

async function main() {
  if (!fs.existsSync(SOURCE)) {
    console.error(`[build-launch-splash] artwork not found: ${SOURCE}`);
    console.error('Pass the PNG path as the first argument (Drive: "New splash screen").');
    process.exit(1);
  }

  const meta = await sharp(SOURCE).metadata();
  if (meta.width !== DESIGN.width || meta.height !== DESIGN.height) {
    console.error(
      `[build-launch-splash] artwork is ${meta.width}×${meta.height}; the erase rectangles ` +
        `are measured for ${DESIGN.width}×${DESIGN.height}. Re-measure them before shipping.`,
    );
    process.exit(1);
  }

  const { data, info } = await sharp(SOURCE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const pixel = (x, y) => (y * width + x) * channels;

  for (const rect of ERASE) {
    const y1 = Math.min(height, rect.y + rect.height);
    const x1 = Math.min(width, rect.x + rect.width);
    for (let y = rect.y; y < y1; y += 1) {
      const left = averageRow(data, channels, width, y, rect.x - ANCHOR, rect.x - 1);
      const right = averageRow(data, channels, width, y, x1 + 1, x1 + ANCHOR);
      const span = Math.max(1, x1 - rect.x);
      for (let x = rect.x; x < x1; x += 1) {
        const t = (x - rect.x) / span;
        const i = pixel(x, y);
        data[i] = Math.round(left[0] + (right[0] - left[0]) * t);
        data[i + 1] = Math.round(left[1] + (right[1] - left[1]) * t);
        data[i + 2] = Math.round(left[2] + (right[2] - left[2]) * t);
      }
    }
    console.log(`[build-launch-splash] erased ${rect.name}`);
  }

  const cleaned = sharp(data, { raw: { width, height, channels } });
  await fs.promises.mkdir(OUT_DIR, { recursive: true });

  const outMeta = await cleaned
    .clone()
    .resize({ width: TARGET_WIDTH, kernel: 'lanczos3' })
    .webp({ quality: 82, effort: 6, smartSubsample: true })
    .toFile(OUT);

  const kb = (outMeta.size / 1024).toFixed(0);
  console.log(
    `[build-launch-splash] ${path.relative(ROOT, OUT)}  ${outMeta.width}×${outMeta.height}  ${kb} KB`,
  );
}

main().catch((error) => {
  console.error('[build-launch-splash] failed:', error);
  process.exit(1);
});
