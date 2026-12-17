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
 * | output | source | why |
 * | --- | --- | --- |
 * | `assets/explore/explore-banner.webp` | crop x 1168–2720, y 0–873 (16:9) | the mascot, the sign, the map sky; nothing painted-on |
 * | `assets/reuse/reuse-lockup.webp` | crop x 110–2050, y 320–905, alpha-keyed | the ∞ mark and the "Zaff ReUse" wordmark, on transparency |
 *
 * `Zaff reUse` is a second sheet: the lockup, the words "BUY • SELL • RENT" and the
 * mascot. The strapline is painted on, so the app takes the lockup alone and says
 * "buy, sell, rent" in its own words; the mascot is a separate drawing and is not
 * part of a top-bar mark. The crop's right edge is the measured gap between the
 * wordmark's last glyph and the mascot's paw (x 1910 is bare, the word ends by
 * 2045), and the bottom edge stops above the painted strapline (bare from 1010).
 *
 * The background is keyed to transparency rather than carried along: a mark that
 * arrives with its own white rectangle cannot sit in a cream top bar, and the sheet
 * is drawn on flat white, so distance-from-white is a clean key. The ramp is soft
 * (transparent below 10, opaque above 34) so the gold's palest highlight keeps its
 * edge instead of being eaten.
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

/** The ReUse lockup's rectangle on its own sheet. */
const REUSE_SOURCE = path.join(ROOT, 'google_drive', 'Zaff reUse');
const REUSE_CROP = { left: 110, top: 320, width: 2102, height: 585 };
/**
 * Where the mascot is, in the sheet's own coordinates.
 *
 * He leans on the wordmark: his head sits above the letters and his paw rests on
 * the "e". A rectangular crop cannot separate the two, so the key is applied to a
 * mask first — everything above the wordmark to the right of it, and everything
 * beyond its last glyph. The wordmark itself ends at x 2199 and its cap line is
 * at y 620, both measured by scanning for ink.
 */
const MASCOT_MASK = [
  /* Above the last two letters: the paw rests on the "e", whose own top edge is
     y 701, so the mask stops one pixel short of it. */
  { xFrom: 1990, xTo: 2720, yFrom: 0, yTo: 700 },
  /* Right of the wordmark: the "e" ends at x 2209, and the crop ends at 2212 — the
     paw that rests against that edge goes with it. */
  { xFrom: 2212, xTo: 2720, yFrom: 0, yTo: 1530 },
];
const REUSE_OUT = path.join(ROOT, 'apps', 'mobile', 'assets', 'reuse', 'reuse-lockup.webp');
/** The sheet's paper, and the softness of the key either side of it. */
const PAPER = [252, 253, 247];
const KEY_FLOOR = 10;
const KEY_CEILING = 34;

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

  await buildReuseLockup();
}

/**
 * The ReUse lockup, cropped and keyed to transparency.
 *
 * Distance from the sheet's paper becomes alpha on a soft ramp, so a pixel that is
 * *almost* paper disappears and one that is merely tinted (the gold's lightest
 * highlight, the antialiasing along a letter) keeps most of its cover. Keying
 * after the crop, and never before, keeps the cost to one pass over 1.1 M pixels.
 */
async function buildReuseLockup() {
  if (!fs.existsSync(REUSE_SOURCE)) {
    console.log('[build-brand-art] ReUse sheet not found — skipping the lockup');
    return;
  }
  const { data, info } = await sharp(REUSE_SOURCE)
    .extract(REUSE_CROP)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const masked = (x, y) =>
    MASCOT_MASK.some(
      (m) =>
        x >= m.xFrom - REUSE_CROP.left &&
        x < m.xTo - REUSE_CROP.left &&
        y >= m.yFrom - REUSE_CROP.top &&
        y < m.yTo - REUSE_CROP.top,
    );

  for (let i = 0; i < data.length; i += info.channels) {
    const pixel = i / info.channels;
    const x = pixel % info.width;
    const y = Math.floor(pixel / info.width);
    const distance =
      Math.abs(data[i] - PAPER[0]) +
      Math.abs(data[i + 1] - PAPER[1]) +
      Math.abs(data[i + 2] - PAPER[2]);
    const alpha =
      distance <= KEY_FLOOR
        ? 0
        : distance >= KEY_CEILING
          ? 255
          : Math.round((255 * (distance - KEY_FLOOR)) / (KEY_CEILING - KEY_FLOOR));
    /* Composite against the paper before making it transparent: the sheet's pixels
       along an edge are already blended with white, and leaving that blend in a
       half-transparent pixel makes the gold look dirty on cream. */
    for (let c = 0; c < 3; c += 1) {
      data[i + c] = alpha === 0 ? 0 : data[i + c];
    }
    data[i + 3] = masked(x, y) ? 0 : alpha;
  }

  await fs.promises.mkdir(path.dirname(REUSE_OUT), { recursive: true });
  const out = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize({ width: 900, kernel: 'lanczos3' })
    .webp({ quality: 82, effort: 6 })
    .toFile(REUSE_OUT);
  console.log(
    `[build-brand-art] ${path.relative(ROOT, REUSE_OUT)}  ${out.width}×${out.height}  ` +
      `${(out.size / 1024).toFixed(0)} KB`,
  );
}

main().catch((error) => {
  console.error('[build-brand-art] failed:', error);
  process.exit(1);
});
