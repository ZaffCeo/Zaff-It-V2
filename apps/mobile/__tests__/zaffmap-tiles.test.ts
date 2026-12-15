/**
 * ZAFFMAP's own tiles: the maths that decides *which* tiles, and the flip that
 * decides where each one lands.
 *
 * Serving Makrana–Borawar from our bucket instead of OSM's volunteer servers is
 * an obligation, not an optimisation, and it fails quietly when it fails: one
 * zoom off, or an MBTiles row written as if it were slippy XYZ, gives a map with
 * holes in it that only a user notices. So the tile maths is pinned here, and so
 * is a real extract round-trip against a synthetic MBTiles file.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  extractTiles,
  lonLatToTile,
  parseBbox,
  tilePath,
  tileRange,
  tileRanges,
  tmsToXyzRow,
} from '../../../scripts/zaffmap-extract.mjs';

/* Makrana town centre — the box every other number here is anchored to. */
const MAKRANA = { lat: 27.025, lng: 74.72 };

test('a known place lands on a known tile', () => {
  assert.deepEqual(lonLatToTile(MAKRANA.lat, MAKRANA.lng, 11), { x: 1449, y: 864 });
});

test('zoom 0 is the whole world in one tile', () => {
  assert.deepEqual(lonLatToTile(0, 0, 0), { x: 0, y: 0 });
});

test('y grows southwards and is clamped to the last row', () => {
  const north = lonLatToTile(80, 0, 5);
  const south = lonLatToTile(-80, 0, 5);
  assert.ok(north.y < south.y, 'north must be a smaller row than south');
  assert.equal(lonLatToTile(90, 0, 3).y, 0, 'the pole must not spill past row 0');
  assert.equal(lonLatToTile(-90, 0, 3).y, 7, 'the south pole must stay in the last row');
});

test('the tile rectangle covers the box and is not inside out', () => {
  const bbox = parseBbox('26.955,74.615,27.095,74.80');
  const range = tileRange(bbox, 14);
  assert.ok(range.minX <= range.maxX, 'x range inverted');
  assert.ok(range.minY <= range.maxY, 'y range inverted');
  const northWest = lonLatToTile(bbox.maxLat, bbox.minLng, 14);
  const southEast = lonLatToTile(bbox.minLat, bbox.maxLng, 14);
  assert.equal(range.minY, Math.min(northWest.y, southEast.y));
  assert.equal(range.maxY, Math.max(northWest.y, southEast.y));
});

test('every zoom quadruples the tile count at most, never decreases', () => {
  const bbox = parseBbox('26.955,74.615,27.095,74.80');
  const ranges = tileRanges(bbox, 11, 16);
  assert.equal(ranges.length, 6);
  for (let i = 1; i < ranges.length; i += 1) {
    assert.ok(
      ranges[i]!.count >= ranges[i - 1]!.count,
      `z${ranges[i]!.zoom} has fewer tiles than z${ranges[i - 1]!.zoom}`,
    );
  }
  assert.equal(
    ranges.reduce((sum, r) => sum + r.count, 0),
    1410,
    'the Makrana–Borawar box at z11–16 is 1410 tiles',
  );
});

test('an inside-out or non-numeric bbox is refused', () => {
  assert.throws(() => parseBbox('27.095,74.615,26.955,74.80'), /inside out/);
  assert.throws(() => parseBbox('a,b,c,d'), /minLat/);
  assert.throws(() => parseBbox('26.9,74.6'), /minLat/);
});

test('a zoom range that runs backwards is refused', () => {
  assert.throws(() => tileRanges(parseBbox('26.955,74.615,27.095,74.80'), 16, 11), /maxZoom/);
});

test('MBTiles rows flip to slippy rows and back', () => {
  assert.equal(tmsToXyzRow(0, 0), 0);
  assert.equal(tmsToXyzRow(1, 0), 1);
  assert.equal(tmsToXyzRow(1, 1), 0);
  assert.equal(tmsToXyzRow(14, tmsToXyzRow(14, 1234)), 1234);
});

test('tile paths are the ones the URL template asks for', () => {
  assert.equal(tilePath(14, 11587, 6910), '14/11587/6910.png');
});

test('an extract writes each tile at its XYZ path, read back from TMS rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zaffmap-tiles-'));
  try {
    const mbtiles = join(dir, 'fixture.mbtiles');
    const db = new DatabaseSync(mbtiles);
    db.exec('create table metadata (name text, value text)');
    db.exec(
      'create table tiles (zoom_level integer, tile_column integer, tile_row integer, tile_data blob)',
    );
    db.prepare('insert into metadata (name, value) values (?, ?)').run('format', 'png');
    /* One tile at z11: xyz (1449, 864) is TMS row 2047 - 864 = 1183. */
    db.prepare('insert into tiles values (?, ?, ?, ?)').run(11, 1449, 1183, Buffer.from('tile'));
    db.close();

    const out = join(dir, 'out');
    const result = extractTiles({
      mbtilesPath: mbtiles,
      bbox: parseBbox('26.955,74.615,27.095,74.80'),
      minZoom: 11,
      maxZoom: 11,
      outDir: out,
    });

    assert.equal(result.written, 1);
    assert.equal(result.missing, result.zooms[0]!.planned - 1);
    assert.ok(existsSync(join(out, '11/1449/864.png')), 'the tile is not at its XYZ path');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
