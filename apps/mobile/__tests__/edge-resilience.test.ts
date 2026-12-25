/**
 * The breaker's state machine, and the deadline that stops one slow provider
 * from becoming one slow checkout.
 *
 * The case that matters is not "does it open after N failures" — it is the two
 * quieter ones: that a half-open circuit lets exactly one trial through (or a
 * recovering provider is hit by the whole burst at once), and that a timeout
 * surfaces as a `TimeoutError` rather than a raw `AbortError` the caller would
 * have to recognise by string.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CircuitBreaker,
  CircuitOpenError,
  fetchWithTimeout,
  TimeoutError,
} from '../../../supabase/functions/_shared/resilience.ts';

const clock = () => {
  let t = 1_000;
  return { now: () => t, advance: (ms: number) => (t += ms) };
};

test('opens after the failure threshold and fails fast without calling the provider', async () => {
  const time = clock();
  const breaker = new CircuitBreaker('razorpay', {
    failureThreshold: 3,
    cooldownMs: 30_000,
    now: time.now,
  });
  let calls = 0;
  const fail = async () => {
    calls += 1;
    throw new Error('connect ECONNRESET');
  };

  for (let i = 0; i < 3; i += 1) await assert.rejects(() => breaker.run(fail));
  assert.equal(breaker.state, 'open');
  assert.equal(calls, 3);

  await assert.rejects(() => breaker.run(fail), CircuitOpenError);
  assert.equal(calls, 3, 'provider was called while the circuit was open');
});

test('one success before the threshold resets the count', async () => {
  const time = clock();
  const breaker = new CircuitBreaker('razorpay', {
    failureThreshold: 3,
    cooldownMs: 30_000,
    now: time.now,
  });
  await assert.rejects(() => breaker.run(async () => Promise.reject(new Error('boom'))));
  await assert.rejects(() => breaker.run(async () => Promise.reject(new Error('boom'))));
  await breaker.run(async () => 'ok');
  await assert.rejects(() => breaker.run(async () => Promise.reject(new Error('boom'))));

  assert.equal(breaker.state, 'closed');
});

test('half-open allows exactly one trial, then a success closes the circuit', async () => {
  const time = clock();
  const breaker = new CircuitBreaker('razorpay', {
    failureThreshold: 1,
    cooldownMs: 10_000,
    now: time.now,
  });
  await assert.rejects(() => breaker.run(async () => Promise.reject(new Error('boom'))));
  assert.equal(breaker.state, 'open');

  time.advance(10_000);
  assert.equal(breaker.state, 'half-open');
  assert.equal(breaker.allow(), true);
  assert.equal(breaker.allow(), false, 'a second trial was allowed while one was in flight');

  breaker.recordSuccess();
  assert.equal(breaker.state, 'closed');
  assert.equal(breaker.allow(), true);
});

test('a failed half-open trial reopens for a full cooldown', async () => {
  const time = clock();
  const breaker = new CircuitBreaker('razorpay', {
    failureThreshold: 1,
    cooldownMs: 10_000,
    now: time.now,
  });
  await assert.rejects(() => breaker.run(async () => Promise.reject(new Error('boom'))));
  time.advance(10_000);
  await assert.rejects(() => breaker.run(async () => Promise.reject(new Error('still down'))));

  assert.equal(breaker.state, 'open');
  time.advance(9_999);
  assert.equal(breaker.state, 'open');
  time.advance(1);
  assert.equal(breaker.state, 'half-open');
});

test('one provider being down does not open another provider', async () => {
  const time = clock();
  const razorpay = new CircuitBreaker('razorpay', { failureThreshold: 1, now: time.now });
  const llm = new CircuitBreaker('llm', { failureThreshold: 1, now: time.now });

  await assert.rejects(() => razorpay.run(async () => Promise.reject(new Error('down'))));
  assert.equal(razorpay.state, 'open');
  assert.equal(llm.state, 'closed');
  assert.equal(await llm.run(async () => 'ok'), 'ok');
});

test('fetchWithTimeout rejects with TimeoutError when the provider hangs', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = ((_input: unknown, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchWithTimeout('https://api.razorpay.com/v1/orders', { method: 'POST' }, 25),
      (err: unknown) => err instanceof TimeoutError && err.timeoutMs === 25,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test('fetchWithTimeout forwards method, headers and body, and returns the response', async () => {
  const original = globalThis.fetch;
  let seen: RequestInit | undefined;
  globalThis.fetch = ((_input: unknown, init?: RequestInit) => {
    seen = init;
    return Promise.resolve(new Response('{"id":"order_x"}', { status: 200 }));
  }) as typeof fetch;

  try {
    const res = await fetchWithTimeout(
      'https://api.razorpay.com/v1/orders',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"amount":100}' },
      1_000,
    );
    assert.equal(res.status, 200);
    assert.equal(seen?.method, 'POST');
    assert.equal((seen?.headers as Record<string, string>)['Content-Type'], 'application/json');
    assert.equal(seen?.body, '{"amount":100}');
    assert.ok(seen?.signal, 'no abort signal was attached');
  } finally {
    globalThis.fetch = original;
  }
});

test('fetchWithTimeout rethrows a real network error unchanged', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchWithTimeout('https://api.razorpay.com/v1/orders', {}, 1_000),
      (err: unknown) => err instanceof TypeError && !(err instanceof TimeoutError),
    );
  } finally {
    globalThis.fetch = original;
  }
});
