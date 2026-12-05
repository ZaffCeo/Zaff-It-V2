/**
 * Zaffy's model routing, pinned by tests.
 *
 * This exists because the routing rule decides the *cost* of the assistant at
 * 10,000 users, and it used to not exist at all: every round of every chat went
 * to the largest model the key could reach. At Groq's free ceiling (1,000
 * requests and 200,000 tokens a day per organisation) that runs out in hours.
 *
 * A regression here is silent — the app keeps working, the invoice does not.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/modelRouting.ts');

test('small talk and short browsing questions go to the cheap model', async () => {
  const { routeTier } = await load();
  for (const q of [
    'hi',
    'hello zaffy',
    'kaise ho',
    'kya kar rahe ho',
    'good morning',
    'namaste',
    'app kaise chalti hai',
  ]) {
    assert.equal(routeTier(q, false), 'cheap', `"${q}" should be cheap`);
  }
});

test('anything about money, orders or stock goes to the quality model', async () => {
  const { routeTier } = await load();
  for (const q of [
    'where is my order',
    'order kahan hai',
    'refund kab milega',
    'atta ka price kya hai',
    'kitna stock hai',
    'coupon laga do',
    'delivery address change karna hai',
    '2 kilo aata add karo',
    'mera bill bhejo',
    'ऑर्डर कहाँ है',
    'कीमत क्या है',
    'पता बदलना है',
  ]) {
    assert.equal(routeTier(q, false), 'quality', `"${q}" must not be cheap`);
  }
});

test('a long multi-part ask goes to the quality model', async () => {
  const { routeTier, LONG_QUERY_CHARS } = await load();
  const long = 'mujhe ' + 'aata '.repeat(60) + 'aur kuch cheezein chahiye jo list karta hoon';
  assert.ok(long.length > LONG_QUERY_CHARS);
  assert.equal(routeTier(long, false), 'quality');
});

test('once a tool result exists the round is always quality', async () => {
  const { routeTier } = await load();
  /* Even a two-character follow-up must be grounded on the tool result. */
  assert.equal(routeTier('aur?', true), 'quality');
  assert.equal(routeTier('hi', true), 'quality');
});

test('whitespace does not change the decision', async () => {
  const { routeTier } = await load();
  assert.equal(routeTier('   hello   ', false), 'cheap');
  assert.equal(routeTier('\n\n  order kahan hai \n', false), 'quality');
});
