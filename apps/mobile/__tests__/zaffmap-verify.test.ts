/**
 * The tile pipeline's promise is "a town on a map, served from our bucket".
 *
 * Two halves of that are testable without a bucket and without a network:
 *
 *   1. **The signed request.** A SigV4 header is either right or a 403; there is
 *      no partial credit, and the failure mode is silent ("it uploads nothing
 *      and the map falls back to OSM"). A fixed clock makes the signature a
 *      constant, so the test can assert the exact canonical request instead of
 *      "it returned some headers".
 *   2. **The verifier.** `uploaded` is a claim made by the uploader; the test
 *      proves the *checker* fails on the three ways a tile is uploaded-but-broken
 *      (private bucket, wrong content-type, an XML error document with a 200) —
 *      which a live bucket will not produce on demand.
 *
 * Nothing here needs R2 credentials, and nothing here pretends to: the upload
 * path's own "no keys" branch is asserted separately in
 * `docs/ZAFFMAP.md` (it exits 1 and says so).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { encodeS3Path, r2Request, signedHeaders, signingKey } from '../../../scripts/lib/r2-s3.mjs';
import {
  isPng,
  sampleTiles,
  tileUrlFor,
  verifyTile,
  verifyTiles,
} from '../../../scripts/lib/tiles-verify.mjs';

const FIXED_DATE = '20260101T000000Z';
const KEYS = {
  accessKeyId: 'AKIAEXAMPLE',
  secretAccessKey: 'secretexample',
  endpoint: 'https://acct.r2.cloudflarestorage.com',
  bucket: 'zaffmap',
};

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(200).fill(0)]);

/** A fake `fetch` that returns exactly what a broken bucket returns. */
function fakeFetch({
  status = 200,
  contentType = 'image/png',
  body = PNG,
  cacheControl = 'max-age=86400',
}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(String(body));
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get: (name) => {
          if (name.toLowerCase() === 'content-type') return contentType;
          if (name.toLowerCase() === 'cache-control') return cacheControl;
          return null;
        },
      },
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      text: async () => String(body),
    };
  };
  impl.calls = calls;
  return impl;
}

// ── 1. keys ────────────────────────────────────────────────────────────────

test('a key path keeps its slashes and escapes only what S3 needs', () => {
  // Escaping the whole string would sign `%2F` and the PUT would 403 with no
  // explanation — this is the single most common hand-rolled-SigV4 bug.
  assert.equal(encodeS3Path('11/1449/864.png'), '11/1449/864.png');
  assert.equal(encodeS3Path('dir with space/1.png'), 'dir%20with%20space/1.png');
});

test('the signing key is a chain, not a hash of the secret', () => {
  const key = signingKey('secretexample', '20260101');
  assert.equal(key.length, 32, 'HMAC-SHA256 output is 32 bytes');
  assert.notDeepEqual(key, signingKey('secretexample', '20260102'), 'a new date is a new key');
  assert.notDeepEqual(key, signingKey('otherexample', '20260101'), 'a new secret is a new key');
});

test('the canonical request is exactly the S3 form', () => {
  const signed = signedHeaders({
    method: 'PUT',
    bucket: 'zaffmap',
    key: '11/1449/864.png',
    endpoint: 'https://acct.r2.cloudflarestorage.com',
    ...KEYS,
    body: 'tile',
    contentType: 'image/png',
    amzDate: FIXED_DATE,
  });

  const lines = signed.canonicalRequest.split('\n');
  assert.equal(lines[0], 'PUT');
  assert.equal(lines[1], '/zaffmap/11/1449/864.png');
  assert.equal(lines[2], '', 'no query string');
  // Signed headers are lower-case and sorted: content-type, host, x-amz-*.
  assert.deepEqual(
    lines.slice(3, 7).map((line) => line.split(':')[0]),
    ['content-type', 'host', 'x-amz-content-sha256', 'x-amz-date'],
  );
  assert.equal(lines[8], 'content-type;host;x-amz-content-sha256;x-amz-date');
  assert.match(lines[9], /^[0-9a-f]{64}$/, 'the payload hash is hex');
  assert.match(
    signed.headers.authorization,
    /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20260101\/auto\/s3\/aws4_request, SignedHeaders=/,
  );
  assert.equal(signed.url, 'https://acct.r2.cloudflarestorage.com/zaffmap/11/1449/864.png');
});

test('the signature is stable for the same request and changes with the body', () => {
  const base = {
    method: 'PUT',
    bucket: 'zaffmap',
    key: '11/1/1.png',
    endpoint: 'https://acct.r2.cloudflarestorage.com',
    ...KEYS,
    contentType: 'image/png',
    amzDate: FIXED_DATE,
  };
  const a = signedHeaders({ ...base, body: 'one' });
  const b = signedHeaders({ ...base, body: 'one' });
  const c = signedHeaders({ ...base, body: 'two' });
  assert.equal(a.signature, b.signature);
  assert.notEqual(a.signature, c.signature);
});

test('a transport failure is a result, not a thrown exception', async () => {
  const result = await r2Request({
    method: 'HEAD',
    key: '11/1/1.png',
    ...KEYS,
    fetchImpl: async () => {
      throw new Error('ECONNRESET');
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 0);
  assert.match(result.text, /ECONNRESET/);
});

// ── 2. the verifier ────────────────────────────────────────────────────────

test('sampling takes the corners and the middle of every zoom', () => {
  const ranges = [
    { zoom: 11, minX: 10, maxX: 20, minY: 30, maxY: 40, count: 121 },
    { zoom: 12, minX: 5, maxX: 5, minY: 7, maxY: 7, count: 1 },
  ];
  const picks = sampleTiles(ranges, 3);
  assert.deepEqual(picks[0], { zoom: 11, x: 10, y: 30 });
  assert.deepEqual(picks[2], { zoom: 11, x: 20, y: 40 });
  assert.deepEqual(picks[3], { zoom: 12, x: 5, y: 7 }, 'a single-tile zoom still samples once');
  assert.equal(sampleTiles(ranges, 'all').length, 122);
});

test('the URL template is filled literally, including the TMS flip', () => {
  assert.equal(
    tileUrlFor('https://tiles.example.com/{z}/{x}/{y}.png', { zoom: 11, x: 1449, y: 864 }),
    'https://tiles.example.com/11/1449/864.png',
  );
  // `{-y}` is the row flip; 2^11 - 1 - 864 = 1183.
  assert.equal(
    tileUrlFor('https://t.example.com/{z}/{x}/{-y}.png', { zoom: 11, x: 1, y: 864 }),
    'https://t.example.com/11/1/1183.png',
  );
});

test('only a PNG magic number counts as a tile', () => {
  assert.equal(isPng(PNG), true);
  const xml = new TextEncoder().encode('<?xml version="1.0"?><Error>AccessDenied</Error>');
  assert.equal(isPng(xml), false);
});

test('a good tile passes, and a missing cache-control only warns', async () => {
  const good = await verifyTile({
    baseUrl: 'https://t/{z}/{x}/{y}.png',
    tile: { zoom: 11, x: 1, y: 2 },
    fetchImpl: fakeFetch({}),
  });
  assert.equal(good.ok, true);
  assert.equal(good.bytes, PNG.length);

  const noCache = await verifyTile({
    baseUrl: 'https://t/{z}/{x}/{y}.png',
    tile: { zoom: 11, x: 1, y: 2 },
    fetchImpl: fakeFetch({ cacheControl: '' }),
  });
  assert.equal(noCache.ok, true, 'a bill is not a broken map');
  assert.match(noCache.warnings[0], /cache-control/);
});

test('the three ways an upload is "done" but broken all fail', async () => {
  const privateBucket = await verifyTile({
    baseUrl: 'https://t/{z}/{x}/{y}.png',
    tile: { zoom: 11, x: 1, y: 2 },
    fetchImpl: fakeFetch({ status: 403, body: '' }),
  });
  assert.equal(privateBucket.ok, false);
  assert.match(privateBucket.problems.join(), /HTTP 403/);

  const wrongType = await verifyTile({
    baseUrl: 'https://t/{z}/{x}/{y}.png',
    tile: { zoom: 11, x: 1, y: 2 },
    fetchImpl: fakeFetch({ contentType: 'application/octet-stream' }),
  });
  assert.equal(wrongType.ok, false, 'browsers refuse to paint a non-image content-type');
  assert.match(wrongType.problems.join(), /content-type/);

  const xmlWith200 = await verifyTile({
    baseUrl: 'https://t/{z}/{x}/{y}.png',
    tile: { zoom: 11, x: 1, y: 2 },
    fetchImpl: fakeFetch({ body: '<Error>NoSuchKey</Error>'.repeat(20) }),
  });
  assert.equal(xmlWith200.ok, false);
  assert.match(xmlWith200.problems.join(), /not a PNG/);
});

test('verifyTiles checks every sampled tile and keeps order', async () => {
  const tiles = [
    { zoom: 11, x: 1, y: 1 },
    { zoom: 11, x: 2, y: 2 },
    { zoom: 11, x: 3, y: 3 },
  ];
  const results = await verifyTiles({
    baseUrl: 'https://t/{z}/{x}/{y}.png',
    tiles,
    concurrency: 2,
    fetchImpl: fakeFetch({}),
  });
  assert.equal(results.length, 3);
  assert.deepEqual(
    results.map((r) => r.tile.x),
    [1, 2, 3],
  );
  assert.ok(results.every((r) => r.ok));
});
