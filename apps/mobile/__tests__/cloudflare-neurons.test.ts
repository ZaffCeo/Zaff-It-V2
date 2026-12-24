/**
 * Cloudflare Workers AI is the largest free pool Zaffy has, and the only one
 * that can be spent by accident: it is billed in neurons, and one answer on the
 * wrong model can eat a week of it.
 *
 * These tests pin the published rates and the arithmetic that routing depends on.
 * If Cloudflare changes a rate, this fails with the model named — which is the
 * point, because the failure mode otherwise is a 429 at 9pm on the account the
 * web app also runs on.
 *
 * Source: https://developers.cloudflare.com/workers-ai/platform/pricing/
 * read 2026-12-24 (page last updated 2026-12-23).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  CLOUDFLARE_FREE_NEURONS_PER_DAY,
  CLOUDFLARE_MODEL_RATES,
  TYPICAL_TURN,
  cheapestFirst,
  neuronCost,
  transcriptionCostNeurons,
  turnsPerFreeDay,
} from '../../../supabase/functions/_shared/neurons.ts';
import { FREE_TIERS, providerOrder } from '../../../supabase/functions/_shared/freeTier.ts';

const SRC = join(import.meta.dirname, '..', '..', '..');
const EDGE = readFileSync(
  join(SRC, 'supabase', 'functions', 'zaffy-ai-assistant', 'index.ts'),
  'utf8',
);

test('the published rates are the ones routing assumes', () => {
  const expected: Record<string, [number, number]> = {
    '@cf/openai/gpt-oss-20b': [18_182, 27_273],
    '@cf/google/gemma-4-26b-a4b-it': [9_091, 27_273],
    '@cf/openai/gpt-oss-120b': [31_818, 68_182],
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast': [26_668, 204_805],
  };
  for (const [model, [input, output]] of Object.entries(expected)) {
    const rate = CLOUDFLARE_MODEL_RATES[model];
    assert.ok(rate, `${model} has no recorded rate`);
    assert.equal(rate.input, input, `${model} input neurons/M changed`);
    assert.equal(rate.output, output, `${model} output neurons/M changed`);
  }
});

test('a turn costs what the pool can afford', () => {
  /* 2,000 in + 200 out: the prompt and answer this app actually sends. */
  assert.equal(neuronCost('@cf/openai/gpt-oss-120b', 2_000, 200), 78);
  assert.equal(neuronCost('@cf/openai/gpt-oss-20b', 2_000, 200), 42);
  assert.equal(neuronCost('@cf/google/gemma-4-26b-a4b-it', 2_000, 200), 24);

  /* The free pool, in turns. These are the numbers quoted in the docs. */
  assert.equal(turnsPerFreeDay('@cf/openai/gpt-oss-120b'), 128);
  assert.equal(turnsPerFreeDay('@cf/openai/gpt-oss-20b'), 238);
  assert.equal(CLOUDFLARE_FREE_NEURONS_PER_DAY, 10_000);
});

test('the expensive fallback that could exhaust the account is gone', () => {
  /*
   * llama-3.3-70b-fp8-fast costs 204,805 neurons per M output — 7.5× the 20b.
   * A 300-token answer is ~61k neurons, six days of the free pool, so it was
   * removed from the Cloudflare chain rather than left as a "last resort".
   */
  assert.ok(
    !/CLOUDFLARE_FALLBACK_MODELS\s*=\s*\[[^\]]*llama-3\.3-70b/s.test(EDGE),
    'llama-3.3-70b must not be a Cloudflare fallback: one answer can spend a week of quota',
  );
  assert.match(EDGE, /CLOUDFLARE_FALLBACK_MODELS = \['@cf\/google\/gemma-4-26b-a4b-it'\]/);
});

test('every Cloudflare model the edge function names has a recorded rate', () => {
  /*
   * A model added to routing without a rate here would make `neuronCost` throw
   * and, worse, would be a model nobody costed before shipping it.
   */
  const named = new Set(
    [...EDGE.matchAll(/@cf\/[a-z0-9./-]+/gi)].map((m) => m[0].replace(/[.,;'"]+$/, '')),
  );
  assert.ok(named.size > 0, 'no Cloudflare model ids found in the edge function');
  for (const model of named) {
    assert.ok(
      CLOUDFLARE_MODEL_RATES[model],
      `${model} is routed but has no published neuron rate in neurons.ts`,
    );
  }
});

test('cheapestFirst orders by output cost, because output dominates', () => {
  const ordered = cheapestFirst([
    '@cf/openai/gpt-oss-120b',
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    '@cf/google/gemma-4-26b-a4b-it',
    '@cf/openai/gpt-oss-20b',
  ]);
  assert.deepEqual(ordered, [
    '@cf/google/gemma-4-26b-a4b-it',
    '@cf/openai/gpt-oss-20b',
    '@cf/openai/gpt-oss-120b',
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  ]);
});

test('voice search is affordable: a ten-second note costs single-digit neurons', () => {
  /* Whisper is 41.14 neurons per audio minute, so a voice search is ~7. */
  assert.equal(transcriptionCostNeurons(10), 7);
  assert.equal(transcriptionCostNeurons(60), 42);
  /* 10,000 neurons buy ~1,450 ten-second notes — the reason voice is worth
     wiring on native, where there is no SpeechRecognition. */
  assert.equal(Math.floor(CLOUDFLARE_FREE_NEURONS_PER_DAY / transcriptionCostNeurons(10)), 1_428);
});

test('the free-tier table says neurons, not 10,000 requests', () => {
  const cf = FREE_TIERS.cloudflare;
  assert.equal(cf.neuronsPerDay, 10_000, 'the pool is neurons per day');
  assert.ok(
    cf.requestsPerDay <= 250,
    `requestsPerDay ${cf.requestsPerDay} overstates the pool; it is ~128 turns at the quality rate`,
  );
  assert.ok(TYPICAL_TURN.inputTokens > 0 && TYPICAL_TURN.outputTokens > 0);
});

test('cheap traffic still reaches Cloudflare before the small pools', () => {
  /* 238 turns/day on Cloudflare versus 100 on Groq: for greetings it goes first. */
  const cheap = providerOrder('cheap');
  assert.ok(cheap.indexOf('cloudflare') < cheap.indexOf('groq'));
  assert.ok(cheap.indexOf('cloudflare') < cheap.indexOf('openrouter'));
  /* Quality answers keep Cloudflare last: a net spent first is not a net. */
  assert.equal(providerOrder('quality').at(-1), 'cloudflare');
});
