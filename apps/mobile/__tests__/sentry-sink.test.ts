/**
 * Crash transport, tested without a network.
 *
 * The promises: a bad DSN leaves the app alone, only errors leave the device, a phone
 * number never does, and a render loop cannot spend the month's quota in a minute.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createCrashTransport, parseDsn } from '../src/core/logging/sentrySink.ts';

const DSN = 'https://abc123@o42.ingest.us.sentry.io/999';

test('a DSN is split into its store endpoint and public key', () => {
  assert.deepEqual(parseDsn(DSN), {
    endpoint: 'https://o42.ingest.us.sentry.io/api/999/store/',
    key: 'abc123',
  });
});

test('a malformed DSN is ignored rather than thrown at boot', () => {
  for (const bad of [undefined, null, '', 'not-a-url', 'https://o42.sentry.io/notanumber']) {
    assert.equal(parseDsn(bad), null);
  }
});

test('with no DSN the transport does nothing at all', () => {
  const calls: unknown[] = [];
  const transport = createCrashTransport({
    dsn: undefined,
    environment: 'production',
    appVersion: '1.0.0',
    fetchImpl: ((...args: unknown[]) => {
      calls.push(args);
      return Promise.resolve(new Response(''));
    }) as typeof fetch,
  });
  transport.sink('error', ['boom']);
  assert.equal(calls.length, 0);
});

test('only errors are shipped; warnings stay on the device', () => {
  const bodies: string[] = [];
  const transport = createCrashTransport({
    dsn: DSN,
    environment: 'production',
    appVersion: '1.0.0',
    fetchImpl: ((_url: string, init: { body: string }) => {
      bodies.push(init.body);
      return Promise.resolve(new Response(''));
    }) as unknown as typeof fetch,
  });
  transport.sink('warn', ['just a warning']);
  transport.sink('error', ['real failure']);
  assert.equal(bodies.length, 1);
  assert.match(bodies[0]!, /real failure/);
});

test('a phone number in an error message is redacted before it leaves', () => {
  let body = '';
  const transport = createCrashTransport({
    dsn: DSN,
    environment: 'production',
    appVersion: '1.0.0',
    fetchImpl: ((_url: string, init: { body: string }) => {
      body = init.body;
      return Promise.resolve(new Response(''));
    }) as unknown as typeof fetch,
  });
  transport.sink('error', ['otp send failed for 9876543210']);
  assert.ok(!body.includes('9876543210'), `leaked a phone number: ${body}`);
  assert.match(body, /9876•••210/);
});

test('a render loop is capped at the per-minute budget', () => {
  const sent: string[] = [];
  let clock = 1_000_000;
  const transport = createCrashTransport({
    dsn: DSN,
    environment: 'production',
    appVersion: '1.0.0',
    perMinute: 3,
    now: () => clock,
    fetchImpl: ((_url: string, init: { body: string }) => {
      sent.push(init.body);
      return Promise.resolve(new Response(''));
    }) as unknown as typeof fetch,
  });
  for (let i = 0; i < 100; i += 1) transport.sink('error', [`loop ${i}`]);
  assert.equal(sent.length, 3);
  assert.equal(transport.dropped(), 97);

  clock += 61_000; // next minute
  transport.sink('error', ['after the window']);
  assert.equal(sent.length, 4);
});

test('a failed POST is counted, not thrown', async () => {
  const transport = createCrashTransport({
    dsn: DSN,
    environment: 'production',
    appVersion: '1.0.0',
    fetchImpl: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
  });
  transport.sink('error', ['offline crash']);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(transport.dropped(), 1);
});
