/**
 * Email OTP failures, in words a customer can act on — in their language.
 *
 * The login screen used to print Supabase's raw `error.message`, so a customer whose code
 * never arrived read "Email address not authorized" — which sounds like *they* are not
 * allowed to use the app. The real cause is that Supabase's built-in mailer only delivers
 * to members of the project's own organisation, which is our setup problem, not theirs.
 *
 * Since this week the module classifies and the dictionary speaks: `describeEmailOtpError`
 * returns a reason code, `otpErrorCopy(reason, t)` returns the sentence. These tests pin
 * both halves — the classification (including the cooldown rule that hangs off
 * `retryable`) and the promise that every reason has copy in every language.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../src/core/auth/emailOtpErrors.ts');
const dictionaries = async () => {
  const [en, hi, hiLatn, mwr] = await Promise.all([
    import('../src/i18n/locales/en.ts'),
    import('../src/i18n/locales/hi.ts'),
    import('../src/i18n/locales/hi-Latn.ts'),
    import('../src/i18n/locales/mwr.ts'),
  ]);
  return { en: en.en, hi: hi.hi, 'hi-Latn': hiLatn.hiLatn, mwr: mwr.mwr };
};

const REASONS = [
  'not_authorized',
  'rate_limited',
  'send_failed',
  'bad_address',
  'offline',
  'unknown',
] as const;

test('the failure real customers hit is classified as not_authorized, and retrying is pointless', async () => {
  const { describeEmailOtpError } = await load();

  /* Supabase's own code for "not on the project's team". */
  const byCode = describeEmailOtpError({
    code: 'email_address_not_authorized',
    message: 'Email address not authorized',
    status: 400,
  });
  const byMessage = describeEmailOtpError({ message: 'Email address not authorized' });

  for (const copy of [byCode, byMessage]) {
    assert.equal(copy.reason, 'not_authorized');
    assert.equal(
      copy.retryable,
      false,
      'retrying the same address cannot succeed — do not start the 60s cooldown',
    );
  }
});

test('the four outcomes a customer can act on differently are told apart', async () => {
  const { describeEmailOtpError } = await load();

  assert.equal(
    describeEmailOtpError({ code: 'over_email_send_rate_limit' }).reason,
    'rate_limited',
  );
  assert.equal(describeEmailOtpError({ message: 'whatever', status: 429 }).reason, 'rate_limited');
  assert.equal(
    describeEmailOtpError({ message: 'Error sending confirmation email' }).reason,
    'send_failed',
  );
  assert.equal(
    describeEmailOtpError({ message: 'Unable to validate email address: invalid format' }).reason,
    'bad_address',
  );
  assert.equal(describeEmailOtpError({ message: 'TypeError: Failed to fetch' }).reason, 'offline');
  assert.equal(describeEmailOtpError({ message: 'internal_error_xyz' }).reason, 'unknown');
  assert.equal(describeEmailOtpError({ message: '' }).reason, 'unknown');
});

test('every reason has a sentence in every language, and they differ', async () => {
  /*
   * The whole point of the split: the classifier cannot answer in English any more. If a
   * reason ever lands in the Devanagari columns as the English string, a locked-out
   * customer is back to reading the language they came to avoid.
   */
  const { otpErrorCopy } = await load();
  const dicts = await dictionaries();

  for (const reason of REASONS) {
    const english = otpErrorCopy(reason, dicts.en);
    assert.ok(english.trim().length > 0, `${reason}: empty English copy`);
    for (const [language, dict] of Object.entries(dicts)) {
      if (language === 'en') continue;
      const copy = otpErrorCopy(reason, dict as typeof dicts.en);
      assert.ok(copy.trim().length > 0, `${reason}: empty ${language} copy`);
      if (language === 'hi' || language === 'mwr') {
        assert.notEqual(copy, english, `${reason}: ${language} still holds the English sentence`);
      }
    }
  }
});

test('the not-authorized sentence is honest, offers phone sign-in, and never blames', async () => {
  const { otpErrorCopy } = await load();
  const { en } = await dictionaries();
  const copy = otpErrorCopy('not_authorized', en);

  assert.match(copy, /not available right now/i);
  assert.doesNotMatch(copy, /not authorized/i, 'never imply the customer is not allowed');
  assert.match(copy, /phone/i, 'must offer the path that works');
});

test('a broken mailer is not blamed on the customer, and a typo is', async () => {
  const { otpErrorCopy } = await load();
  const { en } = await dictionaries();

  const outage = otpErrorCopy('send_failed', en);
  assert.match(outage, /our email service/i, 'the outage is ours, and says so');
  assert.doesNotMatch(outage, /address does not look right/i, 'a mailer outage is not a typo');

  const typo = otpErrorCopy('bad_address', en);
  assert.match(typo, /does not look right/i);
  assert.match(typo, /check it/i);
});

test('no raw Supabase string ever reaches the screen', async () => {
  /*
   * The sentence now comes from the dictionary, so the guarantee is structural: the raw
   * message is only ever *matched*, never returned. Asserted anyway, because the next
   * person to add a branch could reach for `error.message` out of convenience.
   */
  const { describeEmailOtpError, otpErrorCopy } = await load();
  const { en } = await dictionaries();
  const raw = [
    'Email address not authorized',
    'email rate limit exceeded',
    'Error sending confirmation email',
    'Unable to validate email address: invalid format',
    'something new that Supabase added last week: internal_error_xyz',
  ];

  for (const message of raw) {
    const { reason } = describeEmailOtpError({ message });
    const shown = otpErrorCopy(reason, en);
    assert.ok(
      /(phone number|try again|check it|wait a few minutes)/i.test(shown),
      `"${shown}" must tell the customer what to do`,
    );
    assert.notEqual(shown, message, 'the raw string must not be echoed');
  }
});

test('OTP lengths are named, not magic numbers in the screen', async () => {
  const { EMAIL_OTP_LENGTH, SMS_OTP_LENGTH } = await load();
  /* Both email and SMS are 6 digits (Supabase Email OTP Length = 6). */
  assert.equal(EMAIL_OTP_LENGTH, 6);
  assert.equal(SMS_OTP_LENGTH, 6);
});
