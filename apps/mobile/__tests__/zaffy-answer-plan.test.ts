/**
 * How much of Zaffy runs without a model call, measured over the 179-question
 * corpus rather than asserted in a document.
 *
 * `routeAnswer` is the cost order the edge function follows: greeting, identity,
 * canned FAQ, catalogue lookup, tool, model. This test pins both the *split* and
 * the *guards* — a split can look healthy while the wrong questions are being
 * answered from copy, which is worse than spending a call.
 *
 * Measured on 2026-12-24 over FAQ_CORPUS + FAQ_CORPUS_HOLDOUT (179 questions):
 *   free:faq        103   57.5%
 *   tool             49   27.4%
 *   catalogue        15    8.4%
 *   free:identity     5    2.8%
 *   model             5    2.8%
 *   free:greeting     2    1.1%
 * So 69.8% are answered with no API at all, and 97.2% need no model round.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  freeAnswer,
  routeAnswer,
  type PlanContext,
} from '../../../supabase/functions/_shared/answerPlan.ts';
import { FAQ_CORPUS, FAQ_CORPUS_HOLDOUT } from '../../../supabase/functions/_shared/faq-corpus.ts';
import { productQuery } from '../../../supabase/functions/_shared/productAnswers.ts';

const SRC = join(import.meta.dirname, '..', '..', '..');
const EDGE = readFileSync(
  join(SRC, 'supabase', 'functions', 'zaffy-ai-assistant', 'index.ts'),
  'utf8',
);

const customer = (over: Partial<PlanContext> = {}): PlanContext => ({
  historyLength: 0,
  role: 'customer',
  hourIst: 11,
  language: 'hi-Latn',
  ...over,
});

test('the corpus is answered without a model 97% of the time', () => {
  const all = [...FAQ_CORPUS, ...FAQ_CORPUS_HOLDOUT];
  let zeroApi = 0;
  let model = 0;
  for (const c of all) {
    const plan = routeAnswer(c.q, customer({ language: c.lang }));
    if (plan.route === 'free' || plan.route === 'catalogue') zeroApi++;
    if (plan.route === 'model') model++;
  }
  const zeroPct = (zeroApi / all.length) * 100;
  const modelPct = (model / all.length) * 100;
  console.log(
    `Zaffy plan: ${all.length} questions — ${zeroPct.toFixed(1)}% no API, ${modelPct.toFixed(1)}% model`,
  );

  /* Floors, not targets: these may improve, never regress. */
  assert.ok(zeroPct >= 65, `zero-API coverage fell to ${zeroPct.toFixed(1)}%`);
  assert.ok(modelPct <= 5, `${modelPct.toFixed(1)}% of questions reach a model; the ceiling is 5%`);
});

test('the five model questions are ones a row cannot answer', () => {
  /* Pinned by name so a regression shows up as "haan went free", not as a
     percentage that drifted. "haan" and "ok done" stay on the model on purpose:
     they may be confirming a pending proposal, and a canned "theek hai" would
     silently drop the confirmation. */
  const all = [...FAQ_CORPUS, ...FAQ_CORPUS_HOLDOUT];
  const viaModel = all
    .filter((c) => routeAnswer(c.q, customer({ language: c.lang })).route === 'model')
    .map((c) => c.q)
    .sort();
  assert.deepEqual(
    viaModel,
    ['haan', 'hmm', 'kitna time lagega isko pakane me', 'ok done', 'आटा कौन सा अच्छा है'].sort(),
  );
});

test('a greeting is free only on the first message', () => {
  const first = routeAnswer('hi', customer());
  assert.equal(first.route, 'free');
  assert.equal(first.free?.via, 'greeting');

  /* "hi" on turn 4 is a nudge, not a greeting; the model decides what it means. */
  assert.notEqual(routeAnswer('hi', customer({ historyLength: 3 })).free?.via, 'greeting');
});

test('a mid-chat acknowledgement is not replaced by canned copy', () => {
  /* Bare "cod" answers the assistant's question; it does not ask about COD. */
  const mid = freeAnswer('cod', customer({ historyLength: 2 }));
  assert.equal(mid, null);
  /* The same word as a question is answered from copy. */
  assert.equal(freeAnswer('cod hai kya', customer({ historyLength: 2 }))?.via, 'faq');
});

test('a personalised question never reaches copy or the catalogue', () => {
  for (const q of ['mera order kahan hai', 'wallet me kitna hai', 'mera address kya hai']) {
    const plan = routeAnswer(q, customer());
    assert.notEqual(plan.route, 'free', `${q} must not be answered from copy`);
    assert.notEqual(plan.route, 'catalogue', `${q} must not be answered from the catalogue`);
  }
});

test('shop copy is customer-only; a merchant gets the model', () => {
  const plan = routeAnswer('delivery charge kitna hai', customer({ role: 'merchant' }));
  assert.notEqual(plan.route, 'free');
});

test('"kaun ho tum" is identity, and a manager question is not', () => {
  const id = freeAnswer('kaun ho tum', customer());
  assert.equal(id?.via, 'identity');
  /* The phrase is listed whole for exactly this reason. */
  assert.equal(freeAnswer('manager kaun hoga kal', customer()), null);
});

test('a price question becomes one catalogue lookup, a task does not', () => {
  const plan = routeAnswer('tata salt ka price kya hai', customer());
  assert.equal(plan.route, 'catalogue');
  assert.equal(plan.catalogueTerm, 'tata salt');

  for (const task of [
    'atta doodh aur 2 kg chawal cart me daalo',
    'upi se payment kar sakte hain',
    'delivery charge kitna hai',
    'order kaise kare',
  ]) {
    assert.equal(productQuery(task), null, `${task} must not become a catalogue search`);
  }
});

test('the tool bucket is split: seven questions are formatted, not phrased', () => {
  /* A tool answer used to cost a model round to turn rows into a sentence. These
     are the corpus questions where the row *is* the answer (`directAnswers.ts`):
     the caller's own order, their wallet. The rest still need the model because
     they need a choice (which order? which shop?) or an explanation. */
  const all = [...FAQ_CORPUS, ...FAQ_CORPUS_HOLDOUT];
  const direct = all.filter((c) => routeAnswer(c.q, customer({ language: c.lang })).directTool);
  assert.ok(direct.length >= 7, `only ${direct.length} questions avoid the phrasing round`);
  /* And nothing personalised is formatted for a role that does not own the row. */
  for (const q of ['mera order kahan hai', 'wallet me kitna paisa hai']) {
    assert.equal(routeAnswer(q, customer({ role: 'merchant' })).directTool, null, q);
  }
});

test('the catalogue probe runs before the model and is a single RPC', () => {
  const probe = EDGE.indexOf('productQuery(query)');
  const modelCall = EDGE.indexOf(
    'generateWithFallback(',
    EDGE.indexOf('resp = await generateWithFallback'),
  );
  assert.ok(probe > 0, 'the catalogue probe is not wired into the edge function');
  assert.ok(probe < modelCall, 'the catalogue probe must run before the model call');
  assert.match(EDGE, /rpc\('search_products'/, 'the probe must use the same search the tool uses');
});
