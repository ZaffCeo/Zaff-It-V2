/**
 * Razorpay config resolution — pins the boot-crash fix.
 *
 * Bug this guard exists for: `RAZORPAY_KEY_ID` used to be a module-level const
 * that threw when `EXPO_PUBLIC_ENV=production` and `EXPO_PUBLIC_RAZORPAY_KEY_ID`
 * was unset. `razorpayCheckout.ts` is reachable from the navigator import graph,
 * so that throw white-screened the WHOLE app at boot — every route, not just
 * checkout — for a value only needed once the payment sheet opens.
 *
 * Both halves must hold:
 *   1. importing the module never throws, whatever the env says;
 *   2. a production build still refuses to hand out the test key (fail-closed).
 *
 * Each case imports a fresh module instance (cache-busting query) because ES
 * modules are memoised — otherwise the first case's resolved key leaks into the
 * rest and every assertion after it is meaningless.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const ENV = process.env as Record<string, string | undefined>;
const KEYS = ['EXPO_PUBLIC_RAZORPAY_KEY_ID', 'EXPO_PUBLIC_ENV'] as const;
const MODULE = '../src/integrations/razorpay/checkout.ts';

type RazorpayModule = typeof import('../src/integrations/razorpay/checkout.ts');

let seq = 0;
/** Fresh copy of the module for the current env (ES modules are memoised). */
function load(): Promise<RazorpayModule> {
  seq += 1;
  return import(`${MODULE}?case=${seq}`);
}

async function withEnv(
  overrides: Partial<Record<(typeof KEYS)[number], string>>,
  fn: () => Promise<void>,
): Promise<void> {
  const saved = Object.fromEntries(KEYS.map((k) => [k, ENV[k]]));
  for (const k of KEYS) delete ENV[k];
  Object.assign(ENV, overrides);
  try {
    await fn();
  } finally {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete ENV[k];
      else ENV[k] = saved[k];
    }
  }
}

test('importing the module is safe in a production build with no key', async () => {
  // The load itself is the assertion: a module-scope throw would crash before
  // the next line, which is exactly the boot white-screen we shipped.
  await withEnv({ EXPO_PUBLIC_ENV: 'production' }, async () => {
    await assert.doesNotReject(load);
  });
});

test('production + configured key returns that key', async () => {
  await withEnv(
    { EXPO_PUBLIC_ENV: 'production', EXPO_PUBLIC_RAZORPAY_KEY_ID: 'rzp_live_ABC123' },
    async () => {
      const m = await load();
      assert.equal(m.isCheckoutConfigured(), true);
      assert.equal(m.getRazorpayKeyId(), 'rzp_live_ABC123');
    },
  );
});

test('production + no key fails CLOSED at access time, not import time', async () => {
  await withEnv({ EXPO_PUBLIC_ENV: 'production' }, async () => {
    const m = await load();
    assert.equal(m.isCheckoutConfigured(), false);
    assert.throws(() => m.getRazorpayKeyId(), /EXPO_PUBLIC_RAZORPAY_KEY_ID missing/);
  });
});

test('dev without a key falls back to the test key', async () => {
  await withEnv({}, async () => {
    const m = await load();
    assert.equal(m.isCheckoutConfigured(), true);
    assert.match(m.getRazorpayKeyId(), /^rzp_test_/);
  });
});
