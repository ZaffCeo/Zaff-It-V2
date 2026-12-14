/**
 * An idempotency key that repeats, or that the server rejects as malformed, is a
 * double charge or a failed order. Cheap to check, expensive to discover.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { generateUuidV4 } from '../src/shared/utils/idempotencyKey.ts';

test('the key is a version 4 UUID', () => {
  for (let i = 0; i < 200; i += 1) {
    const key = generateUuidV4();
    assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, key);
  }
});

test('two attempts do not share a key', () => {
  const keys = new Set(Array.from({ length: 5_000 }, () => generateUuidV4()));
  assert.equal(keys.size, 5_000);
});

test('the key contains no uppercase or stray separators', () => {
  const key = generateUuidV4();
  assert.equal(key, key.toLowerCase());
  assert.equal(key.split('-').length, 5);
});
