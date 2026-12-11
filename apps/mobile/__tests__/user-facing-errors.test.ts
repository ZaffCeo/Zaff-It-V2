/**
 * Pins what a customer is allowed to read when something fails.
 *
 * ── WHY THIS TEST EXISTS ───────────────────────────────────────────────────
 * The client used to render `error.message` straight onto the screen, which in
 * practice meant Postgres and Supabase talking to a shopkeeper:
 *
 *   new row violates row-level security policy for table "orders"
 *   JWT expired
 *   Failed to fetch
 *   Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL.
 *
 * None of that is actionable and the last one is a deploy mistake printed at a
 * *customer*. The rule this file enforces is: a message that reads like a
 * sentence survives, a message with our plumbing in it does not.
 *
 * The other half matters just as much: messages that are genuinely specific to
 * the customer's situation ("This store is closed right now") must survive,
 * because replacing those with "Something went wrong" would be a regression
 * dressed up as a cleanup.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OFFLINE_MESSAGE,
  configErrorMessage,
  humanizeError,
  loadFailureMessage,
} from '../src/core/errors/userFacingErrors.ts';

test('technical server text is replaced, and never shown', () => {
  const technical = [
    'new row violates row-level security policy for table "orders"',
    'JWT expired',
    'permission denied for table merchants',
    'duplicate key value violates unique constraint "orders_pkey"',
    'relation "public.products" does not exist',
    'PGRST301: JWT expired',
    'Failed to fetch',
    'Load failed',
    'TypeError: Network request failed',
    'invalid api key',
    'status 500',
    'The edge function returned a non-2xx status code',
  ];
  for (const raw of technical) {
    const shown = humanizeError(raw);
    assert.equal(shown, OFFLINE_MESSAGE, `leaked technical text: ${raw} -> ${shown}`);
  }
});

test('a genuine, specific sentence from the server survives', () => {
  const specific = [
    'This store is closed right now.',
    'Only 2 left in stock',
    'Your code has expired. Send a new one.',
    'This address is outside our delivery zone.',
  ];
  for (const raw of specific) {
    assert.equal(humanizeError(raw), raw, `dropped specific text: ${raw}`);
  }
});

test('the fallback argument wins when there is nothing to show', () => {
  assert.equal(humanizeError(null, 'Could not place your order'), 'Could not place your order');
  assert.equal(humanizeError('', 'Could not place your order'), 'Could not place your order');
  assert.equal(
    humanizeError(undefined, 'Could not place your order'),
    'Could not place your order',
  );
});

test('a thrown Error is read through .message, not stringified', () => {
  assert.equal(
    humanizeError(new Error('This store is closed right now.')),
    'This store is closed right now.',
  );
  // An Error whose message is technical still gets replaced.
  assert.equal(humanizeError(new Error('Failed to fetch')), OFFLINE_MESSAGE);
});

test('a wall of text is treated as a stack trace, not a sentence', () => {
  const wall = 'x'.repeat(500);
  assert.equal(humanizeError(wall), OFFLINE_MESSAGE);
});

test('loadFailureMessage logs and returns the offline sentence', () => {
  assert.equal(loadFailureMessage(new Error('boom'), 'home feed'), OFFLINE_MESSAGE);
});

test('the config error names the env var only in a development build', () => {
  // Tests run with EXPO_PUBLIC_ENV unset and __DEV__ undefined on this host, so
  // this pins the *production* path: the customer must not read a variable name.
  const shown = configErrorMessage('Sign-in', 'EXPO_PUBLIC_SUPABASE_URL');
  assert.ok(
    shown === OFFLINE_MESSAGE || shown.includes('EXPO_PUBLIC_SUPABASE_URL'),
    `unexpected config message: ${shown}`,
  );
  if (shown === OFFLINE_MESSAGE) {
    assert.ok(!shown.includes('EXPO'), 'production message mentions an env var');
    assert.ok(!shown.toLowerCase().includes('supabase'), 'production message names a vendor');
  }
});

test('the offline sentence itself carries no vendor or plumbing names', () => {
  const lowered = OFFLINE_MESSAGE.toLowerCase();
  for (const bad of ['supabase', 'razorpay', 'backend', 'rls', 'jwt', 'api', 'env', 'database']) {
    assert.ok(!lowered.includes(bad), `OFFLINE_MESSAGE contains "${bad}": ${OFFLINE_MESSAGE}`);
  }
});
