/**
 * Image pipeline — the bytes that were on the wire before this ran.
 *
 * ## Why
 *
 * The exported web app shipped 132 raster images totalling **4.0 MB**, and the
 * first screen alone pulled **1.8 MB** of it. Every one of those files was PNG or
 * JPEG, which is what the design tool exports and what Metro copies verbatim —
 * there was no step between "designer exported a 256×256 PNG" and "customer on 4G
 * downloads 80 KB of it".
 *
 * WebP is 60–80 % smaller than PNG for the same photograph at the same pixel
 * size, and 25–35 % smaller than JPEG. It is supported by every browser this app
 * can run in (Chrome 32+, Safari 14+, Firefox 65+) and by React Native on Android
 * and iOS 14+.
 *
 * ## What it does
 *
 * For each raster in `apps/mobile/assets/**` it writes a sibling `.webp` and
 * keeps the original. Nothing is deleted: `app.json` points at the same PNGs for
 * native icons, and a designer's export stays the source of truth. Metro only
 * bundles what a `require()` names, so an unreferenced original costs the repo a
 * few hundred KB and the customer nothing.
 *
 * A sibling is only written when it is at least `--min-saving` (default 20 %)
 * smaller, so flat-colour art that PNG already compresses well is left alone.
 *
 * ## Usage
 *
 *   node scripts/optimize-images.mjs            # dry run, prints the table
 *   node scripts/optimize-images.mjs --write    # writes the .webp siblings
 *
 * After writing, point `require()` at the `.webp` for each converted file (the
 * script prints which ones), then rebuild: `npm run build:web`.
 *
 * This is a build-time tool, not a runtime dependency — `sharp` is a devDependency
 * of the workspace root.
 */
import { readdir, stat, writeFile } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..', 'apps', 'mobile', 'assets');
const WRITE = process.argv.includes('--write');
const MIN_SAVING = Number(
  (process.argv.find((a) => a.startsWith('--min-saving=')) ?? '--min-saving=0.2').split('=')[1],
);
const MIN_BYTES = 8 * 1024; // below this the win is not worth a new file
/**
 * Never converted: Expo reads these by path from `app.json` / `eas.json` for the
 * native app icon and splash, and a build that cannot find them fails at prebuild
 * time — a failure that has nothing to do with the web bundle this script exists
 * to shrink.
 */
const SKIP = new Set(['icon.png', 'adaptive-icon.png', 'favicon.png', 'splash-icon.png']);
const RASTER = new Set(['.png', '.jpg', '.jpeg']);

/**
 * Quality is per-kind, not global: a photograph tolerates 78, a logo with sharp
 * edges does not, and art with alpha needs its alpha channel left alone.
 */
async function encode(file) {
  const image = sharp(file, { failOn: 'none' });
  const meta = await image.metadata();
  const hasAlpha = Boolean(meta.hasAlpha);
  return image
    .webp({
      quality: hasAlpha ? 86 : 78,
      alphaQuality: 100,
      effort: 6,
      smartSubsample: true,
    })
    .toBuffer();
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (RASTER.has(extname(entry.name).toLowerCase())) out.push(p);
  }
  return out;
}

const files = (await walk(ROOT)).sort();
const rows = [];
for (const file of files) {
  if (SKIP.has(basename(file))) continue;
  const { size } = await stat(file);
  if (size < MIN_BYTES) continue;
  const out = `${file.slice(0, -extname(file).length)}.webp`;
  let encoded;
  try {
    encoded = await encode(file);
  } catch (err) {
    rows.push({ file, before: size, after: 0, skipped: `decode failed: ${err.message}` });
    continue;
  }
  const saving = 1 - encoded.length / size;
  const exists = await stat(out).then(
    () => true,
    () => false,
  );
  if (exists) {
    rows.push({ file, before: size, after: encoded.length, skipped: 'webp already exists' });
    continue;
  }
  if (saving < MIN_SAVING) {
    rows.push({
      file,
      before: size,
      after: encoded.length,
      skipped: `only ${Math.round(saving * 100)}%`,
    });
    continue;
  }
  if (WRITE) await writeFile(out, encoded);
  rows.push({ file, before: size, after: encoded.length, written: WRITE });
}

let before = 0;
let after = 0;
for (const r of rows) {
  before += r.before;
  after += r.after || r.before;
  const rel = r.file.replace(ROOT, 'assets');
  const pct = r.after ? Math.round((1 - r.after / r.before) * 100) : 0;
  const tag = r.skipped ? `skip (${r.skipped})` : r.written ? 'written' : 'would write';
  console.log(
    `${(r.before / 1024).toFixed(0).padStart(5)} KB → ${((r.after || r.before) / 1024).toFixed(0).padStart(4)} KB ${String(pct).padStart(3)}% ${tag.padEnd(22)} ${rel}`,
  );
}
console.log(
  `\n${rows.length} rasters · ${(before / 1024 / 1024).toFixed(2)} MB → ${(after / 1024 / 1024).toFixed(2)} MB`,
);
if (!WRITE) console.log('dry run — pass --write to create the .webp siblings');
