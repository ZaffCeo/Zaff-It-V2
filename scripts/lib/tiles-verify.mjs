/**
 * "Uploaded" is a claim; a tile that renders is the only proof.
 *
 * The exporter can write 1,410 objects for one town and every one of them can
 * still be wrong: the key layout can be transposed (`{y}/{x}` vs `{x}/{y}`),
 * the content-type can be `application/octet-stream` (browsers then refuse to
 * paint it as an image), or the bucket can be private (200 for the owner, 403
 * for the app). A HEAD against a sample of the *real* URLs catches all three;
 * trusting the uploader's exit code catches none.
 *
 * Sampling, not exhaustive: three tiles per zoom level — the first, the middle
 * and the last of the range — is where a transposed axis or an off-by-one
 * boundary shows up. `--verify-sample all` exists for the paranoid case.
 */

/** Fill a URL template (`https://…/{z}/{x}/{y}.png`) for one tile. */
export function tileUrlFor(baseUrl, tile) {
  return baseUrl
    .replace('{z}', String(tile.zoom))
    .replace('{x}', String(tile.x))
    .replace('{y}', String(tile.y))
    .replace('{-y}', String(2 ** tile.zoom - 1 - tile.y));
}

/**
 * Three deterministic tiles per zoom: corners are where a transposed axis or an
 * inclusive/exclusive range bug lives, so they are always sampled.
 */
export function sampleTiles(ranges, perZoom = 3) {
  if (perZoom === 'all') {
    const all = [];
    for (const r of ranges) {
      for (let x = r.minX; x <= r.maxX; x += 1) {
        for (let y = r.minY; y <= r.maxY; y += 1) all.push({ zoom: r.zoom, x, y });
      }
    }
    return all;
  }
  const picks = [];
  for (const r of ranges) {
    const xs = [r.minX, Math.floor((r.minX + r.maxX) / 2), r.maxX];
    const ys = [r.minY, Math.floor((r.minY + r.maxY) / 2), r.maxY];
    const combos = [
      [xs[0], ys[0]],
      [xs[1], ys[1]],
      [xs[2], ys[2]],
    ].slice(0, Math.max(1, Math.min(perZoom, 3)));
    for (const [x, y] of combos) picks.push({ zoom: r.zoom, x, y });
  }
  return picks;
}

/** PNG or not. A 200 that is an XML error document is still a failure. */
export function isPng(bytes) {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

/**
 * One tile, checked on the things that actually break a map.
 *
 * `warnings` are things that render but are wrong: a missing `cache-control`
 * means every pan re-downloads the tile from R2, which is a bill, not a bug
 * report — so it warns rather than fails.
 */
export async function verifyTile({ baseUrl, tile, fetchImpl = fetch, timeoutMs = 15_000 }) {
  const url = tileUrlFor(baseUrl, tile);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    const contentType = response.headers?.get?.('content-type') ?? '';
    const cacheControl = response.headers?.get?.('cache-control') ?? '';
    const problems = [];
    if (response.status !== 200) problems.push(`HTTP ${response.status}`);
    const bytes = response.ok ? new Uint8Array(await response.arrayBuffer()) : new Uint8Array(0);
    if (response.ok && !isPng(bytes)) problems.push('not a PNG (HTTP 200 with an error body)');
    if (response.ok && bytes.length < 100) problems.push(`suspiciously small (${bytes.length} B)`);
    if (response.ok && !/image\//i.test(contentType))
      problems.push(`content-type "${contentType || 'missing'}" is not an image`);
    const warnings = [];
    if (response.ok && !cacheControl) warnings.push('no cache-control (every pan refetches)');
    return {
      ok: problems.length === 0,
      tile,
      url,
      status: response.status,
      bytes: bytes.length,
      problems,
      warnings,
    };
  } catch (error) {
    return { ok: false, tile, url, status: 0, bytes: 0, problems: [error.message], warnings: [] };
  } finally {
    clearTimeout(timer);
  }
}

/** A handful in flight at once — a map with 1,400 tiles is not 1,400 requests. */
export async function verifyTiles({ baseUrl, tiles, concurrency = 6, fetchImpl = fetch }) {
  const results = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, tiles.length || 1) }, async () => {
    for (;;) {
      const i = index;
      index += 1;
      if (i >= tiles.length) return;
      results[i] = await verifyTile({ baseUrl, tile: tiles[i], fetchImpl });
    }
  });
  await Promise.all(workers);
  return results;
}
