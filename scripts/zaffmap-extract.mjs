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
 * it touches nothing.
 *
 * `--upload` PUTs every tile to R2 over its S3 API (SigV4, no wrangler) using
 * `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_ENDPOINT`, then verifies the
 * result unless told not to. `--verify --tile-url https://…/{z}/{x}/{y}.png`
 * checks an already-uploaded bucket on its own — no keys, no upload — and exits
 * non-zero when a sample tile is missing, is not a PNG, or is served with the
 * wrong content-type. Neither mode ever reports a success it did not measure.
 *
 * MBTiles rows are TMS (row 0 = south); slippy maps are XYZ (y 0 = north). The
 * flip is done here, once, and asserted by the test.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { putTile, r2Request } from './lib/r2-s3.mjs';
import { sampleTiles, verifyTiles } from './lib/tiles-verify.mjs';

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

/* ── upload ──────────────────────────────────────────────────────────────── */

/**
 * Which tile files exist under `outDir`, as `{ key, file }`.
 *
 * Derived from the *same* ranges the plan printed, not from a directory walk:
 * a stray `old/` folder in the output directory must not be uploaded, and a
 * hole must be reported as missing rather than silently absent from the list.
 */
function tilesToUpload(ranges, outDir) {
  const tiles = [];
  let missing = 0;
  for (const r of ranges) {
    for (let x = r.minX; x <= r.maxX; x += 1) {
      for (let y = r.minY; y <= r.maxY; y += 1) {
        const file = join(outDir, String(r.zoom), String(x), `${y}.png`);
        if (existsSync(file)) tiles.push({ key: `${r.zoom}/${x}/${y}.png`, file });
        else missing += 1;
      }
    }
  }
  return { tiles, missing };
}

/** Credentials, or null. Never partially: half a key pair is a misconfiguration. */
function r2Config() {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const endpoint = process.env.R2_ENDPOINT;
  if (!accessKeyId || !secretAccessKey || !endpoint) return null;
  return { accessKeyId, secretAccessKey, endpoint };
}

/**
 * Upload every tile, four in flight.
 *
 * Failures are collected, not thrown: one 500 on tile 900 must not abandon the
 * other 500, and the run must still exit non-zero with the list. A run that
 * reports "done" with a hole is exactly the failure this whole script exists to
 * prevent.
 */
async function uploadAll({ tiles, bucket, config, concurrency = 4 }) {
  const failures = [];
  let done = 0;
  let index = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    for (;;) {
      const i = index;
      index += 1;
      if (i >= tiles.length) return;
      const tile = tiles[i];
      const bytes = readFileSync(tile.file);
      const result = await putTile({ file: tile.file, key: tile.key, bytes, bucket, ...config });
      if (!result.ok) failures.push(result);
      done += 1;
      if (done % 200 === 0) console.log(`  uploaded ${done}/${tiles.length}`);
    }
  });
  await Promise.all(workers);
  return { failures, uploaded: done - failures.length };
}

/* ── verify ──────────────────────────────────────────────────────────────── */

/**
 * Verify a served tile URL. `--tile-url` wins; otherwise the app's own
 * `EXPO_PUBLIC_ZAFFMAP_TILE_URL` is used, because that is the URL the map will
 * actually request — verifying a different host proves nothing.
 */
async function runVerify({ ranges, tileUrl, perZoom }) {
  const baseUrl = tileUrl ?? process.env.EXPO_PUBLIC_ZAFFMAP_TILE_URL;
  if (!baseUrl) {
    console.error(
      'verify: no tile URL. Pass --tile-url https://…/{z}/{x}/{y}.png or set ' +
        'EXPO_PUBLIC_ZAFFMAP_TILE_URL. Nothing verified.',
    );
    return false;
  }
  if (!/\{(z|z)\}/.test(baseUrl) || !baseUrl.includes('{x}') || !baseUrl.includes('{y}')) {
    console.error(
      `verify: "${baseUrl}" does not look like a tile template (needs {z}, {x}, {y}); ` +
        'refusing to verify a URL the app would reject.',
    );
    return false;
  }
  const tiles = sampleTiles(ranges, perZoom);
  console.log(`verify: ${tiles.length} tile(s) from ${baseUrl}`);
  const results = await verifyTiles({ baseUrl, tiles });
  const failed = results.filter((r) => !r.ok);
  const warned = results.filter((r) => r.ok && r.warnings.length > 0);
  for (const r of failed) {
    console.log(`  ✗ z${r.tile.zoom}/${r.tile.x}/${r.tile.y} — ${r.problems.join(', ')}`);
    console.log(`    ${r.url}`);
  }
  for (const r of warned.slice(0, 3)) {
    console.log(`  ! z${r.tile.zoom}/${r.tile.x}/${r.tile.y} — ${r.warnings.join(', ')}`);
  }
  const avg = Math.round(results.reduce((sum, r) => sum + r.bytes, 0) / (results.length || 1));
  console.log(
    `verify: ${results.length - failed.length}/${results.length} ok, ${failed.length} failed ` +
      `(avg ${avg} B/tile)`,
  );
  return failed.length === 0;
}

/* ── CLI driver ──────────────────────────────────────────────────────────── */

async function run() {
  const bbox = parseBbox(arg('bbox'));
  const minZoom = Number(arg('minzoom', 11));
  const maxZoom = Number(arg('maxzoom', 16));
  const ranges = tileRanges(bbox, minZoom, maxZoom);
  const total = ranges.reduce((sum, r) => sum + r.count, 0);
  const perZoom = arg('verify-sample', 3);

  console.log(`bbox ${JSON.stringify(bbox)} · z${minZoom}–z${maxZoom}`);
  for (const r of ranges) {
    console.log(`  z${r.zoom}: ${r.count} tiles  x ${r.minX}…${r.maxX}  y ${r.minY}…${r.maxY}`);
  }
  console.log(`total: ${total} tiles (est. ${Math.round(total * 0.012)} MB at ~12 KB/tile)`);

  /* `--verify` alone: check what is already in the bucket. */
  if (arg('verify') && !arg('mbtiles') && !arg('upload')) {
    const ok = await runVerify({ ranges, tileUrl: arg('tile-url'), perZoom });
    process.exitCode = ok ? 0 : 1;
    return;
  }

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

  if (!arg('upload')) {
    if (arg('verify')) {
      const ok = await runVerify({ ranges, tileUrl: arg('tile-url'), perZoom });
      process.exitCode = ok ? 0 : 1;
    }
    return;
  }

  const bucket = arg('bucket', process.env.R2_BUCKET ?? 'zaffmap');
  const config = r2Config();

  if (!config) {
    console.error(
      'upload: R2 keys are not set (R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT) — ' +
        'nothing uploaded.',
    );
    const { tiles } = tilesToUpload(ranges, outDir);
    console.error(
      `upload: ${tiles.length} tile(s) are ready in ${outDir}; create an R2 API token ` +
        '(Object Read & Write on the bucket) and re-run, or use the dashboard:',
    );
    console.error('  https://dash.cloudflare.com → R2 → ' + bucket + ' → Upload');
    console.error('  see docs/LAUNCH_KEYS.md §C for the exact variables');
    process.exitCode = 1;
    return;
  }

  const { tiles, missing } = tilesToUpload(ranges, outDir);
  if (missing > 0) {
    console.error(
      `upload: refusing — ${missing} tile(s) of the planned ${total} are not on disk. ` +
        'Uploading a partial region produces a map with grey squares.',
    );
    process.exitCode = 1;
    return;
  }

  console.log(`upload: ${tiles.length} tile(s) → r2://${bucket}`);
  const started = Date.now();
  const { failures, uploaded } = await uploadAll({ tiles, bucket, config });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`upload: ${uploaded}/${tiles.length} ok in ${seconds}s`);
  for (const f of failures.slice(0, 10)) {
    console.log(`  ✗ ${f.key} — ${f.status ? `HTTP ${f.status}` : f.error}`);
  }
  if (failures.length > 0) {
    console.log(`upload: ${failures.length} failed — re-run; successful keys are overwritten.`);
    process.exitCode = 1;
    return;
  }

  /* One authenticated HEAD proves the bucket actually has the object; the
   * public URL (when one is configured) proves the app can fetch it. */
  const head = await r2Request({
    method: 'HEAD',
    bucket,
    key: tiles[0].key,
    endpoint: config.endpoint,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
  });
  console.log(
    head.ok
      ? `upload: read-back ok (${tiles[0].key})`
      : `upload: read-back FAILED (${tiles[0].key}) — HTTP ${head.status}`,
  );
  if (!head.ok) {
    process.exitCode = 1;
    return;
  }

  const verifyUrl = arg('tile-url') ?? process.env.EXPO_PUBLIC_ZAFFMAP_TILE_URL;
  if (!arg('no-verify') && verifyUrl) {
    const ok = await runVerify({ ranges, tileUrl: verifyUrl, perZoom });
    if (!ok) {
      process.exitCode = 1;
      return;
    }
  } else if (!arg('no-verify')) {
    console.log(
      'verify: skipped — EXPO_PUBLIC_ZAFFMAP_TILE_URL is not set, so the public path ' +
        'cannot be checked. Set it (or pass --tile-url) and run --verify.',
    );
  }

  console.log(
    "done. Set EXPO_PUBLIC_ZAFFMAP_TILE_URL to the bucket's public URL ending in " +
      '/{z}/{x}/{y}.png, then rebuild the web export.',
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await run();
  } catch (error) {
    console.error(`zaffmap-extract: ${error.message}`);
    process.exitCode = 1;
  }
}
