/**
 * Email OTP failures, in words a customer can act on.
 *
 * The login screen used to print Supabase's raw `error.message`, so a customer
 * whose code never arrived read "Email address not authorized" — which sounds
 * like *they* are not allowed to use the app. The real cause is that Supabase's
 * built-in mailer only delivers to members of the project's own organisation,
 * which is our setup problem, not theirs.
 *
 * These tests pin the three things that matter: the failure customers actually
 * hit gets an honest, non-blaming line and does not start the retry cooldown;
 * throttling is distinguishable from a broken mailer; and no raw internal string
 * ever reaches the UI.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../src/core/auth/emailOtpErrors.ts');

test('the failure real customers hit says "not available", not "not authorized"', async () => {
  const { describeEmailOtpError } = await load();

  /* Supabase's own code for "not on the project's team". */
  const byCode = describeEmailOtpError({
    code: 'email_address_not_authorized',
    message: 'Email address not authorized',
    status: 400,
  });
  const byMessage = describeEmailOtpError({ message: 'Email address not authorized' });

  for (const copy of [byCode, byMessage]) {
    assert.match(copy.message, /not available right now/i);
    assert.doesNotMatch(copy.message, /not authorized/i, 'never imply the customer is not allowed');
    assert.match(copy.message, /phone/i, 'must offer the path that works');
    assert.equal(
      copy.retryable,
      false,
      'retrying the same address cannot succeed — do not block on a cooldown',
    );
  }
});

test('throttling is its own message, and asks for patience', async () => {
  const { describeEmailOtpError } = await load();

  for (const err of [
    { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' },
    { message: 'email rate limit exceeded' },
    { message: 'whatever', status: 429 },
  ]) {
    const copy = describeEmailOtpError(err);
    assert.match(copy.message, /wait a few minutes/i);
    assert.equal(copy.retryable, true, 'waiting then retrying does work');
  }
});

test('a broken mailer is not blamed on the customer', async () => {
  const { describeEmailOtpError } = await load();
  const copy = describeEmailOtpError({ message: 'Error sending confirmation email' });
  assert.match(copy.message, /our email service/i, 'the outage is ours, and says so');
  assert.match(copy.message, /could not send/i);
  /* "use your phone number" is a helpful offer, not blame — what must not
   * appear is an accusation about the address itself. */
  assert.doesNotMatch(
    copy.message,
    /address does not look right/i,
    'a mailer outage is not a typo',
  );
});

test('a typo in the address is the one case we can point at the customer', async () => {
  const { describeEmailOtpError } = await load();
  const copy = describeEmailOtpError({
    message: 'Unable to validate email address: invalid format',
  });
  assert.match(copy.message, /does not look right/i);
  assert.match(copy.message, /check it/i);
});

test('an offline device is told it is offline', async () => {
  const { describeEmailOtpError } = await load();
  const copy = describeEmailOtpError({ message: 'TypeError: Failed to fetch' });
  assert.match(copy.message, /internet connection/i);
});

test('no raw Supabase string ever leaks through', async () => {
  const { describeEmailOtpError } = await load();
  const raw = [
    'Email address not authorized',
    'email rate limit exceeded',
    'Error sending confirmation email',
    'Unable to validate email address: invalid format',
    'something new that Supabase added last week: internal_error_xyz',
    '',
  ];
  for (const message of raw) {
    const { message: shown } = describeEmailOtpError({ message });
    assert.ok(shown.length > 0, 'there is always something to show');
    assert.ok(
      /(phone number|try again|check it|wait a few minutes)/i.test(shown),
      `"${shown}" must tell the customer what to do`,
    );
    if (message) assert.notEqual(shown, message, 'the raw string must not be echoed');
  }
});

test('an unknown error still gives an actionable sentence', async () => {
  const { describeEmailOtpError } = await load();
  const copy = describeEmailOtpError({ message: 'internal_error_xyz' });
  assert.match(copy.message, /try again/i);
  assert.match(copy.message, /phone/i);
});

test('OTP lengths are named, not magic numbers in the screen', async () => {
  const { EMAIL_OTP_LENGTH, SMS_OTP_LENGTH } = await load();
  /* Supabase's default email template renders 8 digits; SMS is 6. */
  assert.equal(EMAIL_OTP_LENGTH, 8);
  assert.equal(SMS_OTP_LENGTH, 6);
});
