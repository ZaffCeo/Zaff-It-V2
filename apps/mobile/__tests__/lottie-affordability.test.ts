/**
 * The Lottie affordability policy — the rule that keeps 1.8 MB of WASM off a 3G
 * customer's critical path.
 *
 * The policy is small but it is the kind of small that regresses silently: a
 * refactor that calls `start` directly still animates on wifi, so nothing looks
 * broken while every slow-network customer pays for it again. These tests pin the
 * three decisions (skip on saveData, skip on 2G/3G, otherwise idle) and the one
 * lifecycle rule that is easy to get wrong: cancelling before idle must mean the
 * animation never starts.
 *
 * Pure functions, no DOM — same shape as the other tests in this folder.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decideLottie,
  scheduleLottie,
  type LottieScheduler,
} from '../src/core/platform/lottieAffordability.ts';

test('a connection that asks to be spared is always skipped', () => {
  assert.equal(decideLottie({ saveData: true }), 'skip');
  // saveData wins even when the reported type looks fast.
  assert.equal(decideLottie({ saveData: true, effectiveType: '4g' }), 'skip');
});

test('slow reported connections are skipped, fast ones are deferred', () => {
  for (const type of ['slow-2g', '2g', '3g']) {
    assert.equal(decideLottie({ effectiveType: type }), 'skip', type);
  }
  for (const type of ['4g', '5g', undefined]) {
    assert.equal(decideLottie({ effectiveType: type }), 'when-idle', String(type));
  }
});

test('a device too weak to compile the renderer is skipped', () => {
  // A two-core phone reported ~1.1 s of blocking time compiling the 1.8 MB WASM
  // to animate a sparkle. The still design is the design on that device.
  assert.equal(decideLottie({ effectiveType: '4g' }, { cores: 2 }), 'skip');
  assert.equal(decideLottie({ effectiveType: '4g' }, { cores: 3 }), 'skip');
  assert.equal(decideLottie({ effectiveType: '4g' }, { cores: 4 }), 'when-idle');
  // Unknown core count is not evidence of a weak device.
  assert.equal(decideLottie({ effectiveType: '4g' }, {}), 'when-idle');
});

test('a measured slow downlink is skipped even when the type looks fine', () => {
  assert.equal(decideLottie({ effectiveType: '4g', downlink: 0.8 }), 'skip');
  assert.equal(decideLottie({ effectiveType: '4g', downlink: 6 }), 'when-idle');
});

test('an unknown connection is treated as capable', () => {
  // Safari and some webviews do not implement navigator.connection. Blocking
  // every animation for them would punish the many to protect the few.
  assert.equal(decideLottie(undefined), 'when-idle');
  assert.equal(decideLottie(null), 'when-idle');
});

/** A scheduler that records what was asked of it, and fires on demand. */
function stubScheduler(readyState: string) {
  const calls = { idle: 0, cancelled: [] as number[], loadListeners: 0, unsubscribed: 0 };
  let pending: (() => void) | null = null;
  let nextId = 1;
  const fireLoadListeners: Array<() => void> = [];

  const scheduler: LottieScheduler = {
    readyState: () => readyState,
    onLoad: (cb) => {
      calls.loadListeners += 1;
      fireLoadListeners.push(cb);
      return () => {
        calls.unsubscribed += 1;
      };
    },
    requestIdle: (cb) => {
      calls.idle += 1;
      pending = cb;
      return nextId++;
    },
    cancelIdle: (id) => {
      calls.cancelled.push(id);
      pending = null;
    },
  };

  return {
    scheduler,
    calls,
    idleNow: () => pending?.(),
    fireLoad: () => {
      for (const cb of fireLoadListeners.splice(0)) cb();
    },
  };
}

test('the animation starts only once the page is idle', () => {
  const stub = stubScheduler('complete');
  let started = 0;
  scheduleLottie({ effectiveType: '4g' }, stub.scheduler, () => {
    started += 1;
  });

  assert.equal(stub.calls.idle, 1, 'should have been armed on an idle callback');
  assert.equal(started, 0, 'must not start synchronously');
  stub.idleNow();
  assert.equal(started, 1);
});

test('a page still loading waits for the load event before arming', () => {
  const stub = stubScheduler('loading');
  let started = 0;
  scheduleLottie({ effectiveType: '4g' }, stub.scheduler, () => {
    started += 1;
  });

  assert.equal(stub.calls.idle, 0, 'nothing is scheduled before load');
  assert.equal(stub.calls.loadListeners, 1);
  stub.fireLoad();
  assert.equal(stub.calls.idle, 1);
  stub.idleNow();
  assert.equal(started, 1);
});

test('a skipped connection never even schedules', () => {
  const stub = stubScheduler('complete');
  let started = 0;
  scheduleLottie({ effectiveType: '2g' }, stub.scheduler, () => {
    started += 1;
  });

  assert.equal(stub.calls.idle, 0);
  assert.equal(stub.calls.loadListeners, 0);
  assert.equal(started, 0);
});

test('cancelling before idle means the animation never starts', () => {
  const stub = stubScheduler('complete');
  let started = 0;
  const cancel = scheduleLottie({ effectiveType: '4g' }, stub.scheduler, () => {
    started += 1;
  });
  cancel();
  stub.idleNow();

  assert.equal(started, 0, 'an unmounted player must not compile WASM');
  assert.equal(stub.calls.cancelled.length, 1, 'the idle callback is released, not leaked');
});

test('cancelling before load detaches the load listener', () => {
  const stub = stubScheduler('loading');
  let started = 0;
  const cancel = scheduleLottie({ effectiveType: '4g' }, stub.scheduler, () => {
    started += 1;
  });
  cancel();
  stub.fireLoad();

  assert.equal(stub.calls.unsubscribed, 1);
  assert.equal(stub.calls.idle, 0);
  assert.equal(started, 0);
});
