/**
 * Pins the passkey error translation.
 *
 * This mapping is the whole difference between a customer seeing "passkey_disabled"
 * and seeing "Passkeys are not enabled on Zaff-It yet. Our team is turning them on."
 * Nothing else in the app explains a failed passkey, so a regression here turns
 * every passkey failure into a dead end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { friendlyPasskeyError } from '../src/screens/customer/account/passkeyErrors.ts';

test('a disabled backend is explained, not quoted', () => {
  for (const code of ['passkey_disabled', 'webauthn_disabled', 'passkeys_not_enabled']) {
    const msg = friendlyPasskeyError('unexpected_failure', code);
    assert.match(msg, /not enabled on Zaff-It yet/, `${code} was not translated`);
  }
});

test('a message-only signal is caught when there is no code', () => {
  const msg = friendlyPasskeyError('WebAuthn not enabled for this project');
  assert.match(msg, /not enabled on Zaff-It yet/);
});

test('an already-registered authenticator points at sign-in', () => {
  for (const raw of [
    'credential previously_registered',
    'This authenticator is already registered',
    'duplicate credential',
  ]) {
    assert.match(friendlyPasskeyError(raw), /already has a passkey/, `${raw} was not translated`);
  }
});

test('an unsupported device or a dismissed prompt is stated plainly', () => {
  for (const raw of [
    'webauthn_not_supported',
    'Browser does not support WebAuthn',
    'NotAllowedError: operation timed out',
    'SecurityError',
  ]) {
    assert.match(
      friendlyPasskeyError(raw),
      /cannot use passkeys right now/,
      `${raw} was not translated`,
    );
  }
});

test('unknown errors keep the server text rather than guessing', () => {
  const raw = 'Something the mapping has never seen';
  assert.equal(friendlyPasskeyError(raw), raw);
});

test('an empty code does not accidentally match', () => {
  // `${code ?? ''} ${raw}` — a null code must not create a false positive.
  assert.equal(friendlyPasskeyError('network error', null), 'network error');
  assert.equal(friendlyPasskeyError('network error', ''), 'network error');
});
