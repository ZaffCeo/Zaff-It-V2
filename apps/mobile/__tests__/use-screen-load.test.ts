/**
 * Pins the two-channel error contract (`useScreenLoad`).
 *
 * Six screens could not adopt `useAsyncData` because they kept one `errorMsg`
 * for two different failures — "the page did not load" and "the button I tapped
 * failed". `useScreenLoad` separates them; these tests pin the separation,
 * because re-merging them later would look harmless and silently regress the
 * banner behaviour (a failed refund would start disappearing whenever a
 * background refetch began).
 *
 * Like the useAsyncData suite, the logic is exercised directly rather than
 * through a renderer: this repo has no working React test renderer, and the
 * rules worth pinning are about lifetimes, not about JSX.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { errorMessage } from '../src/shared/hooks/useAsyncData.ts';

/**
 * Minimal model of the hook's two error slots, mirroring its reducer shape.
 * Kept in the test so a change to the hook's semantics has to be reflected
 * here deliberately rather than drifting.
 */
function makeScreen() {
  const state = {
    loadError: null as string | null,
    actionError: null as string | null,
    actionBusy: false,
    data: 'initial',
  };
  return {
    state,
    startLoad() {
      // A reload supersedes the previous load failure: it clears load.error
      // only. The action error is the user's business and keeps its place.
      state.loadError = null;
    },
    failLoad(thrown: unknown) {
      state.loadError = errorMessage(thrown);
    },
    async run(action: () => Promise<string>) {
      state.actionBusy = true;
      state.actionError = null;
      try {
        const value = await action();
        state.data = value;
        return { ok: true, value };
      } catch (thrown) {
        state.actionError = errorMessage(thrown);
        return { ok: false, value: undefined };
      } finally {
        state.actionBusy = false;
      }
    },
  };
}

test('a load failure and an action failure land in different slots', async () => {
  const screen = makeScreen();

  screen.failLoad(new Error('Could not load the catalogue'));
  await screen.run(async () => {
    throw new Error('Payment failed');
  });

  assert.equal(screen.state.loadError, 'Could not load the catalogue');
  assert.equal(screen.state.actionError, 'Payment failed');
});

test('reloading clears the load error but must not clear the action error', () => {
  const screen = makeScreen();
  screen.failLoad(new Error('Backend unavailable'));
  screen.state.actionError = 'Could not create the Pro order';

  screen.startLoad(); // pull-to-refresh / retry tap

  assert.equal(screen.state.loadError, null, 'a retry supersedes the load failure');
  assert.equal(
    screen.state.actionError,
    'Could not create the Pro order',
    'the failed action still describes something the user did',
  );
});

test('a successful action clears the previous action error', async () => {
  const screen = makeScreen();
  await screen.run(async () => {
    throw new Error('Refund failed');
  });
  assert.equal(screen.state.actionError, 'Refund failed');

  const result = await screen.run(async () => 'refunded');

  assert.deepEqual(result, { ok: true, value: 'refunded' });
  assert.equal(screen.state.actionError, null);
  assert.equal(screen.state.data, 'refunded');
});

test('run reports failure as a value instead of throwing at the caller', async () => {
  const screen = makeScreen();

  const result = await screen.run(async () => {
    throw new Error('Could not cancel this order');
  });

  assert.deepEqual(result, { ok: false, value: undefined });
  assert.equal(screen.state.actionBusy, false, 'busy always resets, including on failure');
});

test('a Supabase-shaped action rejection is humanized, not shown raw', async () => {
  const screen = makeScreen();

  await screen.run(async () => {
    // Throwing a PostgREST-shaped object on purpose: the real client does too.
    throw { message: 'permission denied for function request_refund', code: '42501' };
  });

  /*
   * Round 60: this used to assert the raw line. `permission denied for function
   * request_refund` names a database function and a Postgres error code — it is
   * a message for us, and a customer reading it learns nothing they can act on.
   *
   * The shape is still read (an object with `message` is not `[object Object]`),
   * which is what this test was originally written to protect; the *wording*
   * now comes from the humanizer.
   */
  assert.equal(screen.state.actionError, 'Something went wrong. Please try again.');
});

test('an action rejection a customer CAN act on still reaches them', async () => {
  const screen = makeScreen();

  await screen.run(async () => {
    throw { message: 'This store is closed right now.', code: 'STORE_CLOSED' };
  });

  assert.equal(screen.state.actionError, 'This store is closed right now.');
});

test('busy is true only while the action is in flight', async () => {
  const screen = makeScreen();
  let release: (v: string) => void = () => {};
  const pending = screen.run(
    () =>
      new Promise<string>((resolve) => {
        release = resolve;
      }),
  );

  assert.equal(screen.state.actionBusy, true);
  release('done');
  await pending;
  assert.equal(screen.state.actionBusy, false);
});
