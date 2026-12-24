/**
 * How often does a routine question avoid the model? This test answers it.
 *
 * The founder's thesis is "Zaffy = India ka pahla smartest shopping assistant",
 * with pre-saved answers for common questions so routine asks never reach an
 * LLM. That claim is only worth anything if it is measured, so this test runs a
 * written-down sample of real phrasings through the real matcher and prints:
 *
 *     FAQ cheap-path: dev 144/144 (100.0%), holdout 35/35 (100.0%), misroutes 0
 *
 * Two floors are enforced and both only ever move up:
 *
 *   * the dev set must stay at 100% — every line in it was a miss that got fixed,
 *     so a drop is a regression in routing;
 *   * the holdout must stay above the number it scored *before* it was touched
 *     (see the history below), because that is the last honest estimate of what
 *     a customer who has never been seen gets.
 *
 * Misroutes are separate and must be zero in both: a miss costs a model call, a
 * misroute gives a confident wrong answer ("paise kab tak wapas milenge" was
 * answered with the cash-on-delivery line).
 *
 * ── HISTORY (append, never rewrite) ────────────────────────────────────────
 * round 15: holdout #1 written, scored 64.4% (29/45) untouched. 13 misses and 3
 *           misroutes fixed, lines moved to the dev set.
 * round 15: holdout #2 written fresh, scored 80.0% (28/35) after two principled
 *           fixes (`delivary` → `delivery` normalisation; `paise kab` removed
 *           from COD). Its 7 remaining misses were then fixed too.
 *
 * Next round: write a *new* holdout. This one has been seen.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FAQ_CORPUS,
  FAQ_CORPUS_HOLDOUT,
  scoreFaqCorpus,
} from '../../../supabase/functions/_shared/faq-corpus.ts';

const load = async () => import('../../../supabase/functions/_shared/faq.ts');

/** Measured before the last round of fixes; the floor, not the target. */
const HOLDOUT_FLOOR = 0.8;

test('the dev set is fully routed, and prints the number', async () => {
  const { matchFaq, matchLiveTopic } = await load();
  const score = scoreFaqCorpus(matchFaq, matchLiveTopic, FAQ_CORPUS);

  for (const miss of score.missed) {
    assert.fail(`dev miss: "${miss.q}" (expected ${miss.topic})`);
  }
  for (const m of score.misrouted) {
    assert.fail(`dev misroute: "${m.case.q}" → ${m.got} (expected ${m.case.topic})`);
  }
  assert.equal(score.rate, 1, 'the dev set is the list of fixed misses; it may not regress');
});

test('the holdout stays above the rate it scored before it was touched', async () => {
  const { matchFaq, matchLiveTopic } = await load();
  const dev = scoreFaqCorpus(matchFaq, matchLiveTopic, FAQ_CORPUS);
  const holdout = scoreFaqCorpus(matchFaq, matchLiveTopic, FAQ_CORPUS_HOLDOUT);

  // Visible in CI logs, so the number is a fact rather than a claim.
  console.log(
    `FAQ cheap-path: dev ${dev.routed}/${dev.total} (${(dev.rate * 100).toFixed(1)}%), ` +
      `holdout ${holdout.routed}/${holdout.total} (${(holdout.rate * 100).toFixed(1)}%), ` +
      `misroutes ${dev.misrouted.length + holdout.misrouted.length}`,
  );

  assert.equal(
    dev.misrouted.length + holdout.misrouted.length,
    0,
    'a wrong canned answer is worse than a model call',
  );
  assert.ok(
    holdout.rate >= HOLDOUT_FLOOR,
    `holdout fell to ${(holdout.rate * 100).toFixed(1)}% from a ${(HOLDOUT_FLOOR * 100).toFixed(0)}% floor`,
  );
});

test('a refund question is not answered with the cash-on-delivery line', async () => {
  const { matchFaq, matchLiveTopic } = await load();
  /*
   * The regression this corpus found first. COD carried the pattern `paise kab`,
   * which matches "paise kab tak wapas milenge" — money *coming back*, answered
   * as money *paid on arrival*.
   */
  const hit = matchFaq('paise kab tak wapas milenge', 'hi-Latn');
  assert.equal(hit, null, 'refunds need the order, not copy');
  assert.equal(matchLiveTopic('paise kab tak wapas milenge'), 'returns');
});

test('the spellings customers actually type are normalised, not enumerated', async () => {
  const { normaliseForFaq, matchFaq } = await load();
  assert.equal(normaliseForFaq('Delivary charge?'), 'delivery charge');
  assert.equal(normaliseForFaq('delivry kitni hai'), 'delivery kitni hai');
  assert.equal(matchFaq('delivary charge kitna hai', 'hi-Latn')?.entry.topic, 'delivery_fee');
});

test('product searches and small talk stay out of the canned answers', async () => {
  const { matchFaq } = await load();
  for (const q of ['bread hai kya', '1 kg chawal ka rate batao', 'hmm', 'kaun ho tum']) {
    assert.equal(matchFaq(q, 'hi-Latn'), null, `"${q}" must not get a canned answer`);
  }
});
