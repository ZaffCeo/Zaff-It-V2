#!/usr/bin/env node
/**
 * Cuts the shippable pieces out of the founder's landscape brand sheets.
 *
 * ## Why these are crops and not the files themselves
 *
 * `Explore tab header` (2720×1530, Drive) is a *sheet*: an illustration, with a
 * white card printed over its bottom-left corner carrying the words "Explore Your
 * City", a subtitle and three chips. The words are painted into the pixels, so
 * shipping the sheet would put English on the Explore tab in all four languages —
 * and the three chips would be pictures of buttons that cannot be pressed.
 *
 * So the app ships the **illustration only**. The card is not cut out or patched:
 * the crop simply stops above it (the card's top edge is at y 873 of 1530) and to
 * the right of the sky it does not need, which lands on an exact 16:9 frame around
 * the mascot, the MAKRANA sign and the map overlay in the sky. The card's real
 * content is rendered by the app, in the customer's language, from the same
 * strings the screen already has.
 *
 * | output | source rectangle | why |
 * | --- | --- | --- |
 * | `assets/explore/explore-banner.webp` | x 1168–2720, y 0–873 (1552×873, 16:9) | the mascot, the sign, the map sky; nothing painted-on |
 *
 * Usage:
 *   node scripts/build-brand-art.mjs ["google_drive/Explore tab header"]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = process.argv[2] ?? path.join(ROOT, 'google_drive', 'Explore tab header');
const OUT_DIR = path.join(ROOT, 'apps', 'mobile', 'assets', 'explore');
const OUT = path.join(OUT_DIR, 'explore-banner.webp');

/** The sheet these rectangles are measured on. */
const SHEET = { width: 2720, height: 1530 };

/**
 * 16:9, ending exactly at the printed card's top edge.
 *
 * The card occupies x 146–1668, y 873–1409 (measured from the sheet by scanning
 * for its white fill). A 16:9 frame that clears it therefore has to end at y 873,
 * which fixes its width at 1552 — and puts its left edge at 1168, where the
 * illustration's own composition happens to give the mascot room to wave.
 */
const CROP = { left: 1168, top: 0, width: 1552, height: 873 };

/** 1080 px wide: 2.8× a 390 dp phone's banner, and ~160 KB smaller than 1552. */
const TARGET_WIDTH = 1080;

async function main() {
  if (!fs.existsSync(SOURCE)) {
    console.error(`[build-brand-art] sheet not found: ${SOURCE}`);
    console.error('Pass the PNG path as the first argument (Drive: "Explore tab header").');
    process.exit(1);
  }
  const meta = await sharp(SOURCE).metadata();
  if (meta.width !== SHEET.width || meta.height !== SHEET.height) {
    console.error(
      `[build-brand-art] sheet is ${meta.width}×${meta.height}; the crops are measured for ` +
        `${SHEET.width}×${SHEET.height}. Re-measure before shipping.`,
    );
    process.exit(1);
  }

  await fs.promises.mkdir(OUT_DIR, { recursive: true });
  const out = await sharp(SOURCE)
    .extract(CROP)
    .resize({ width: TARGET_WIDTH, kernel: 'lanczos3' })
    .webp({ quality: 80, effort: 6, smartSubsample: true })
    .toFile(OUT);

  console.log(
    `[build-brand-art] ${path.relative(ROOT, OUT)}  ${out.width}×${out.height}  ` +
      `${(out.size / 1024).toFixed(0)} KB`,
  );
}

main().catch((error) => {
  console.error('[build-brand-art] failed:', error);
  process.exit(1);
});
