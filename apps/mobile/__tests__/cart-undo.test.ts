import assert from 'node:assert/strict';
import test from 'node:test';

import { removalAfterDelta, withRestored } from '../src/features/cart/undo.ts';

const line = (productId: string, quantity: number, storeId = 's1') => ({
  productId,
  storeId,
  quantity,
});

test('removalAfterDelta only reports a line the delta empties', () => {
  const items = [line('a', 1), line('b', 3)];
  assert.equal(removalAfterDelta(items, 'a', -1)?.productId, 'a');
  assert.equal(removalAfterDelta(items, 'b', -1), null, 'b survives at 2');
  assert.equal(removalAfterDelta(items, 'b', -3)?.productId, 'b');
  assert.equal(removalAfterDelta(items, 'zzz', -1), null, 'missing product');
});

test('removalAfterDelta respects the storeId boundary', () => {
  const items = [line('a', 1, 's1'), line('a', 1, 's2')];
  assert.equal(removalAfterDelta(items, 'a', -1, 's2')?.storeId, 's2');
  assert.equal(removalAfterDelta(items, 'a', -1, null)?.storeId, 's1', 'null matches first');
});

test('withRestored appends an absent line and merges a present one', () => {
  const items = [line('b', 2)];
  const appended = withRestored(items, line('a', 1));
  assert.deepEqual(
    appended.map((i) => [i.productId, i.quantity]),
    [
      ['b', 2],
      ['a', 1],
    ],
  );

  const merged = withRestored([line('a', 2)], line('a', 1));
  assert.equal(merged.length, 1);
  assert.equal(merged[0].quantity, 3);
});

test('withRestored does not mutate the input array', () => {
  const items = [line('a', 1)];
  const next = withRestored(items, line('b', 1));
  assert.equal(items.length, 1);
  assert.equal(next.length, 2);
});
