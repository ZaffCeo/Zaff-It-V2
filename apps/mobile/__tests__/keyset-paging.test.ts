/**
 * Keyset paging — the properties that make it worth having instead of offsets.
 *
 * ── THE BUG OFFSETS HAVE HERE ───────────────────────────────────────────────
 * The order history is `created_at desc` with a `limit(25)`, so page two was
 * unreachable and page one silently ended. With an offset the failure would have
 * been worse than truncation: one order placed while the customer reads page one
 * shifts every later row down, so page two repeats an order they already saw and
 * skips the one that fell on the boundary. On somebody's purchase history that is
 * not a cosmetic bug.
 *
 * These tests pin the two things that make keyset paging correct: the tiebreaker,
 * and the extra-row trick that tells "exactly full" from "full and more".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { nextPageRequest, readPage, keysetFilter } =
  await import('../src/shared/data/keysetPaging.ts');

const row = (id: string, createdAt: string) => ({ id, createdAt, created_at: createdAt });
const PAGE = 3;

test('the first page asks for one extra row and no cursor', () => {
  const req = nextPageRequest(0, null, PAGE, false);
  assert.equal(
    req.fetchLimit,
    PAGE + 1,
    'ask for one more so "is there more" costs a row, not a count',
  );
  assert.equal(req.cursor, null);
  assert.equal(req.hasMore, true);
});

test('an empty first load is not mistaken for "done"', () => {
  // This is the case a `lastRow === null` check alone gets wrong: nothing is
  // loaded *yet*, which is different from nothing being left.
  const req = nextPageRequest(0, null, PAGE, false);
  assert.equal(req.hasMore, true, 'nothing loaded yet is not the same as nothing left');
});

test('a page that came back short ends the list', () => {
  const { page, exhausted } = readPage([row('a', 't3'), row('b', 't2')], PAGE);
  assert.equal(page.length, 2);
  assert.equal(exhausted, true, 'fewer rows than asked for is the end of the list');
});

test('an exactly-full page does NOT end the list', () => {
  // The extra row is what distinguishes this from the case above. Without it both
  // look like "pageSize rows returned".
  const { page, exhausted } = readPage(
    [row('a', 't4'), row('b', 't3'), row('c', 't2'), row('d', 't1')],
    PAGE,
  );
  assert.equal(page.length, PAGE, 'only pageSize rows are shown');
  assert.equal(exhausted, false, 'the fourth row means there is another page');
});

test('the cursor carries the tiebreaker, not just the timestamp', () => {
  const { cursor } = readPage([row('a', 't3'), row('b', 't2')], PAGE);
  assert.deepEqual(cursor, { createdAt: 't2', id: 'b' }, 'id must travel with created_at');
});

test('the filter orders by timestamp and breaks ties by id', () => {
  const filter = keysetFilter({ createdAt: '2026-11-27T10:00:00Z', id: 'abc' });
  assert.match(filter, /created_at\.lt\./);
  assert.match(filter, /id\.lt\./, 'a same-millisecond pair must not lose a row');
});

test('the first page has no filter at all', () => {
  assert.equal(keysetFilter(null), null, 'no cursor means no where-clause');
});

test('an empty page yields no cursor and is exhausted', () => {
  const { page, exhausted, cursor } = readPage([], PAGE);
  assert.deepEqual(page, []);
  assert.equal(exhausted, true);
  assert.equal(cursor, null);
});

test('once exhausted, the caller stops asking forever', () => {
  const req = nextPageRequest(25, { createdAt: 't1', id: 'z' }, PAGE, true);
  assert.equal(req.hasMore, false, 'a list that ended on a page boundary must not keep querying');
});
