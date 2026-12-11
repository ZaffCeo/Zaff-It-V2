/**
 * Zaffy's answer cache — the two decisions that can serve the wrong data.
 *
 * `supabase/functions/_shared/answerCache.ts` holds a key function and a guard.
 * Both are cheap to get wrong and expensive to notice: a cache that merges two
 * languages answers Hindi to an English customer, and a cache that stores a
 * tool-grounded reply hands one customer's order status to the next person who
 * types the same words. Neither shows up in the UI as a bug.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/answerCache.ts');

test('the same question normalises to the same key', async () => {
  const { cacheHash } = await load();
  const a = cacheHash('Delivery charge kitna hai?', 'hi-Latn', 'customer');
  const b = cacheHash('  delivery   charge KITNA hai?  ', 'hi-Latn', 'customer');
  assert.equal(a, b, 'whitespace and case must not create a second row');
});

test('language and role are part of the key, never merged', async () => {
  const { cacheHash } = await load();
  const q = 'delivery charge kitna hai?';
  const keys = new Set([
    cacheHash(q, 'en', 'customer'),
    cacheHash(q, 'hi', 'customer'),
    cacheHash(q, 'mwr', 'customer'),
    cacheHash(q, 'hi-Latn', 'customer'),
    cacheHash(q, 'en', 'merchant'),
  ]);
  assert.equal(keys.size, 5, 'a different language or role must be a different row');
});

test('different questions do not collide in a realistic batch', async () => {
  const { cacheHash } = await load();
  const questions = [
    'delivery charge kitna hai',
    'delivery charge kitni hai',
    'shop timing kya hai',
    'cod hai kya',
    'return policy kya hai',
    'aata ka price kya hai',
    'order kahan hai',
    'refund kab milega',
    'kitna time lagega',
    'makrana me delivery hoti hai kya',
    'paani ki botal chahiye',
    'aaj kya offer hai',
    'coupon kaise lagaye',
    'mere order ka status',
    'bill bhejo',
  ];
  const keys = questions.map((q) => cacheHash(q, 'hi-Latn', 'customer'));
  assert.equal(new Set(keys).size, questions.length, 'two different questions shared a key');
  assert.ok(
    keys.every((k) => k.length === 16),
    'key should be a stable 16-char hex',
  );
});

test('only customer answers are shareable', async () => {
  const { cacheableRole } = await load();
  assert.equal(cacheableRole('customer'), true);
  for (const role of ['merchant', 'rider', 'admin', 'anon', '']) {
    assert.equal(cacheableRole(role), false, `${role} must never share an answer bucket`);
  }
});

test('a tool-grounded reply is never cached', async () => {
  const { isCacheableReply } = await load();
  const base = {
    answer: 'Delivery ₹20 hai.',
    question: 'delivery charge?',
    toolTraceLength: 0,
    proposalCount: 0,
    providerUsed: 'groq',
  };
  assert.equal(isCacheableReply(base), true, 'a plain factual answer may be cached');

  /* The one that matters: this reply contains the caller's own order data. */
  assert.equal(isCacheableReply({ ...base, toolTraceLength: 1 }), false);
  assert.equal(isCacheableReply({ ...base, proposalCount: 1 }), false);
});

test('an outage message is not an answer', async () => {
  const { isCacheableReply } = await load();
  const base = {
    answer: 'Zaffy AI is temporarily unavailable.',
    question: 'hi',
    toolTraceLength: 0,
    proposalCount: 0,
    providerUsed: 'none',
  };
  assert.equal(
    isCacheableReply(base),
    false,
    'caching a degraded reply pins the outage for the whole TTL',
  );

  assert.equal(isCacheableReply({ ...base, providerUsed: 'gemini', answer: '   ' }), false);
  assert.equal(
    isCacheableReply({ ...base, providerUsed: 'gemini', answer: 'x'.repeat(2001) }),
    false,
  );
});
