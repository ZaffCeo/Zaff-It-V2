#!/usr/bin/env node
/**
 * whiten-tile-plates — make the artwork's baked plate match the card it sits on.
 *
 * Every file in `assets/categories` was exported with its own warm-cream plate
 * baked in (dominant colour F8F0E8 at alpha 255) plus a soft drop shadow. The
 * category card's surface is white, so each tile rendered as a card inside a card:
 * a white hairline frame, then a slightly darker cream rectangle, then the art.
 * The 2026-12-23 audit called it "a collage", which is what a step between two
 * near-whites reads as at 100 dp.
 *
 * This maps the plate to pure white and leaves everything else — including the
 * shadow, which is what makes the art look placed rather than pasted — untouched.
 * The product's own whites are already white, so they survive the same rule.
 *
 * Run: node scripts/catalogue/whiten-tile-plates.mjs [--check]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '../..');
const DIR = resolve(ROOT, 'apps/mobile/assets/categories');
const check = process.argv.includes('--check');

/**
 * The plate is F8F0E8 — warm, so red runs 14-20 above blue. Pure white (r-b = 0) is
 * excluded on purpose: it is what this script writes, and matching it would make a
 * second run erase the drop shadow one pass at a time.
 */
const isPlate = (r, g, b) => r >= 240 && g >= 232 && r - b >= 10 && r - b <= 28;

let changedFiles = 0;
let changedPixels = 0;

for (const file of readdirSync(DIR)
  .filter((f) => f.endsWith('.webp'))
  .sort()) {
  const path = resolve(DIR, file);
  const { data, info } = await sharp(path)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let touched = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] < 250) continue;
    if (!isPlate(data[i], data[i + 1], data[i + 2])) continue;
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    touched += 1;
  }
  /*
   * Idempotent by area: a real plate is most of the frame (43% on these files).
   * What survives a whitened file is compression fringing around edges — 2% — and
   * rewriting for that would nibble the drop shadow away one run at a time.
   */
  if (touched < info.width * info.height * 0.1) continue;
  changedFiles += 1;
  changedPixels += touched;
  if (check) continue;
  const out = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer();
  writeFileSync(path, out);
}

const share = changedPixels === 0 ? '0' : (changedPixels / 4096).toFixed(1);
console.log(
  `whiten-tile-plates: ${changedFiles} file(s), ${changedPixels} pixel(s) (${share}%)${check ? ' — check only' : ''}`,
);
if (changedFiles === 0) console.log('whiten-tile-plates: already whitened, nothing to do');
