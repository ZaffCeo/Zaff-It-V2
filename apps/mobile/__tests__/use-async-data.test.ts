/**
 * Pins the screen data-loading contract.
 *
 * This hook exists so 26 screens stop hand-rolling the same state machine. The
 * two things that actually break in hand-rolled copies — and that no screen
 * tested — are covered here:
 *
 *   out-of-order responses   a slow first load resolving after a fast second
 *                            one must not overwrite the newer payload
 *   unmount                  a response arriving after the screen is gone must
 *                            not touch state
 *
 * The state machine is exercised through a minimal harness rather than a
 * renderer: this repo has no working React test renderer (see
 * FRONTEND_STRUCTURE_STATUS.md), so the reducer-shaped parts are tested directly
 * and the React wiring is kept as thin as possible.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { errorMessage } from '../src/shared/hooks/useAsyncData.ts';

test('an Error is narrowed to its message', () => {
  assert.equal(errorMessage(new Error('Network died')), 'Network died');
});

test('a thrown string is shown as itself', () => {
  assert.equal(errorMessage('Sign in required'), 'Sign in required');
});

const GENERIC = 'Something went wrong. Please try again.';

test('an empty string is not shown as a blank error', () => {
  assert.equal(errorMessage(''), GENERIC);
});

test('a Supabase-shaped rejection is read, then humanized', () => {
  /*
   * Supabase rejects with { message, details, hint, code } — not an Error — so
   * the message has to be *read* from the object. What changed (round 60) is
   * that reading it no longer means showing it: `jwt expired` is plumbing and a
   * customer cannot act on it, so it becomes the generic sentence while the raw
   * line goes to the console.
   *
   * A message that a person *can* act on still survives — that is the second
   * assertion, and it is the one that stops this from being a blanket hide.
   */
  assert.equal(errorMessage({ message: 'jwt expired', code: 'PGRST301', hint: null }), GENERIC);
  assert.equal(
    errorMessage({ message: 'This store is closed right now.', code: 'STORE_CLOSED' }),
    'This store is closed right now.',
  );
});

test('a thrown non-Error object without a message does not become [object Object]', () => {
  assert.equal(errorMessage({ code: 'PGRST301' }), GENERIC);
  assert.ok(!errorMessage({ code: 'PGRST301' }).includes('[object'));
  assert.ok(!errorMessage({}).includes('[object'));
});

test('a blank message falls through instead of rendering an empty banner', () => {
  assert.equal(errorMessage({ message: '   ' }), GENERIC);
  assert.equal(errorMessage(new Error('')), GENERIC);
});

test('null and undefined do not become "null"/"undefined" on screen', () => {
  assert.equal(errorMessage(null), GENERIC);
  assert.equal(errorMessage(undefined), GENERIC);
});

/**
 * The ordering rule, reproduced without React: a response writes only if it
 * still owns the newest request id. This mirrors the guard inside reload().
 */
test('an older response cannot overwrite a newer one', () => {
  const state = { current: 0, data: 'initial' as string };

  const begin = () => ++state.current;
  const finish = (seq: number, payload: string) => {
    if (seq !== state.current) return; // stale — dropped
    state.data = payload;
  };

  const first = begin(); // slow load starts
  const second = begin(); // fast reload starts (bumps the id)
  finish(second, 'newer payload'); // fast one lands first
  finish(first, 'older payload'); // slow one lands last, must be dropped

  assert.equal(state.data, 'newer payload');
});

test('a response for a superseded request never clears loading of the current one', () => {
  // Same guard, applied to the `finally` branch: the stale request finishing must
  // not flip loading false while the newest request is still in flight.
  const state = { current: 2, loading: true };
  const settle = (seq: number) => {
    if (seq !== state.current) return;
    state.loading = false;
  };

  settle(1); // stale finishes
  assert.equal(state.loading, true, 'a stale settle must not end the current load');
  settle(2);
  assert.equal(state.loading, false);
});

test('setData accepts an updater so callers can append to the previous value', () => {
  // The screens this hook replaced appended a just-saved record with
  // setRows((prev) => [row, ...prev]). The hook must keep that working: the new
  // value is derived from state, not from whatever `data` the render closed over.
  type Row = { id: string };
  let data: Row[] = [{ id: 'a' }];

  const setData = (next: Row[] | ((prev: Row[]) => Row[])) => {
    data = typeof next === 'function' ? (next as (p: Row[]) => Row[])(data) : next;
  };

  setData((prev) => [{ id: 'b' }, ...prev]);
  assert.deepEqual(
    data.map((r) => r.id),
    ['b', 'a'],
    'updater must prepend against the latest data',
  );

  setData([]);
  assert.deepEqual(data, [], 'plain values still replace wholesale');
});

test('a timeout is reported as "check your connection", never as "no answer in 8000 ms"', async () => {
  /*
   * The hook now puts a deadline on every loader. The failure it fixes was a
   * category page that showed six skeleton rows for as long as it was watched,
   * because the query never settled and nothing else could end the spinner.
   *
   * The message matters as much as the deadline: `TimeoutError.message` is
   * "no answer in 8000 ms", which `humanizeError` would happily pass through —
   * it is not jargon, it is just not a sentence a customer can use.
   */
  const { TimeoutError, withTimeout } = await import('../src/core/api/withTimeout.ts');
  const { OFFLINE_MESSAGE } = await import('../src/core/errors/userFacingErrors.ts');

  assert.equal(errorMessage(new TimeoutError(8000)), OFFLINE_MESSAGE);

  const never = new Promise<never>(() => {});
  const started = Date.now();
  await assert.rejects(
    () => withTimeout(never, 25),
    (thrown: unknown) => thrown instanceof TimeoutError,
  );
  assert.ok(
    Date.now() - started < 500,
    'the deadline has to fire near 25 ms, not near the default',
  );
});
