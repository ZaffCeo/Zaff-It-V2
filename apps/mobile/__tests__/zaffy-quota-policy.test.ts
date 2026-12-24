/**
 * The daily budget for every free pool Zaffy calls, and the proof that the edge
 * function spends it before the call rather than discovering the ceiling by 429.
 *
 * Numbers are each provider's own published free tier (recorded in
 * `freeTier.ts` and `quotaLedger.ts`). What this test protects is the *shape*:
 * a provider added to routing without a cap is a key that will die silently, and
 * a guard placed after the call is decoration.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  QUOTA_WINDOW_SEC,
  UNKNOWN_CAP,
  dailyCap,
  quotaKey,
  remainingFraction,
  utcDay,
} from '../../../supabase/functions/_shared/quotaLedger.ts';
import { providerOrder } from '../../../supabase/functions/_shared/freeTier.ts';

const SRC = join(import.meta.dirname, '..', '..', '..');
const EDGE = readFileSync(
  join(SRC, 'supabase', 'functions', 'zaffy-ai-assistant', 'index.ts'),
  'utf8',
);

test('each pool has the cap its provider publishes', () => {
  /* Gemini's two models share one key and differ 25×: reading the provider row
     for both is how the quality pool used to be spent on greetings. */
  assert.equal(dailyCap('gemini', 'gemini-3.8-flash').cap, 20);
  assert.equal(dailyCap('gemini', 'gemini-3.5-flash-lite').cap, 500);
  assert.equal(dailyCap('groq', 'gpt-oss-120b').cap, 100);
  assert.equal(dailyCap('openrouter', 'meta-llama/llama-3.3-70b-instruct:free').cap, 50);
  /* Cloudflare is neurons, converted to turns at the quality rate. */
  assert.equal(dailyCap('cloudflare', '@cf/openai/gpt-oss-120b').cap, 128);
  assert.equal(QUOTA_WINDOW_SEC, 86_400);
});

test('an unknown model is assumed to be the smallest pool, never a large one', () => {
  const unknown = dailyCap('some-new-provider', 'some-new-model');
  assert.equal(unknown, UNKNOWN_CAP);
  assert.ok(unknown.cap <= 20, 'guessing high is how a key gets shut off');
});

test('every provider in the routing order has a real cap', () => {
  for (const tier of ['cheap', 'quality'] as const) {
    for (const provider of providerOrder(tier)) {
      const cap = dailyCap(provider, provider === 'gemini' ? 'gemini-3.8-flash' : 'x');
      assert.notEqual(cap, UNKNOWN_CAP, `${provider} is routed but has no published cap`);
    }
  }
});

test('the counter key rolls over with the UTC day', () => {
  const a = new Date('2026-12-24T23:59:00Z');
  const b = new Date('2026-12-25T00:01:00Z');
  assert.equal(utcDay(a), '2026-12-24');
  assert.equal(quotaKey('gemini', 'gemini-3.8-flash', a), 'ai:gemini:gemini-3.8-flash:2026-12-24');
  assert.notEqual(
    quotaKey('gemini', 'gemini-3.8-flash', a),
    quotaKey('gemini', 'gemini-3.8-flash', b),
  );
});

test('remaining fraction reaches zero at the cap and never goes negative', () => {
  assert.equal(remainingFraction('gemini', 'gemini-3.8-flash', 0), 1);
  assert.equal(remainingFraction('gemini', 'gemini-3.8-flash', 10), 0.5);
  assert.equal(remainingFraction('gemini', 'gemini-3.8-flash', 20), 0);
  assert.equal(remainingFraction('gemini', 'gemini-3.8-flash', 99), 0);
});

test('the budget is checked before the call, not after the 429', () => {
  const guard = EDGE.indexOf('if (hasBudget && !(await hasBudget(p.name, model))) continue;');
  const call = EDGE.indexOf('const res = await p.generate(req, model);');
  assert.ok(guard > 0, 'the quota guard is not wired into the model loop');
  assert.ok(guard < call, 'the quota guard must run before the provider call');
  /* And it must be the DB counter, shared across isolates — not a per-isolate map. */
  assert.match(EDGE, /rpc\('check_rate_limit'/);
  assert.match(EDGE, /quotaKey\(provider, model\)/);
});

test('a counter that cannot be read allows the call', () => {
  /* Fail-open: a database hiccup must never be the reason Zaffy answers nothing. */
  const start = EDGE.indexOf('async (provider, model) => {');
  const guardBlock = EDGE.slice(start, start + 900);
  assert.match(guardBlock, /if \(error\) return true;/);
  assert.match(guardBlock, /catch \{\s*return true;/s);
});
