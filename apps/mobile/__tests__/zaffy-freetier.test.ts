/**
 * Zaffy's free-tier budget, pinned by tests.
 *
 * The point is not that the constants are right — they are dated readings and
 * they will change. The point is that a change to the routing has to confront
 * the arithmetic: at 20 requests a day on Flash, one message costs 5%–20% of
 * everything the assistant can do that day, and that is the fact which decides
 * which model answers a greeting.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/freeTier.ts');

test('the cheap tier has an order of magnitude more headroom than quality', async () => {
  const { FREE_TIERS } = await load();
  // Gemini is 500/day on the Lite model vs 20/day on Flash. If that ever
  // inverts, routing greetings to the small model stops being a saving.
  assert.ok(FREE_TIERS.gemini.requestsPerDay >= 10 * 20);
});

test('a provider is only usable if its pool can carry real traffic', async () => {
  const { isUsableFreeTier } = await load();
  assert.equal(isUsableFreeTier('gemini'), true);
  assert.equal(isUsableFreeTier('groq'), true);
  assert.equal(isUsableFreeTier('openrouter'), true);
  assert.equal(isUsableFreeTier('cloudflare'), true);
  // Evaluated and rejected in the review table — the two reasons that matter.
  assert.equal(isUsableFreeTier('sambanova'), false, '20/day is a test budget');
  assert.equal(isUsableFreeTier('nvidia'), false, 'NIM free endpoints are evaluation-only');
  assert.equal(isUsableFreeTier('cohere'), false, 'trial keys forbid production');
  assert.equal(isUsableFreeTier('huggingface'), false, 'no credits for free accounts');
  assert.equal(isUsableFreeTier('some-new-provider'), false, 'unknown is not free capacity');
});

test('every provider in the chain has a review, and vice versa', async () => {
  const { providerOrder, PROVIDER_REVIEWS } = await load();
  const chained = new Set(providerOrder('quality'));
  const reviewed = new Set(PROVIDER_REVIEWS.map((r: { name: string }) => r.name));
  for (const name of chained) {
    assert.ok(reviewed.has(name), `${name} is in the chain but not reviewed`);
  }
  for (const review of PROVIDER_REVIEWS) {
    if (!review.wired) continue;
    assert.ok(
      chained.has(review.name),
      `${review.name} is reviewed as wired but absent from the chain`,
    );
  }
});

test('a provider marked evaluation-only is never wired', async () => {
  const { PROVIDER_REVIEWS, providerOrder } = await load();
  const chained = new Set(providerOrder('cheap'));
  for (const review of PROVIDER_REVIEWS) {
    if (review.productionAllowed) continue;
    assert.equal(review.wired, false, `${review.name}: terms forbid production but it is wired`);
    assert.equal(
      chained.has(review.name),
      false,
      `${review.name}: evaluation-only provider in the chain`,
    );
  }
});

test('Cloudflare is last in the quality chain — it is the safety net, not the workhorse', async () => {
  const { providerOrder } = await load();
  const order = providerOrder('quality');
  assert.equal(order[order.length - 1], 'cloudflare');
});

test('cheap traffic moves to the largest free pool before Groq and OpenRouter', async () => {
  const { providerOrder } = await load();
  const cheap = providerOrder('cheap');
  assert.equal(cheap[0], 'gemini', 'Flash-Lite is still first (500/day)');
  assert.ok(
    cheap.indexOf('cloudflare') < cheap.indexOf('groq'),
    'cheap tier must use Cloudflare before Groq',
  );
  assert.ok(
    cheap.indexOf('cloudflare') < cheap.indexOf('openrouter'),
    'cheap tier must use Cloudflare before OpenRouter',
  );
  assert.equal(cheap[cheap.length - 1], 'openrouter');
});

test('a cheap-tier greeting never falls back to the 20-a-day quality model', async () => {
  const { geminiModelsFor } = await load();
  const quality = 'gemini-3.8-flash';
  const cheap = 'gemini-3.5-flash-lite';
  const cheapModels = geminiModelsFor('cheap', quality, cheap, [quality, 'gemini-3.5-pro']);
  assert.equal(cheapModels[0], cheap);
  assert.equal(cheapModels.includes(quality), false, 'cheap tier must not spend Flash quota');
  assert.ok(cheapModels.includes('gemini-3.5-pro'), 'other discovered cheap models are allowed');
  /* Quality may still use Lite as a last resort: a grounded answer on the
   * small model beats no answer. */
  const qualityModels = geminiModelsFor('quality', quality, cheap, []);
  assert.deepEqual(qualityModels, [quality, cheap]);
});

test('a greeting never burns the 20-a-day model', async () => {
  const { geminiModelFor } = await load();
  const quality = 'gemini-3.8-flash';
  const cheap = 'gemini-3.5-flash-lite';
  assert.equal(geminiModelFor('cheap', quality, cheap), cheap);
  assert.equal(geminiModelFor('quality', quality, cheap), quality);
});

test('both tiers keep a provider after Gemini, so a 429 is not the end of the reply', async () => {
  const { providerOrder } = await load();
  for (const tier of ['cheap', 'quality'] as const) {
    const order = providerOrder(tier);
    assert.ok(order.length >= 3, `${tier}: too few fallbacks for a 20-request day`);
    assert.equal(order[0], 'gemini');
    assert.ok(order.includes('groq'));
    assert.ok(order.includes('openrouter'));
  }
});
