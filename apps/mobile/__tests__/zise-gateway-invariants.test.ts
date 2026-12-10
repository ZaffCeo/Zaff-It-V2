/**
 * Invariants of the ZISE gateway, asserted against its source.
 *
 * These are not a substitute for running the function — nothing here executes
 * Deno. They are the rules that are cheap to break and expensive to notice:
 *
 *   - a second copy of the vocabulary appearing in the gateway, which is exactly
 *     how the v1.1 archive ended up with three layers that disagreed;
 *   - a public URL being handed out for a private asset;
 *   - a third storage provider sneaking in as an `if` branch;
 *   - an error code that no client can match, because it is not in the contract.
 *
 * Each of these would still "work" at runtime for the happy path, which is why
 * they need a test rather than a review comment.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { ZISE_PURPOSES } from '../../../packages/shared/src/zise.ts';

const ROOT = new URL('../../..', import.meta.url).pathname;
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const GATEWAY = read('supabase/functions/zise-media-gateway/index.ts');
const ADAPTER = read('supabase/functions/_shared/storageAdapter.ts');
const CONTRACT = read('packages/shared/src/zise.ts');

test('the gateway takes its vocabulary from the generated contract', () => {
  assert.match(GATEWAY, /from '\.\.\/_shared\/zise\.ts'/);
  // A literal purpose in the gateway means a second list to keep in sync.
  for (const purpose of ZISE_PURPOSES) {
    assert.ok(
      !new RegExp(`['"]${purpose}['"]`).test(GATEWAY),
      `the gateway hard-codes the purpose ${purpose} instead of using PURPOSE_RULES`,
    );
  }
});

test('every error code the gateway returns exists in the contract', () => {
  const declared = new Set(
    [...CONTRACT.matchAll(/\|\s*'([A-Z_]{4,})'/g)].map((m) => m[1]),
  );
  assert.ok(declared.has('QUOTA_EXCEEDED'), 'contract parse broke: no QUOTA_EXCEEDED found');

  const used = new Set(
    [...GATEWAY.matchAll(/\bfail\(\s*\d{3},\s*'([A-Z_]+)'/g)].map((m) => m[1]),
  );
  assert.ok(used.size > 0, 'no error codes found in the gateway — did the helper get renamed?');

  for (const code of used) {
    assert.ok(declared.has(code), `${code} is returned by the gateway but is not a ZiseErrorCode`);
  }
});

test('there are exactly two storage providers, and neither is Tigris', () => {
  const names = [...ADAPTER.matchAll(/name:\s*'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(names, ['r2', 'supabase_private']);

  // The one place a provider may be chosen is the DB row, not a request field.
  assert.match(GATEWAY, /storage_provider/);
  // Named as a *value*, not mentioned in prose: the adapter's docstring explains
  // why Tigris is absent, and a test that greps for the word would fail on its
  // own explanation.
  assert.ok(!/['"]tigris['"]/i.test(ADAPTER), 'Tigris must not be a Phase-1 provider');
});

test('a private asset can never be given a public URL by the gateway', () => {
  /*
   * `publicUrl` is only ever reached inside the `visibility === 'public'` branch.
   * Assert the shape rather than trusting the reading: the call must appear after
   * that guard, and the private branch must use `signedRead`.
   */
  const readFn = GATEWAY.slice(GATEWAY.indexOf('async function handleRead'));
  const publicBranch = readFn.indexOf("if (asset.visibility === 'public')");
  const publicCall = readFn.indexOf('adapter.publicUrl(asset.object_key)');
  const signedCall = readFn.indexOf('adapter.signedRead({', publicBranch);

  assert.ok(publicBranch > 0, 'the visibility guard disappeared');
  assert.ok(publicCall > publicBranch, 'a CDN URL is built outside the public branch');
  assert.ok(signedCall > publicCall, 'the private path no longer issues a signed URL');
});

test('confirm asks the provider, and never the client, what arrived', () => {
  assert.match(GATEWAY, /const head = await adapter\.head\(asset\.object_key\)/);
  // Size and type comparisons must be against `head`, not against the request body.
  assert.match(GATEWAY, /head\.byteSize !== null && head\.byteSize !== Number\(asset\.byte_size\)/);
  assert.ok(
    !/body\.byte_size/.test(GATEWAY.slice(GATEWAY.indexOf('async function handleConfirm'))),
    'confirm reads a size from the request body',
  );
});

test('an unverified checksum is reported as unverified, not as success', () => {
  assert.match(GATEWAY, /checksum_verified: checksumVerified/);
  // The flag starts false: absence of verification must not read as verification.
  assert.match(GATEWAY, /let checksumVerified = false;/);
});

test('the legacy presigner still exists and is not called by the gateway', () => {
  // Both may exist during the migration; only the gateway may be the new path.
  assert.ok(read('supabase/functions/r2-presign-upload/index.ts').length > 0);
  // Strip comments first: the gateway's header explains what it replaces, and a
  // grep over prose would fail on the explanation rather than on a call.
  const code = GATEWAY.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/r2-presign-upload/.test(code), 'the gateway must not call the legacy presigner');
});
