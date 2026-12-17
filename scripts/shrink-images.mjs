#!/usr/bin/env node
/**
 * Sizes the raster art to the pixels it is actually drawn at.
 *
 * ## Why this exists
 *
 * `scripts/optimize-images.mjs` answered "PNG where WebP would do" and cut 4.0 MB to
 * about 1.6 MB. It could not answer the next question, which is what the export has
 * been failing on since: **a 720 × 720 file for a 60 dp thumb**. The slider's ring
 * alone was 165 KB for a control whose thumb never exceeds 96 dp — 4× more pixels than
 * even a 3× screen can show, in the largest image in the bundle.
 *
 * The budget said so on 2026-12-17 (`imagesTotalKB 3441 > 2700`, `imageMaxKB 169 > 160`)
 * and nothing had been shipped to fix it. This is that fix, done by resolution rather
 * than by dropping quality: an image is resized to the largest edge its *display* can
 * use, at 3× density, and re-encoded at a quality that is visually lossless on a phone.
 *
 * ## The caps, and why each number
 *
 * | what | cap (px) | why |
 * | --- | --- | --- |
 * | `assets/slider/*` | 288 | the thumb is at most 96 dp; 288 = 3× |
 * | `assets/banners/*`, `assets/explore/*` | 900 | full-width hero cards, 358 dp at 2.5× |
 * | `assets/*.webp` (mascots, festival art) | 720 | cards and sheets, never full-bleed |
 * | everything else | 512 | product photographs and cut-outs at ~150 dp (3.4×) |
 * | `splash-*` | untouched | these *are* full-screen; softening them is visible |
 *
 * ## The icons
 *
 * `public/icon-512.png` and `public/apple-touch-icon.png` were the same 1024 × 1024
 * PNG, 152 KB each, both declaring `sizes: 1024x1024` in the manifest while being named
 * 512. `docs/PERFORMANCE.md` has listed them as the two largest files in the export
 * since December. They are regenerated here at the sizes the platforms actually read —
 * 192 and 512 for the manifest, 180 for iOS — from the same master, so nothing is
 * redrawn.
 *
 * ## Usage
 *
 *   node scripts/shrink-images.mjs            # dry run: prints what would change
 *   node scripts/shrink-images.mjs --write    # rewrites the files in place
 *
 * The originals are the founder's art; every rewrite is a resize of the same pixels, so
 * re-running this after a new export is safe (a file already under its cap is skipped).
 */
import { readdir, stat, writeFile } from 'node:fs/promises';
import { join, relative, basename } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const ASSETS = join(ROOT, 'apps', 'mobile', 'assets');
const PUBLIC = join(ROOT, 'apps', 'mobile', 'public');
const WRITE = process.argv.includes('--write');

/** Largest edge each kind of art is allowed to keep, at 3× of its display size. */
const CAPS = [
  { match: /[\\/]slider[\\/]/, edge: 288 },
  { match: /[\\/](banners|explore)[\\/]/, edge: 900 },
  { match: /[\\/]assets[\\/][^\\/]+\.webp$/, edge: 720 },
  { match: /.*/, edge: 512 },
];

/**
 * Art that keeps its pixels: the splash screens are full-screen, the login background
 * is full-bleed behind a card, and `z-track` is stretched to the whole drag track on
 * narrow phones rather than sliced — resizing any of them is visible.
 */
const EXEMPT =
  /[\\/]splash-[^\\/]*\.webp$|[\\/]splash[\\/]|[\\/]login-palace-bg[^\\/]*\.webp$|[\\/]z-track\.webp$/;

/** Quality 86 is where a phone screenshot stops showing the difference at this size. */
const QUALITY = 86;
const MIN_SAVING = 0.08;

const kb = (bytes) => Math.round(bytes / 1024);

const walk = async (dir, out = []) => {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, out);
    else out.push(path);
  }
  return out;
};

const capFor = (path) => CAPS.find((c) => c.match.test(path)).edge;

const resizeOne = async (path) => {
  const before = (await stat(path)).size;
  const image = sharp(path);
  const { width, height } = await image.metadata();
  const edge = capFor(path);
  const longest = Math.max(width ?? 0, height ?? 0);
  if (longest <= edge) return null;

  const buffer = await image
    .resize({
      width: width >= height ? edge : undefined,
      height: height > width ? edge : undefined,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: QUALITY, method: 6 })
    .toBuffer();

  const saving = 1 - buffer.length / before;
  if (saving < MIN_SAVING) return null;
  if (WRITE) await writeFile(path, buffer);
  return { path, before, after: buffer.length, from: `${width}x${height}` };
};

/** The three platform icons, from the one 1024 master. */
const ICONS = [
  { source: 'icon-512.png', out: 'icon-512.png', size: 512 },
  { source: 'icon-512.png', out: 'icon-192.png', size: 192 },
  { source: 'icon-512.png', out: 'apple-touch-icon.png', size: 180 },
];

const shrinkIcons = async () => {
  const rows = [];
  for (const icon of ICONS) {
    const sourcePath = join(PUBLIC, icon.source);
    const outPath = join(PUBLIC, icon.out);
    let before = 0;
    try {
      before = (await stat(outPath)).size;
    } catch {
      /* absent: it will be created */
    }
    const buffer = await sharp(sourcePath)
      .resize(icon.size, icon.size, { fit: 'cover' })
      .png({ compressionLevel: 9, palette: true, quality: 96 })
      .toBuffer();
    if (before && buffer.length >= before) continue;
    if (WRITE) await writeFile(outPath, buffer);
    rows.push({ path: outPath, before, after: buffer.length, from: `${icon.size}x${icon.size}` });
  }
  return rows;
};

const main = async () => {
  const files = (await walk(ASSETS)).filter((f) => /\.webp$/i.test(f) && !EXEMPT.test(f));

  const rows = [];
  for (const file of files) {
    const row = await resizeOne(file);
    if (row) rows.push(row);
  }

  const icons = await shrinkIcons();

  const report = [...rows, ...icons].sort((a, b) => b.before - a.before);
  for (const row of report) {
    console.log(
      `${String(kb(row.before)).padStart(5)} KB -> ${String(kb(row.after)).padStart(4)} KB  ` +
        `${String(kb(row.before - row.after)).padStart(4)} KB saved  ${row.from.padEnd(10)} ` +
        relative(ROOT, row.path),
    );
  }

  const saved = report.reduce((sum, r) => sum + (r.before - r.after), 0);
  console.log(
    `\n${report.length} file(s), ${kb(saved)} KB saved` +
      (WRITE ? '' : ' — dry run; pass --write to apply'),
  );
};

await main();
