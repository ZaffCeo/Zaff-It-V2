/**
 * Zaffy provider cooldown: a 429 must not be paid twice.
 *
 * In-memory map with an injected clock so the window can be tested without
 * sleeping. Keyed by provider:model, because Gemini Flash running out does not
 * mean Flash-Lite has.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/providerCooldown.ts');

test('a model is skipped after a quota refusal, then comes back', async () => {
  const { ProviderCooldown } = await load();
  let now = 1_000;
  const cd = new ProviderCooldown(60_000, () => now);

  assert.equal(cd.isCoolingDown('gemini:gemini-3.5-flash-lite'), false);
  cd.markQuota('gemini:gemini-3.5-flash-lite');
  assert.equal(cd.isCoolingDown('gemini:gemini-3.5-flash-lite'), true);
  assert.equal(cd.size(), 1);

  now += 59_999;
  assert.equal(cd.isCoolingDown('gemini:gemini-3.5-flash-lite'), true);

  now += 1;
  assert.equal(cd.isCoolingDown('gemini:gemini-3.5-flash-lite'), false);
  assert.equal(cd.size(), 0, 'expired entries are dropped');
});

test('cooldown is per model, not per provider', async () => {
  const { ProviderCooldown, modelKey } = await load();
  const cd = new ProviderCooldown(60_000, () => 0);
  cd.markQuota(modelKey('gemini', 'gemini-3.8-flash'));

  assert.equal(cd.isCoolingDown(modelKey('gemini', 'gemini-3.8-flash')), true);
  assert.equal(
    cd.isCoolingDown(modelKey('gemini', 'gemini-3.5-flash-lite')),
    false,
    'Flash being empty must not block Flash-Lite',
  );
  assert.equal(modelKey('groq', 'openai/gpt-oss-20b'), 'groq:openai/gpt-oss-20b');
});

test('a successful answer clears the cooldown', async () => {
  const { ProviderCooldown } = await load();
  const cd = new ProviderCooldown(60_000, () => 0);
  cd.markQuota('groq:openai/gpt-oss-120b');
  cd.clear('groq:openai/gpt-oss-120b');
  assert.equal(cd.isCoolingDown('groq:openai/gpt-oss-120b'), false);
});
