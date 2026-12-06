/**
 * Zaffy's free-tier budget, pinned by tests.
 *
 * The point of these tests is not that the constants are correct — they are
 * dated readings and they will change. The point is that a change to the
 * routing has to confront the arithmetic: at 20 requests a day on Flash, a
 * single message costs 5%–20% of everything the assistant can do that day, and
 * that is the fact that decides which model answers a greeting.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/freeTier.ts');

test('the cheap tier has at least an order of magnitude more headroom than quality', async () => {
  const { FREE_TIERS } = await load();
  // 500 vs 20 on Gemini is the whole reason the cheap tier exists. If this ever
  // inverts, routing greetings to the small model stops being a saving.
  assert.ok(FREE_TIERS.gemini.requestsPerDay >= 10 * 20);
});

test('every provider with a usable pool is one we can actually call', async () => {
  const { FREE_TIERS, isUsableFreeTier } = await load();
  assert.equal(isUsableFreeTier('gemini'), true);
  // 50 a day is the OpenRouter floor and the smallest pool worth keeping.
  assert.equal(isUsableFreeTier('openrouter'), true);
  assert.equal(isUsableFreeTier('groq'), true);
  // A provider we know nothing about must not be treated as free capacity.
  assert.equal(isUsableFreeTier('some-new-provider'), false);
  assert.ok(Object.keys(FREE_TIERS).length >= 3, 'one provider is not a fallback chain');
});

test('the three pools are independent, which is the only reason a fallback helps', async () => {
  const { FREE_TIERS } = await load();
  // Same shape would suggest the pools are shared (they are not: Google meters
  // per project, Groq per organisation, OpenRouter per account). This asserts
  // we keep three distinct entries rather than one merged budget.
  assert.notDeepEqual(FREE_TIERS.gemini, FREE_TIERS.groq);
  assert.notDeepEqual(FREE_TIERS.groq, FREE_TIERS.openrouter);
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
    assert.ok(order.length >= 2, `${tier}: no fallback provider`);
    assert.equal(order[0], 'gemini');
    assert.ok(order.includes('groq'));
  }
});
