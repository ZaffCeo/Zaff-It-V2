/**
 * What Zaffy answers without a model — and in which language.
 *
 * Three separate guarantees, because they failed in three different ways and
 * each one is invisible from the UI:
 *
 *  1. THE LANGUAGE THE CLIENT SENDS. `ZaffyLocale` is `'en-IN' | 'hi' |
 *     'hinglish'`. Only `hi` was a language the cache, the FAQ and the identity
 *     answers had ever heard of; `answers['hinglish']` is `undefined`, so the
 *     `?? en` fallback quietly served English to Hinglish customers, and
 *     `en-IN`/`hinglish` rows were rejected by the cache table's check
 *     constraint. Both are asserted here against the constraint itself, read
 *     from the migration that owns it.
 *
 *  2. THE OPENERS. Every session starts with "hi". Those used to buy a model
 *     round each; the list below is the shape of a real pilot day, and none of
 *     it may reach the model.
 *
 *  3. THE QUESTIONS THAT MUST NOT BE CANNED. "mera order kahan hai" is the most
 *     common *real* question, and a canned answer would be someone else's order.
 *     `needsLiveData` must catch it before any free path looks at it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const load = async () => ({
  ...(await import('../../../supabase/functions/_shared/faq.ts')),
  ...(await import('../../../supabase/functions/_shared/identity.ts')),
  ...(await import('../../../supabase/functions/_shared/answerCache.ts')),
});

/** The locale strings the app actually sends — `ZaffyLocale` in the client. */
const CLIENT_LOCALES = ['en-IN', 'hi', 'hinglish'] as const;

test('every locale the app sends maps to a language the cache accepts', async () => {
  const { normaliseLanguageTag } = await load();
  /* Read the allowed set from the migration instead of repeating it: a new
   * locale added to the code but not to the table fails at INSERT time, in
   * production, inside a catch that logs and moves on. */
  const sql = readFileSync(
    join(ROOT, 'infrastructure/database/071_marwari_language_key.sql'),
    'utf8',
  );
  const allowed = new Set(
    (/check \(language in \(([^)]+)\)\)/.exec(sql)?.[1] ?? '')
      .split(',')
      .map((s) => s.trim().replace(/'/g, '')),
  );
  assert.ok(allowed.size >= 4, 'could not read the cache language constraint');

  for (const tag of CLIENT_LOCALES) {
    const mapped = normaliseLanguageTag(tag);
    assert.ok(
      allowed.has(mapped),
      `client locale "${tag}" maps to "${mapped}", which the table rejects`,
    );
  }
});

test('the client locales keep their own copy, not English', async () => {
  const { matchFaq, normaliseLanguageTag } = await load();
  const question = 'delivery charge kitna hai';
  const hinglish = matchFaq(question, normaliseLanguageTag('hinglish') as 'hi-Latn');
  const english = matchFaq(question, normaliseLanguageTag('en-IN') as 'en');
  assert.ok(hinglish && english, 'the delivery fee must be answerable from the FAQ');
  assert.notEqual(
    hinglish.answer,
    english.answer,
    'hinglish got the English answer — the client tag was not mapped',
  );
  assert.match(hinglish.answer, /[a-zA-Z]/, 'the hinglish answer must be in Latin script');
});

test('a greeting is recognised as a greeting, and nothing else is', async () => {
  const mod = await import('../../../supabase/functions/_shared/content.ts');
  /* Greetings are answered by `greetingFor()` in `content.ts` — one path, not a
   * second copy in `identity.ts`. This pins the recogniser that gates it. */
  for (const question of [
    'hi',
    'hello',
    'namaste',
    'नमस्ते',
    'ram ram',
    'राम राम',
    'khamma ghani',
    'good morning',
    'hi zaffy'.replace(' zaffy', ''),
  ]) {
    assert.ok(mod.isGreetingOnly(question), `"${question}" must be recognised as a greeting`);
  }
  /* "ye hi chahiye" is "this is exactly what I want" — a word-boundary match on
   * `hi` would greet a customer who just asked for a product, and would swallow
   * the request. A greeting is the whole message or it is not a greeting. */
  for (const question of [
    'ye hi chahiye',
    'hi fi speaker chahiye',
    'hello kitty cake',
    'namaste delivery charge',
  ]) {
    assert.equal(mod.isGreetingOnly(question), false, `"${question}" is not a greeting`);
  }
});

test('identity questions do not depend on the turn number', async () => {
  const { matchIdentity } = await load();
  /* The gate in the edge function used to be `history.length === 0`, so the
   * exact leak this file exists to stop — a model answering "which model are
   * you" with its own vendor name — was live from turn 2 onwards. Nothing in
   * this module takes history, so the same question has one answer on every
   * turn; the edge function must not add a gate back. */
  const model = matchIdentity('kaunsa model ho', 'hi');
  assert.equal(model?.entry.topic, 'which_model');
  assert.doesNotMatch(model!.answer.toLowerCase(), /gemini|gpt|openai|llama/);
  assert.equal(matchIdentity('tum kaun ho', 'hi')?.entry.topic, 'who_are_you');
  assert.equal(matchIdentity('tum kaun ho', 'en-IN' as 'en')?.entry.topic, 'who_are_you');
});

test('no realistic opener reaches the model', async () => {
  const { matchFaq, matchIdentity, needsLiveData } = await load();
  const { isGreetingOnly } = await import('../../../supabase/functions/_shared/content.ts');
  /*
   * The shape of a pilot day: how people open a chat, then what they ask. Each
   * entry is either free (canned) or explicitly tool-grounded — never a bare
   * model round. If this list grows a question that is neither, the fix is a
   * canned answer here or a `needs_data` entry in `faq.ts`, not a weaker test.
   */
  const OPENERS = [
    'hi',
    'hii',
    'hello',
    'hey',
    'namaste',
    'namaskar',
    'ram ram',
    'good morning',
    'good evening',
    'hi zaffy',
    'नमस्ते',
  ];
  const POLICY = [
    'delivery charge kitna hai',
    'delivery free kab hoti hai',
    'cod hai kya',
    'upi se pay kar sakta hoon',
    'medicine delivery ka charge',
    'makrana me delivery hoti hai kya',
    'free delivery',
  ];
  const IDENTITY = ['tum kaun ho', 'kaunsa model ho', 'kisne banaya', 'thank you', 'kya haal hai'];
  /* Personal *or* per-shop data. These must reach a tool — they are the reason
   * a canned answer would be a lie ("let me check" without checking). */
  const PERSONAL = [
    'mera order kahan hai',
    'mera wallet kitna hai',
    'aaj kya offer hai',
    'refund kab milega',
    'return policy kya hai',
    'kitne ka minimum order hai',
    'dukaan kitne baje khulti hai',
  ];

  const unanswered: string[] = [];
  /* An opener is free if it is a greeting (answered by `greetingFor`) or an
   * identity question (answered by `identity.ts`). */
  for (const q of [...OPENERS, ...IDENTITY]) {
    if (!isGreetingOnly(q) && !matchIdentity(q, 'hi-Latn')) unanswered.push(q);
  }
  for (const q of POLICY) {
    if (!matchFaq(q, 'hi-Latn')) unanswered.push(q);
  }
  for (const q of PERSONAL) {
    assert.ok(needsLiveData(q), `"${q}" must route to a tool, never a canned answer`);
    assert.equal(matchFaq(q, 'hi-Latn'), null, `"${q}" must not be answered from the FAQ`);
  }
  assert.deepEqual(unanswered, [], `these would cost a model call: ${unanswered.join(' | ')}`);
});

test('the phrasings measured missing are answered from copy', async () => {
  const { matchFaq } = await load();
  /* Each of these missed the FAQ on the measured run and therefore bought a
   * model round for a fact that never changes. "delivery ka kya charge hai" is
   * the natural way to ask; only "delivery charge" was recognised. */
  const expected: Array<[string, string]> = [
    ['delivery ka kya charge hai', 'delivery_fee'],
    ['delivery kitna lagega', 'delivery_fee'],
    ['delivery pe kitna paisa lagega', 'delivery_fee'],
    ['199 se upar free hai kya', 'free_delivery'],
    ['gpay se pay kar sakte hai', 'payment_methods'],
    ['phonepe chalega', 'payment_methods'],
    ['kitne km tak delivery', 'service_area'],
    ['delivery kaha tak hoti hai', 'service_area'],
  ];
  for (const [question, id] of expected) {
    assert.equal(
      matchFaq(question, 'hi-Latn')?.entry.id,
      id,
      `"${question}" should be answered by ${id}`,
    );
  }
});

test('a number is not a delivery question on its own', async () => {
  const { matchFaq } = await load();
  /* A bare "299" pattern matched "299 wali cream chahiye" and answered a product
   * search with the free-delivery threshold. The matcher is word-boundary based
   * precisely so short tokens cannot do this. */
  for (const question of ['299 wali cream chahiye', '199 ka pack hai kya', '299 rupees ka oil']) {
    assert.equal(matchFaq(question, 'hi-Latn'), null, `"${question}" is a product question`);
  }
});

test('a failed payment is never answered by the payment-methods card', async () => {
  const { matchFaq, needsLiveData } = await load();
  /* Both questions contain the word "payment". One asks how to pay, the other
   * says money has already gone. Serving "UPI or card, or cash on delivery" to
   * the second one is a cheerful non-answer to a frightened customer. */
  for (const question of [
    'payment fail ho gaya',
    'paise kat gaye order me',
    'payment fail hua to paise wapas',
    'double payment ho gaya',
    'पेमेंट फेल हो गया',
  ]) {
    assert.equal(
      matchFaq(question, 'hi-Latn'),
      null,
      `"${question}" must reach the payment/order data`,
    );
    assert.ok(needsLiveData(question), `"${question}" must be flagged as needing live data`);
  }
  /* …while the how-to question still gets the free card. */
  assert.equal(matchFaq('payment kaise kare', 'hi-Latn')?.entry.id, 'payment_methods');
});
