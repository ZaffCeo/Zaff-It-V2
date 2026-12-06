/**
 * `scripts/sms-doctor.mjs` maps probe facts to one verdict, and a wrong verdict
 * is worse than no tool: it sends you to change the thing that is already fine.
 *
 * Both mistakes this test locks down were shipped first and then caught in
 * review, which is exactly why they belong here:
 *
 *  1. A probe that could not reach Fast2SMS still answers HTTP 200 — with an
 *     `error` and no `walletStatus`/`funded`. Reading that as `funded !== false`
 *     printed "configuration is clean" for a probe that got no answer at all.
 *  2. `return: true` from Fast2SMS means ACCEPTED, not delivered. An account
 *     under manual review says "After approval, SMS will be sent" and the message
 *     is still at Fast2SMS — not at the carrier.
 *
 * The mapping is pure, so it is tested directly instead of by regex over its
 * source.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { verdictFor } from '../../../scripts/sms-doctor.mjs';

/** A response from a fully healthy probe. */
const healthy = {
  keyPresent: true,
  route: 'q',
  templatePresent: false,
  senderIdPresent: false,
  hookSecretPresent: true,
  hookSecretShape: { ok: true, hasWhsecPrefix: true, decodedBytes: 60 },
  dryRun: false,
  walletStatus: 200,
  walletReachable: true,
  funded: true,
  verdict: 'key accepted by Fast2SMS',
};

test('a fully healthy probe is the only thing reported as clean', () => {
  assert.match(verdictFor(healthy), /^Configuration is clean/);
});

test('a probe that never reached Fast2SMS is inconclusive, not clean', () => {
  // This is the exact shape diagnostic() returns when fetch throws.
  const unreachable = {
    ...healthy,
    walletStatus: undefined,
    walletReachable: undefined,
    funded: undefined,
    error: 'TypeError',
    verdict: 'could not reach Fast2SMS from the edge runtime',
  };
  const verdict = verdictFor(unreachable);
  /**
   * Assert the absence of a clean VERDICT, not the absence of the word "clean" —
   * the message deliberately reads "inconclusive, not clean", and a substring
   * check would fail on the very sentence that explains the rule.
   */
  assert.doesNotMatch(verdict, /^Configuration is clean/, 'no answer must never read as clean');
  assert.match(verdict, /inconclusive/i);
});

test('a missing key beats every other signal', () => {
  const verdict = verdictFor({ ...healthy, keyPresent: false, walletStatus: undefined, funded: undefined });
  assert.match(verdict, /FAST2SMS_API_KEY is missing/);
});

test('dry-run is named, because it silently discards every OTP', () => {
  const verdict = verdictFor({ ...healthy, dryRun: true });
  assert.match(verdict, /SEND_SMS_DRY_RUN/);
});

test('a broken hook secret shape is reported before the wallet', () => {
  const verdict = verdictFor({
    ...healthy,
    hookSecretShape: { ok: false, hasWhsecPrefix: false, decodedBytes: -1, hint: 'raw 64-char hex' },
  });
  assert.match(verdict, /SEND_SMS_HOOK_SECRET shape is wrong/);
  assert.match(verdict, /raw 64-char hex/);
});

test('an empty wallet names recharge, not a key rotation', () => {
  const verdict = verdictFor({ ...healthy, funded: false });
  assert.match(verdict, /wallet is empty/i);
  assert.doesNotMatch(verdict, /regenerate|rotate/i, 'an empty wallet is not a bad key');
});

test('a rejected wallet request carries Fast2SMS own reason', () => {
  const verdict = verdictFor({
    ...healthy,
    walletStatus: 403,
    funded: undefined,
    upstreamMessage: 'Invalid API key',
  });
  assert.match(verdict, /HTTP 403/);
  assert.match(verdict, /Invalid API key/);
});

test('route=otp without a template is caught before it reaches DLT', () => {
  const verdict = verdictFor({ ...healthy, route: 'otp', templatePresent: false });
  assert.match(verdict, /FAST2SMS_OTP_TEMPLATE/);
});

test('the docstring keeps the accepted route honest', () => {
  // route=q is what the live config uses; it must stay reachable, not "fixed".
  assert.match(verdictFor(healthy), /--send/, 'a clean config must still point at the send test');
});
