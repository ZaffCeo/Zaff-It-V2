#!/usr/bin/env node
/**
 * ZAFFMAP tiles: pick the region out of an OSM extract, plan the upload, and
 * (only when the keys exist) say exactly what would be uploaded.
 *
 * The map does not need this to work — `EXPO_PUBLIC_ZAFFMAP_TILE_URL` already
 * switches the app to whatever tile server we point it at, and it falls back to
 * the public OSM server when the value is missing or malformed. What this script
 * exists for is the *other* half: OSM's volunteer tile servers are not for
 * commercial use, so Makrana–Borawar has to be served from our own bucket, and
 * the maths for "which tiles is that box" is the part that silently goes wrong
 * (row order, TMS flip, one zoom off by one → a map with holes).
 *
 * ```text
 * node scripts/zaffmap-extract.mjs --bbox 26.955,74.615,27.095,74.80 \
 *   --minzoom 11 --maxzoom 16 --plan
 *
 * node scripts/zaffmap-extract.mjs --bbox … --mbtiles zaffmap.mbtiles --out out/tiles
 * node scripts/zaffmap-extract.mjs --bbox … --mbtiles zaffmap.mbtiles --out out/tiles --upload
 * ```
 *
 * `--plan` prints the tile count per zoom and the MBTiles coverage it would need;
 * it touches nothing. `--upload` needs R2 credentials (see `docs/LAUNCH_KEYS.md`)
 * and is refused, loudly, when they are missing — it never pretends to have
 * uploaded anything.
 *
 * MBTiles rows are TMS (row 0 = south); slippy maps are XYZ (y 0 = north). The
 * flip is done here, once, and asserted by the test.
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

/* `node:sqlite` is ESM-hostile through plain import in older runtimes */
const require = createRequire(import.meta.url);

/* ── Tile maths (pure) ───────────────────────────────────────────────────── */

/** Longitude/latitude → slippy tile at a zoom. */
export function lonLatToTile(lat, lng, zoom) {
  const n = 2 ** zoom;
  const clampedLat = Math.min(85.05112878, Math.max(-85.05112878, lat));
  const clampedLng = Math.min(180, Math.max(-180, lng));
  const x = Math.floor(((clampedLng + 180) / 360) * n);
  const rad = (clampedLat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  /* the north pole lands exactly on n, which is one past the last row */
  return { x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)) };
}

/** The inclusive tile rectangle covering a bbox at one zoom. */
export function tileRange(bbox, zoom) {
  const { minLat, minLng, maxLat, maxLng } = bbox;
  const topLeft = lonLatToTile(maxLat, minLng, zoom);
  const bottomRight = lonLatToTile(minLat, maxLng, zoom);
  return {
    zoom,
    minX: Math.min(topLeft.x, bottomRight.x),
    maxX: Math.max(topLeft.x, bottomRight.x),
    /* y grows southwards, so the top row is the smaller one */
    minY: Math.min(topLeft.y, bottomRight.y),
    maxY: Math.max(topLeft.y, bottomRight.y),
  };
}

/** Every zoom's range for a bbox, with the tile count of each. */
export function tileRanges(bbox, minZoom, maxZoom) {
  if (maxZoom < minZoom) throw new Error('maxZoom must be >= minZoom');
  const out = [];
  for (let zoom = minZoom; zoom <= maxZoom; zoom += 1) {
    const range = tileRange(bbox, zoom);
    const count = (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1);
    out.push({ ...range, count });
  }
  return out;
}

/** `{z}/{x}/{y}.png` — the path the tile URL template asks for. */
export function tilePath(zoom, x, y, extension = 'png') {
  return `${zoom}/${x}/${y}.${extension}`;
}

/** MBTiles stores rows TMS-style; slippy maps are XYZ. */
export function tmsToXyzRow(zoom, tileRow) {
  return 2 ** zoom - 1 - tileRow;
}

/** Parses `minLat,minLng,maxLat,maxLng` and refuses a box the wrong way round. */
export function parseBbox(raw) {
  const parts = String(raw ?? '')
    .split(',')
    .map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((p) => !Number.isFinite(p))) {
    throw new Error('--bbox wants minLat,minLng,maxLat,maxLng');
  }
  const [minLat, minLng, maxLat, maxLng] = parts;
  if (minLat >= maxLat || minLng >= maxLng) {
    throw new Error('--bbox is inside out: min must be south-west of max');
  }
  if (minLat < -85.05112878 || maxLat > 85.05112878 || minLng < -180 || maxLng > 180) {
    throw new Error('--bbox is outside the Web Mercator world');
  }
  return { minLat, minLng, maxLat, maxLng };
}

/* ── MBTiles read / write ────────────────────────────────────────────────── */

function openMbTiles(path) {
  /* node:sqlite is still experimental; the warning is noise in a CLI run. */
  const { DatabaseSync } = require('node:sqlite');
  if (!existsSync(path)) throw new Error(`no such MBTiles file: ${path}`);
  return new DatabaseSync(path, { readOnly: true });
}

function mbtilesMeta(db) {
  const rows = db.prepare('select name, value from metadata').all();
  return Object.fromEntries(rows.map((r) => [r.name, r.value]));
}

/**
 * Copies the requested tiles out of an MBTiles file into `{out}/{z}/{x}/{y}.png`.
 *
 * Returns the number of tiles written and the bytes on disk — the honest size of
 * what would ship. Missing tiles are counted, not skipped silently: a hole in
 * the extract is exactly what makes a neighbourhood render as gray squares.
 */
export function extractTiles({ mbtilesPath, bbox, minZoom, maxZoom, outDir }) {
  const db = openMbTiles(mbtilesPath);
  let written = 0;
  let missing = 0;
  let bytes = 0;
  const zooms = [];
  try {
    for (const range of tileRanges(bbox, minZoom, maxZoom)) {
      const stmt = db.prepare(
        'select tile_data from tiles where zoom_level = ? and tile_column = ? and tile_row = ?',
      );
      let zoomWritten = 0;
      for (let x = range.minX; x <= range.maxX; x += 1) {
        for (let y = range.minY; y <= range.maxY; y += 1) {
          const row = stmt.get(range.zoom, x, tmsToXyzRow(range.zoom, y));
          if (!row || !row.tile_data) {
            missing += 1;
            continue;
          }
          const target = join(outDir, tilePath(range.zoom, x, y));
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, Buffer.from(row.tile_data));
          written += 1;
          zoomWritten += 1;
          bytes += statSync(target).size;
        }
      }
      zooms.push({ zoom: range.zoom, planned: range.count, written: zoomWritten });
    }
  } finally {
    db.close();
  }
  return { written, missing, bytes, zooms };
}

/* ── CLI ─────────────────────────────────────────────────────────────────── */

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : true;
}

function main() {
  const bbox = parseBbox(arg('bbox'));
  const minZoom = Number(arg('minzoom', 11));
  const maxZoom = Number(arg('maxzoom', 16));
  const ranges = tileRanges(bbox, minZoom, maxZoom);
  const total = ranges.reduce((sum, r) => sum + r.count, 0);

  console.log(`bbox ${JSON.stringify(bbox)} · z${minZoom}–z${maxZoom}`);
  for (const r of ranges) {
    console.log(`  z${r.zoom}: ${r.count} tiles  x ${r.minX}…${r.maxX}  y ${r.minY}…${r.maxY}`);
  }
  console.log(`total: ${total} tiles (est. ${Math.round(total * 0.012)} MB at ~12 KB/tile)`);

  if (arg('plan')) return;

  const mbtilesPath = arg('mbtiles');
  const outDir = arg('out', 'out/zaffmap-tiles');
  if (!mbtilesPath) {
    throw new Error('--mbtiles <file> is required (or use --plan for the numbers only)');
  }
  const metaDb = openMbTiles(mbtilesPath);
  const meta = mbtilesMeta(metaDb);
  metaDb.close();
  console.log(`mbtiles: ${mbtilesPath} (format ${meta.format ?? 'unknown'})`);

  const result = extractTiles({ mbtilesPath, bbox, minZoom, maxZoom, outDir });
  for (const z of result.zooms) {
    console.log(`  z${z.zoom}: wrote ${z.written}/${z.planned}`);
  }
  console.log(
    `wrote ${result.written} tiles (${(result.bytes / 1024 / 1024).toFixed(2)} MB), ` +
      `missing ${result.missing}`,
  );

  if (result.missing > 0) {
    console.log(
      'missing tiles are holes in the extract: re-run tilemaker over the full bbox ' +
        'or lower --maxzoom before shipping this.',
    );
  }

  if (arg('upload')) planUpload(outDir, arg('bucket', 'zaffmap'));
}

/**
 * Upload needs Cloudflare credentials. When they are absent this prints the
 * command and stops — it never reports a success it did not have.
 */
function planUpload(outDir, bucket) {
  const hasKeys =
    Boolean(process.env.CLOUDFLARE_API_TOKEN) && Boolean(process.env.CLOUDFLARE_ACCOUNT_ID);
  const command = `npx wrangler r2 object put ${bucket}/{z}/{x}/{y}.png --file ${outDir}/{z}/{x}/{y}.png`;
  if (!hasKeys) {
    console.log(
      'R2 keys are not set (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID) — nothing uploaded.',
    );
    console.log(`when they exist: wrangler r2 bulk put from ${outDir} into ${bucket}`);
    console.log(`  ${command}`);
    process.exitCode = 1;
    return;
  }
  /* Bulk upload, one object per tile, keeping the {z}/{x}/{y}.png key layout. */
  execFileSync('npx', ['wrangler', 'r2', 'bulk', 'put', outDir, '--bucket', bucket, '--remote'], {
    stdio: 'inherit',
  });
  console.log(`uploaded ${outDir} → r2://${bucket}`);
  console.log(
    `set EXPO_PUBLIC_ZAFFMAP_TILE_URL to the bucket's public URL ending in /{z}/{x}/{y}.png`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(`zaffmap-extract: ${error.message}`);
    process.exitCode = 1;
  }
}
