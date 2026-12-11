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

test('a healthy probe with an accepted last attempt is reported as clean', () => {
  assert.match(
    verdictFor({ ...healthy, recentAttempts: [{ outcome: 'sent' }] }),
    /accepted by Fast2SMS/,
  );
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
  const verdict = verdictFor({
    ...healthy,
    keyPresent: false,
    walletStatus: undefined,
    funded: undefined,
  });
  assert.match(verdict, /FAST2SMS_API_KEY is missing/);
});

test('dry-run is named, because it silently discards every OTP', () => {
  const verdict = verdictFor({ ...healthy, dryRun: true });
  assert.match(verdict, /SEND_SMS_DRY_RUN/);
});

test('a broken hook secret shape is reported before the wallet', () => {
  const verdict = verdictFor({
    ...healthy,
    hookSecretShape: {
      ok: false,
      hasWhsecPrefix: false,
      decodedBytes: -1,
      hint: 'raw 64-char hex',
    },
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

/**
 * The ledger is what turns this from a config checker into a diagnosis. A clean
 * configuration plus a failing OTP is the actual reported situation, so "clean"
 * alone is not an acceptable answer any more.
 */
test('an empty ledger is reported as no record, not as proof', () => {
  const verdict = verdictFor({ ...healthy, recentAttempts: [], ledgerAvailable: true });
  /**
   * Ledger writes are best-effort and retention is 7 days, so "never reached the
   * function" is a claim the data cannot support. The honest phrasing is "no
   * attempt recorded", and the cause stays open.
   */
  assert.match(verdict, /no attempt has been RECORDED/);
  assert.match(verdict, /not proof/i);
  assert.doesNotMatch(
    verdict,
    /never reached the function/,
    'that is a claim from missing evidence',
  );
});

test('an unreadable ledger is inconclusive, never "nothing arrived"', () => {
  const verdict = verdictFor({
    ...healthy,
    recentAttempts: [],
    ledgerAvailable: false,
    ledgerUnavailableReason: 'ledger read failed (HTTP 503)',
  });
  assert.match(verdict, /could not be read/);
  assert.match(verdict, /unavailable, not empty/);
  assert.doesNotMatch(verdict, /no attempt has been RECORDED/, 'a failed read is not a finding');
});

test('a read-error row is not counted as an attempt', () => {
  const verdict = verdictFor({
    ...healthy,
    recentAttempts: [{ error: 'ledger unreachable' }],
    ledgerAvailable: true,
  });
  assert.match(verdict, /could not be read/);
  assert.doesNotMatch(verdict, /unknown/, 'an error row must not reach the generic branch');
});

test('a signature failure is named as ours, with the fix', () => {
  const verdict = verdictFor({
    ...healthy,
    recentAttempts: [{ outcome: 'signature_failed', upstream_reason: 'Invalid signature' }],
  });
  assert.match(verdict, /SIGNATURE VERIFICATION/);
  assert.match(verdict, /Fast2SMS was never called/);
  /**
   * The endpoint is unauthenticated by design, so a bad-signature row proves only
   * that SOMETHING signed wrong — not that Auth did. The verdict must not assert a
   * mismatch it cannot see, or it will have an operator rotate a working secret.
   */
  assert.match(verdict, /does not record who sent it/);
  assert.match(verdict, /if it was Auth/i);
  assert.doesNotMatch(verdict, /re-copy/, 'never command a secret change from this row alone');
});

test('a rejected attempt surfaces Fast2SMS own reason', () => {
  const verdict = verdictFor({
    ...healthy,
    recentAttempts: [{ outcome: 'rejected', upstream_reason: 'sender id not approved' }],
  });
  assert.match(verdict, /rejected by Fast2SMS/);
  assert.match(verdict, /sender id not approved/);
});

test('an accepted attempt points at delivery, but only for that attempt', () => {
  const verdict = verdictFor({ ...healthy, recentAttempts: [{ outcome: 'sent' }] });
  assert.match(verdict, /RECORDED attempt was accepted/);
  assert.match(verdict, /Pending SMS/, 'acceptance must point at the delivery report');
  assert.match(verdict, /DLT/, 'and at the only reliable Indian route');
  // A config change after that row is invisible here.
  assert.match(verdict, /not the current configuration/);
  assert.match(verdict, /fresh OTP/);
});

test('the live dry-run setting is named before any history is consulted', () => {
  const verdict = verdictFor({ ...healthy, dryRun: true, recentAttempts: [{ outcome: 'sent' }] });
  assert.match(verdict, /SEND_SMS_DRY_RUN/, 'a live setting outranks whatever the last row says');
});

test('a historical dry-run row does not send you to unset an already-unset setting', () => {
  const verdict = verdictFor({
    ...healthy,
    dryRun: false,
    recentAttempts: [{ outcome: 'dry_run' }],
  });
  assert.match(verdict, /predates/);
  assert.doesNotMatch(verdict, /unset it/, 'nothing is left to unset');
  assert.match(verdict, /fresh OTP/, 'the remedy is a new attempt, not a config change');
});

test('a valid config with no history still points at the send test', () => {
  // route=q is what the live config uses; it must stay reachable, not "fixed".
  assert.match(
    verdictFor({ ...healthy, recentAttempts: [], ledgerAvailable: true }),
    /--send/,
    'a valid config must still point at the send test',
  );
});
