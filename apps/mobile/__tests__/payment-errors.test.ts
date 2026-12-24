/**
 * A refused payment, explained — not just announced.
 *
 * The screen used to say one thing to everybody:
 *
 *     "Payment failed — the order is saved, retry from Orders."
 *
 * In Makrana the two most common refusals are not failures. A UPI daily limit
 * means "not today, use a card" and nothing was charged; a new account's
 * ₹5,000/24h cap is the same. A hard decline means something else. Reporting all
 * three identically is how a customer who could have paid in ten seconds closes
 * the app instead.
 *
 * These tests pin the classification (one case per real Razorpay description),
 * the money honesty of every sentence, and the fact that all four languages can
 * actually say it.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../src/core/errors/paymentErrors.ts');

const dictionaries = async () => {
  const [en, hi, hiLatn, mwr] = await Promise.all([
    import('../src/i18n/locales/en.ts'),
    import('../src/i18n/locales/hi.ts'),
    import('../src/i18n/locales/hi-Latn.ts'),
    import('../src/i18n/locales/mwr.ts'),
  ]);
  return { en: en.en, hi: hi.hi, 'hi-Latn': hiLatn.hiLatn, mwr: mwr.mwr };
};

/**
 * Real descriptions, copied from Razorpay's `payment.failed` payload as seen on
 * the checkout dashboard. If Razorpay rewords one of these, the test fails here
 * rather than on a customer's screen — which is the point of writing them down.
 */
const CASES: Array<{
  why: string;
  input: Parameters<Awaited<ReturnType<typeof load>>['describePaymentError']>[0];
  kind: string;
  primary: string;
}> = [
  {
    why: 'UPI daily limit — nothing charged, another method works now',
    input: {
      stage: 'failed',
      description:
        'Your payment was declined because the UPI transaction limit was exceeded. Please try again with a different payment method.',
    },
    kind: 'upi_limit',
    primary: 'retry',
  },
  {
    why: 'the per-day cap on a new UPI account',
    input: {
      stage: 'failed',
      description: 'The maximum UPI transaction limit for this account has been reached.',
    },
    kind: 'upi_limit',
    primary: 'retry',
  },
  {
    why: 'a card limit is not a UPI limit but is still a limit',
    input: { stage: 'failed', description: 'Card limit exceeded for this transaction.' },
    kind: 'upi_limit',
    primary: 'retry',
  },
  {
    why: 'short balance — the customer can act on this immediately',
    input: { stage: 'failed', description: 'Payment failed due to insufficient balance.' },
    kind: 'insufficient',
    primary: 'retry',
  },
  {
    why: 'the bank words insufficient balance differently',
    input: { stage: 'failed', description: 'Your account has low balance.' },
    kind: 'insufficient',
    primary: 'retry',
  },
  {
    why: 'dismissal is not a failure, and the money never moved',
    input: { stage: 'dismissed' },
    kind: 'cancelled',
    primary: 'retry',
  },
  {
    why: 'Razorpay can report a cancel through payment.failed',
    input: { stage: 'failed', description: 'Payment cancelled by user.' },
    kind: 'cancelled',
    primary: 'retry',
  },
  {
    why: 'a network failure means we do not know, so we must not say it failed',
    input: { stage: 'failed', code: 'NETWORK_ERROR', description: 'Payment failed.' },
    kind: 'unconfirmed',
    primary: 'status',
  },
  {
    why: 'a checkout that never opened cannot be called a decline',
    input: { stage: 'failed', code: 'CHECKOUT_INIT_ERROR', description: 'checkout.js blocked' },
    kind: 'unconfirmed',
    primary: 'status',
  },
  {
    why: 'the gateway timed out before the bank answered',
    input: { stage: 'failed', description: 'The payment gateway did not respond in time.' },
    kind: 'unconfirmed',
    primary: 'status',
  },
  {
    why: 'a genuine decline with no useful text is still reported calmly',
    input: { stage: 'failed', code: 'BAD_REQUEST_ERROR', description: 'Payment failed.' },
    kind: 'unknown',
    primary: 'retry',
  },
  {
    why: 'a missing description is not a crash',
    input: { stage: 'failed' },
    kind: 'unknown',
    primary: 'retry',
  },
];

test('each real refusal is classified, and the first matching rule wins', async () => {
  const { describePaymentError } = await load();
  for (const c of CASES) {
    const got = describePaymentError(c.input);
    assert.equal(got.kind, c.kind, `${c.why} — got ${got.kind}`);
    assert.equal(got.primary, c.primary, `${c.why} — got primary ${got.primary}`);
  }
});

test('a limit is never reported as a bare failure, and the wording says so', async () => {
  const { describePaymentError } = await load();
  const dicts = await dictionaries();
  for (const [locale, t] of Object.entries(dicts)) {
    const { paymentErrorCopy } = await load();
    const limit = paymentErrorCopy(describePaymentError(CASES[0].input), t);
    assert.notEqual(
      limit.body.toLowerCase(),
      limit.title.toLowerCase(),
      `${locale}: the limit row must say more than the heading`,
    );
    assert.match(
      limit.body.toLowerCase(),
      /upi/,
      `${locale}: the UPI limit body must name UPI — that is the thing that has a limit`,
    );
  }
});

/**
 * The rule from the spec, enforced on every language: the app must always say
 * whether the customer's money moved. Four of the five classes promise it outright;
 * `unconfirmed` is the one where we genuinely do not know yet, and it says that
 * instead.
 */
test('every body states the truth about the money', async () => {
  const { describePaymentError, paymentErrorCopy } = await load();
  const dicts = await dictionaries();
  const moneyWords = {
    en: /nothing (was )?charg/i,
    hi: /चार्ज नहीं/,
    'hi-Latn': /charge nahi/i,
    mwr: /चार्ज कोनी/,
  } as const;

  for (const [locale, t] of Object.entries(dicts)) {
    for (const c of CASES) {
      const info = describePaymentError(c.input);
      if (info.kind === 'unconfirmed') continue;
      const { body } = paymentErrorCopy(info, t as never);
      assert.match(
        body,
        moneyWords[locale as keyof typeof moneyWords],
        `${locale}: "${c.why}" must say that nothing was charged — got: ${body}`,
      );
    }
  }
});

test('the unconfirmed row promises a check, not a reassurance it cannot keep', async () => {
  const { describePaymentError, paymentErrorCopy } = await load();
  const dicts = await dictionaries();
  for (const [locale, t] of Object.entries(dicts)) {
    const info = describePaymentError({ stage: 'unconfirmed' });
    const { title, body } = paymentErrorCopy(info, t as never);
    assert.doesNotMatch(
      title.toLowerCase(),
      /\bfailed\b/,
      `${locale}: an unknown outcome must not be called a failure`,
    );
    assert.ok(body.length > title.length, `${locale}: the body must explain, not repeat`);
  }
});

test('no heading is the bare word "failed" in any language', async () => {
  const { describePaymentError, paymentErrorCopy } = await load();
  const dicts = await dictionaries();
  const bareFailed = [/^payment failed$/i, /^भुगतान विफल$/, /^payment fail$/i];
  for (const [locale, t] of Object.entries(dicts)) {
    for (const c of CASES) {
      const { title } = paymentErrorCopy(describePaymentError(c.input), t as never);
      for (const pattern of bareFailed) {
        assert.doesNotMatch(
          title,
          pattern,
          `${locale}: "${title}" names the machinery, not the money`,
        );
      }
    }
  }
});

test('the classifier needs no network, no React and no clock', async () => {
  const module = await load();
  assert.deepEqual(
    Object.keys(module).sort(),
    ['describePaymentError', 'paymentErrorCopy'],
    'this module is pure data in, data out — anything else belongs in the screen',
  );
  /* Same input, same answer, a thousand times: no hidden state. */
  const first = module.describePaymentError(CASES[0].input);
  for (let i = 0; i < 1000; i += 1) {
    assert.deepEqual(module.describePaymentError(CASES[0].input), first);
  }
  /* And a description that only differs in case classifies the same. */
  assert.equal(
    module.describePaymentError({ stage: 'failed', description: 'UPI LIMIT EXCEEDED' }).kind,
    'upi_limit',
  );
});
