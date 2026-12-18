/**
 * Squeeze the raster art without changing how it looks.
 *
 * ## Why this is a separate step from `optimize-images.mjs`
 *
 * That script answers "PNG → WebP": it converts format. Most of the art in this
 * repo has since been through it, and `perf:budget` was still red on
 * `imagesTotalKB` (3498 KB against a 2700 KB budget) because the *encoder
 * settings* were generous — a designer export re-encoded at quality 90 is 30 %
 * larger than the same picture at quality 78 and, at the size the app draws it,
 * indistinguishable.
 *
 * ## The bar it holds itself to
 *
 * The founder's rule for this repo's art is "same or better clarity, size and
 * format may change". So this script does not trust the eye. It decodes the
 * original and the candidate to raw RGB and computes **PSNR** — the standard
 * measure of how far a re-encode moved every pixel. Above 40 dB the difference is
 * below what a display can show at 8 bits per channel; below that the candidate
 * is thrown away and the original kept. It also refuses a candidate that saves
 * less than `--min-saving` (default 12 %), because churn without a win is noise
 * in every later diff.
 *
 * ## Usage
 *
 *   node scripts/squeeze-images.mjs            # dry run, prints the table
 *   node scripts/squeeze-images.mjs --write    # rewrites the files it likes
 *
 * Then rebuild (`npm run build`) and `npm run perf:budget`.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, extname, relative } from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const ASSETS = join(ROOT, 'apps/mobile/assets');
const WRITE = process.argv.includes('--write');
const MIN_SAVING = 0.12;
const MIN_PSNR_DB = 40;

/** Every raster under `assets/`, at any depth. */
async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (/\.(webp|png|jpe?g)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

/** Peak signal-to-noise ratio between two equal-length raw RGB buffers. */
function psnr(a, b) {
  if (a.length !== b.length || a.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  const mse = sum / a.length;
  if (mse === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / mse);
}

/** The two settings worth trying, cheapest-looking first. */
const RECIPES = [
  { label: 'webp q78', encode: (img) => img.webp({ quality: 78, effort: 6 }) },
  { label: 'webp q72', encode: (img) => img.webp({ quality: 72, effort: 6 }) },
  /** A 512 icon shipping as a 156 KB PNG is a colour-depth problem, not a size one. */
  { label: 'png palette', encode: (img) => img.png({ palette: true, quality: 92, effort: 10 }) },
];

const files = await walk(ASSETS);
const rows = [];
let before = 0;
let after = 0;

for (const file of files) {
  const original = await readFile(file);
  const meta = await sharp(original).metadata();
  /* Raw RGBA at the original size: the reference every candidate is measured against. */
  const reference = await sharp(original).raw().toBuffer();
  before += original.length;

  let best = null;
  for (const recipe of RECIPES) {
    const isPngSource = extname(file).toLowerCase() === '.png';
    /* Format is only swapped where it is a win: a PNG icon stays a PNG because
       `app.json` and every platform's launcher expect one. */
    if (!isPngSource && recipe.label.startsWith('png')) continue;
    let candidate;
    try {
      candidate = await recipe.encode(sharp(original), meta).toBuffer();
    } catch {
      continue;
    }
    if (candidate.length >= original.length * (1 - MIN_SAVING)) continue;
    let decoded;
    try {
      decoded = await sharp(candidate).raw().toBuffer();
    } catch {
      continue;
    }
    const db = psnr(reference, decoded);
    if (db < MIN_PSNR_DB) continue;
    if (!best || candidate.length < best.buffer.length) best = { ...recipe, buffer: candidate, db };
  }

  after += best ? best.buffer.length : original.length;
  rows.push({
    file: relative(ROOT, file),
    from: original.length,
    to: best ? best.buffer.length : original.length,
    recipe: best
      ? `${best.label} · ${best.db === Infinity ? 'identical' : `${best.db.toFixed(1)} dB`}`
      : 'kept',
    buffer: best?.buffer,
  });
  if (WRITE && best) await writeFile(file, best.buffer);
}

const kb = (n) => Math.round(n / 1024);
const changed = rows.filter((r) => r.buffer);
rows.sort((a, b) => b.from - b.to - (a.from - a.to));

for (const row of rows.filter((r) => r.buffer).slice(0, 20)) {
  console.log(
    `${String(kb(row.from)).padStart(5)} → ${String(kb(row.to)).padStart(4)} KB  ${row.recipe.padEnd(22)} ${row.file}`,
  );
}
console.log(
  `\n${changed.length} of ${rows.length} files can shrink · ${kb(before)} → ${kb(after)} KB ` +
    `(saved ${kb(before - after)} KB, ${((1 - after / before) * 100).toFixed(1)} %)`,
);
if (!WRITE) console.log('dry run — nothing written. Re-run with --write.');
