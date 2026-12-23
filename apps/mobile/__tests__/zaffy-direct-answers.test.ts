/**
 * The two questions Zaffy answers with no model at all.
 *
 * `_shared/directAnswers.ts` exists to remove a model round from the wallet and
 * offers questions. The risk it introduces is not "does it work" but "does it
 * print the wrong number", so every test here is about what the copy is allowed
 * to claim:
 *
 *   - spendable coins are printed exactly, and expired coins are never called
 *     spendable (a customer told they can spend expired coins is a refund
 *     complaint);
 *   - an offer's terms are quoted from its own row, truncated — never the
 *     discount, which the table does not hold;
 *   - a row we do not understand returns null, which sends the request back to
 *     the model. A slow answer beats a wrong one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/directAnswers.ts');

const LANGS = ['en', 'hi', 'mwr', 'hi-Latn'] as const;

test('the wallet question maps to the wallet tool, and only for a customer', async () => {
  const { directPlan } = await load();
  assert.equal(directPlan('mera wallet kitna hai', 'customer', 'user'), 'get_my_wallet');
  assert.equal(directPlan('wallet me kitne coin hai', 'customer', 'user'), 'get_my_wallet');
  assert.equal(directPlan('aaj kya offer hai', 'customer', 'user'), 'get_offers');
  assert.equal(directPlan('coupon kaise lagaye', 'customer', 'user'), 'get_offers');

  /* No wallet exists without a signed-in user, and a merchant's "wallet" is a
   * different table. Both must fall through to the normal path. */
  assert.equal(directPlan('mera wallet kitna hai', 'customer', 'anon'), null);
  assert.equal(directPlan('mera wallet kitna hai', 'merchant', 'user'), null);
  /* Questions that need a choice stay with the model. */
  assert.equal(directPlan('mera order kahan hai', 'customer', 'user'), null);
  assert.equal(directPlan('delivery charge kitna hai', 'customer', 'user'), null);
});

test('the spendable number is printed exactly, in every language', async () => {
  const { formatWalletAnswer } = await load();
  for (const language of LANGS) {
    const answer = formatWalletAnswer(
      { zcoin_spendable: 120, zcoin_unlocked_estimate: 120, zcoin_expired_recent: 0 },
      language,
    );
    assert.ok(answer, `${language}: expected an answer`);
    assert.match(answer, /120/, `${language}: the balance must appear verbatim`);
    assert.doesNotMatch(answer, /NaN|undefined|null/, `${language}: placeholder leaked into copy`);
  }
});

test('expired coins are reported and never described as spendable', async () => {
  const { formatWalletAnswer } = await load();
  const answer = formatWalletAnswer(
    { zcoin_spendable: 0, zcoin_unlocked_estimate: 40, zcoin_expired_recent: 40 },
    'en',
  );
  assert.ok(answer);
  /* Zero spendable is a real answer: coins exist but have expired, so the
   * customer deserves the reason rather than "your wallet is empty". */
  assert.match(answer, /No Z-Coins are spendable/i);
  assert.match(answer, /40 coins expired/i);
  assert.doesNotMatch(answer, /ready to spend/i);
});

test('a row we do not understand returns null instead of a guess', async () => {
  const { formatWalletAnswer } = await load();
  assert.equal(formatWalletAnswer(null, 'en'), null);
  assert.equal(formatWalletAnswer({}, 'en'), null);
  assert.equal(formatWalletAnswer({ zcoin_spendable: 'many' }, 'en'), null);
  /* A float is floored, never rounded up: 12.9 spendable is 12. */
  assert.match(formatWalletAnswer({ zcoin_spendable: 12.9 }, 'en')!, /12 Z-Coins/);
});

test('offers are listed with their own terms, capped', async () => {
  const { formatOffersAnswer, OFFER_LIST_LIMIT } = await load();
  const offers = Array.from({ length: 6 }, (_, i) => ({
    title: `Offer ${i + 1}`,
    description: 'Rs 50 off on orders above Rs 499',
    ends_at: '2026-12-31T18:29:59+00:00',
  }));
  const answer = formatOffersAnswer({ offers }, 'en');
  assert.ok(answer);
  for (let i = 1; i <= OFFER_LIST_LIMIT; i++) assert.match(answer, new RegExp(`Offer ${i}\\b`));
  assert.doesNotMatch(
    answer,
    new RegExp(`Offer ${OFFER_LIST_LIMIT + 1}\\b`),
    'the list must be capped',
  );
  assert.match(answer, /till 31 Dec/, 'the end date is what makes an offer actionable');
  /* The discount lives at checkout; the row does not carry a number we could
   * quote safely, and the copy must not pretend otherwise. */
  assert.match(answer, /checkout/);
});

test('no live offers is an answer, not an empty list', async () => {
  const { formatOffersAnswer } = await load();
  const answer = formatOffersAnswer({ offers: [] }, 'en');
  assert.ok(answer);
  assert.match(answer, /No offers are live/i);
  assert.equal(formatOffersAnswer({}, 'en'), null);
  assert.equal(formatOffersAnswer({ offers: 'none' }, 'en'), null);
});

test('a long description is cut, not summarised', async () => {
  const { formatOffersAnswer, OFFER_DESCRIPTION_LIMIT } = await load();
  const long = 'a'.repeat(OFFER_DESCRIPTION_LIMIT + 50);
  const answer = formatOffersAnswer({ offers: [{ title: 'Big', description: long }] }, 'en');
  assert.ok(answer);
  assert.ok(answer.includes('…'), 'a cut must be visible as a cut');
  assert.ok(!answer.includes(long), 'the whole description must not be pasted');
});
