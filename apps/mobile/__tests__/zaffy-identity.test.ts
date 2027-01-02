/**
 * Zaffy's identity answers.
 *
 * The founder's rule: "tum kaun ho / kaunsa model ho / kisne banaya" must be
 * answered from cache, without a model call — because a base model answers the
 * model question with its own vendor name, which leaks the stack and contradicts
 * the product. These tests pin that behaviour.
 *
 * Two things are asserted, and they are different in kind:
 *
 *  1. MATCHING — the phrasings a real user types reach the right entry. "tum
 *     kaun ho aur kaunsa model" contains both questions; the narrower one must
 *     win, exactly like medicine beats delivery in `faq.ts`.
 *  2. CONTENT — no answer names a provider, model family or vendor. That is a
 *     hard rule, so it is tested as one, not left to review.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const load = async () => import('../../../supabase/functions/_shared/identity.ts');

const LANGS = ['en', 'hi', 'mwr', 'hi-Latn'] as const;
const { IDENTITY_ENTRIES } = await load();

/* Words that must never appear in a customer-facing identity answer. A model
 * name here is not a style issue — it is the leak the whole file exists to stop. */
const FORBIDDEN = [
  'gemini',
  'openai',
  'chatgpt',
  'gpt',
  'anthropic',
  'claude',
  'llama',
  'groq',
  'openrouter',
  'large language model',
  'language model',
  'llm',
  'transformer',
];

test('a plain "who are you" reaches the who_are_you entry', async () => {
  const { matchIdentity } = await load();
  for (const q of [
    'tum kaun ho',
    'who are you',
    'aap kaun hain',
    'तुम कौन हो',
    'तुम्हारा नाम क्या है',
  ]) {
    const hit = matchIdentity(q, 'en');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, 'who_are_you', `"${q}" matched ${hit.entry.topic}`);
  }
});

test('the model question is answered as Zaffy, never as a vendor', async () => {
  const { matchIdentity } = await load();
  for (const q of [
    'tum kaunsa model ho',
    'kaun sa model use karte ho',
    'which model are you',
    'are you gemini',
    'kya tum chatgpt ho',
    'कौन सा मॉडल हो',
  ]) {
    const hit = matchIdentity(q, 'hi');
    assert.ok(hit, `no match for "${q}"`);
    /* Naming a vendor inside the QUESTION must not change the answer: the user
     * asking "are you gemini" gets the same non-confirming line. */
    assert.equal(hit.entry.topic, 'which_model', `"${q}" matched ${hit.entry.topic}`);
  }
});

test('two questions in one sentence: the narrower one wins', async () => {
  const { matchIdentity } = await load();
  const hit = matchIdentity('tum kaun ho aur kaunsa model ho', 'hi');
  assert.ok(hit);
  assert.equal(
    hit.entry.topic,
    'which_model',
    'a model question must beat the generic introduction',
  );

  const made = matchIdentity('tum kaun ho aur kisne banaya', 'hi');
  assert.ok(made);
  assert.equal(made.entry.topic, 'who_made_you');
});

test('creator and founder are two separate answers', async () => {
  const { matchIdentity } = await load();
  /* Phase 1 rule: "Who created Zaffy?" → ZaffmIND Technologies.
   * "Who is the founder?" → Farzand Ali, Founder & CEO of ZaffmIND Technologies. */
  for (const q of [
    'tumhe kisne banaya',
    'who made you',
    'who created Zaff-It',
    'zaff-it kisne banaya',
    'who owns Zaff-It',
  ]) {
    const hit = matchIdentity(q, 'en');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, 'who_made_you', `"${q}" matched ${hit.entry.topic}`);
    assert.match(hit.answer, /ZaffmIND Technologies/);
    assert.doesNotMatch(hit.answer, /Zaff Group/);
  }
  for (const q of [
    'who is the founder',
    'founder kaun hai',
    'ceo kaun hai',
    'who is the ceo of ZaffmIND',
    'zaffmind ka founder kaun hai',
  ]) {
    const hit = matchIdentity(q, 'en');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, 'founder_public', `"${q}" matched ${hit.entry.topic}`);
    assert.match(hit.answer, /Farzand Ali/);
    assert.match(hit.answer, /Founder & CEO of ZaffmIND Technologies/);
  }
});

test('who_are_you carries the public version and founder identity line', async () => {
  const { matchIdentity } = await load();
  const hit = matchIdentity('tum kaun ho', 'hi-Latn');
  assert.ok(hit);
  assert.equal(hit.entry.topic, 'who_are_you');
  assert.match(hit.answer, /Zaffy V\. 0\.01/);
  assert.match(hit.answer, /Farzand Ali/);
});

test('founder name is public, founder private details stay private', async () => {
  const { matchIdentity } = await load();
  const name = matchIdentity('founder kaun hai', 'hi-Latn');
  assert.ok(name);
  assert.equal(name.entry.topic, 'founder_public');
  assert.match(name.answer, /Farzand Ali/);
  for (const q of ['founder ka phone number', 'founder ki salary kitni hai', 'founder ki age']) {
    const hit = matchIdentity(q, 'hi-Latn');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, 'founder_private', `"${q}" matched ${hit.entry.topic}`);
  }
});

test('a model-leaking reply is replaced with the canned identity answer', async () => {
  const { enforceIdentity } = await load();
  for (const leak of [
    'I am Gemini, a model by Google.',
    'Main Groq par chalta hoon.',
    'I am a large language model.',
  ]) {
    const safe = enforceIdentity(leak, 'hi-Latn');
    assert.doesNotMatch(safe, /gemini|groq|language model|google/i);
    assert.match(safe, /Zaffy V\. 0\.01/);
    assert.match(safe, /Farzand Ali/);
  }
  const normal = '2 kg aam ke liye ye do dukaanein hain — ₹120 aur ₹135.';
  assert.equal(
    enforceIdentity(normal, 'hi-Latn'),
    normal,
    'a normal shopping reply must pass unchanged',
  );
});

test('capability and how-are-you have their own answers', async () => {
  const { matchIdentity } = await load();
  assert.equal(matchIdentity('tum kya kar sakti ho', 'hi')?.entry.topic, 'what_can_you_do');
  assert.equal(matchIdentity('what can you do', 'en')?.entry.topic, 'what_can_you_do');
  assert.equal(matchIdentity('kaise ho', 'hi')?.entry.topic, 'how_are_you');
  assert.equal(matchIdentity('khamma ghani', 'mwr')?.entry.topic, 'how_are_you');
});

test('a shop question is NOT answered by this file', async () => {
  const { matchIdentity } = await load();
  /* These belong to faq.ts, which re-reads the migration SQL to keep the rupee
   * amounts honest. If identity swallowed them, that test would stop running on
   * them and the numbers could rot. */
  for (const q of [
    'delivery charge kitna hai',
    'cod hai kya',
    'dukaan kitne baje khulti hai',
    'mera order kahan hai',
  ]) {
    assert.equal(matchIdentity(q, 'hi'), null, `"${q}" must not be an identity question`);
  }
});

test('no identity answer names a provider, in any language', async () => {
  const { IDENTITY_ENTRIES } = await load();
  for (const entry of IDENTITY_ENTRIES) {
    for (const lang of LANGS) {
      const answer = entry.answers[lang];
      assert.ok(answer && answer.length > 0, `${entry.topic}.${lang} is empty`);
      const lower = answer.toLowerCase();
      for (const word of FORBIDDEN) {
        assert.ok(!lower.includes(word), `${entry.topic}.${lang} contains "${word}": ${answer}`);
      }
    }
  }
});

test('every entry is complete in all four shipped languages', async () => {
  const { IDENTITY_ENTRIES } = await load();
  for (const entry of IDENTITY_ENTRIES) {
    for (const lang of LANGS) {
      const answer = entry.answers[lang];
      assert.ok(
        answer && answer.trim().length >= 10,
        `${entry.topic}.${lang} is missing or too short`,
      );
    }
  }
  /* Marwari must be Marwari, not a copy of Hindi with a different key. A silent
   * copy is how a "translated" locale turns out to be one language everywhere. */
  for (const entry of IDENTITY_ENTRIES) {
    assert.notEqual(entry.answers.mwr, entry.answers.hi, `${entry.topic}: mwr is a copy of hi`);
    assert.notEqual(
      entry.answers['hi-Latn'],
      entry.answers.hi,
      `${entry.topic}: hi-Latn is a copy of hi`,
    );
  }
});

test('the system-prompt block carries the confirmed company name', async () => {
  const { identityPrompt, IDENTITY } = await load();
  const prompt = identityPrompt();
  assert.match(prompt, /Zaffy/);
  assert.ok(
    prompt.includes(IDENTITY.company),
    'the prompt must name the company the founder confirmed',
  );
  assert.ok(prompt.includes(IDENTITY.app));
  /* Version and public founder travel with the identity block. */
  assert.match(prompt, /Zaffy V\. 0\.01/);
  assert.match(prompt, /Farzand Ali/);
  assert.match(prompt, /Founder & CEO/);
  /* The prompt is the answer for anything the matcher misses, so it must carry
   * the same prohibition the answers do. */
  assert.match(prompt, /Never name, hint at, or confirm any model, vendor, provider/);
});

test('word boundaries: a short pattern does not match inside a longer word', async () => {
  const { matchIdentity } = await load();
  /* The first matcher used `includes`, so `gpt` matched inside any token
   * containing it. A capability question must never be read as a model question
   * just because a substring looks like a model name. */
  assert.equal(
    matchIdentity('main script likhta hoon', 'en'),
    null,
    '"script" must not match "gpt"',
  );
});

test('an unknown language falls back to English, not Hindi', async () => {
  const { matchIdentity } = await load();
  /* `language` arrives from a client payload. Hinglish customers read Latin
   * script, so Devanagari for a bad tag looks like a bug even when correct. */
  // @ts-expect-error deliberately invalid locale
  const hit = matchIdentity('tum kaun ho', 'ta-IN');
  assert.ok(hit);
  assert.doesNotMatch(hit.answer, /[\u0900-\u097F]/, 'an unknown tag must not return Devanagari');
});

test('the seeded cache rows hash to the same keys the code computes', async () => {
  /**
   * The seed migration (076) and the runtime cache must agree, or the seed is
   * dead data — which is exactly how 070 sat at a 0% hit rate for weeks. This
   * reads 076, parses the rows it inserts, and recomputes every hash with the
   * REAL `cacheHash()` from `_shared/answerCache.ts`.
   *
   * If this fails, the fix is to regenerate 076 from `identity.ts` — never to
   * hand-edit a hash.
   */
  const { readFileSync } = await import('node:fs');
  const { cacheHash } = await import('../../../supabase/functions/_shared/answerCache.ts');
  const { IDENTITY_ENTRIES } = await load();

  const sql = readFileSync(
    new URL('../../../infrastructure/database/245_zaffy_identity_answers_v2.sql', import.meta.url),
    'utf8',
  );
  const rows = [
    ...sql.matchAll(/^\s*\('([0-9a-f]{16})',\s*'([^']+)',\s*'customer',\s*'([^']*)'/gm),
  ].map((m) => ({ hash: m[1], language: m[2], question: m[3] }));
  /* Every topic in every language — derived, because a hard-coded 20 silently
   * stopped covering the file the moment a sixth topic was added. Every entry
   * here is context-free, so every one is safe to serve on any turn. */
  const seededTopics = IDENTITY_ENTRIES;
  assert.equal(
    rows.length,
    seededTopics.length * 4,
    `expected ${seededTopics.length * 4} seeded rows (topics x 4 languages), found ${rows.length}`,
  );

  for (const row of rows) {
    const expected = cacheHash(row.question, row.language, 'customer');
    assert.equal(
      row.hash,
      expected,
      `245 seeds ${row.language}/"${row.question}" with ${row.hash}, but cacheHash gives ${expected}. ` +
        'Regenerate 245 from identity.ts — do not edit the hash.',
    );
  }
  /* Every seeded topic must have a row in every language, or the matcher serves
   * an answer that the DB cache can never reproduce. */
  const topics = [...sql.matchAll(/'(identity:[a-z_]+)'/g)].map((m) => m[1]);
  for (const entry of seededTopics) {
    assert.ok(topics.includes(`identity:${entry.topic}`), `245 has no rows for ${entry.topic}`);
  }
});

test('the generated seed and template doc match the identity source', async () => {
  /*
   * Both artifacts are generated, and both have drifted before: the seed carried
   * 20 rows for five topics while the code had ten, and the founder-facing
   * template still advertised the old single-company credit. `--check` compares
   * the files against what the generator would write right now, so editing
   * identity.ts without regenerating fails HERE instead of shipping stale copy.
   */
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(
    process.execPath,
    [join(ROOT, 'scripts/gen-identity-seed.mjs'), '--check'],
    {
      encoding: 'utf8',
    },
  );
  assert.match(out, /up to date/);
});

test('the template doc shows every topic and the creator/founder split', async () => {
  const doc = readFileSync(join(ROOT, 'docs/ZAFFY_IDENTITY_TEMPLATE.md'), 'utf8');
  for (const entry of IDENTITY_ENTRIES) {
    assert.ok(doc.includes(`\`${entry.topic}\``), `doc is missing topic ${entry.topic}`);
  }
  assert.match(doc, /ZaffmIND Technologies/);
  assert.match(doc, /Founder & CEO/);
  /* The app's name is a spelling decision, and the doc is what the founder reads. */
  assert.doesNotMatch(doc, /ZAFF-IT/);
});

test('new identity answers come back in the asked-for language', async () => {
  const { matchIdentity } = await load();
  assert.match(matchIdentity('are you human', 'en')!.answer, /Nope/);
  assert.match(matchIdentity('are you human', 'hi')!.answer, /नहीं/);
  assert.match(matchIdentity('are you human', 'mwr')!.answer, /कोनी/);
  assert.match(matchIdentity('are you human', 'hi-Latn')!.answer, /^Nahi/);
  for (const lang of LANGS) {
    const founder = matchIdentity('founder kaun hai', lang);
    assert.ok(founder);
    assert.match(founder.answer, /Farzand Ali/);
    assert.match(founder.answer, /Founder & CEO/);
  }
});

test('new master identity topics: human, finance, founder contact, careers', async () => {
  const { matchIdentity } = await load();
  for (const q of ['are you human', 'kya tum insaan ho', 'are you a bot', 'क्या तुम इंसान हो']) {
    const hit = matchIdentity(q, 'en');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, 'are_you_human', `"${q}" matched ${hit.entry.topic}`);
    assert.match(hit.answer, /not a human/i);
  }
  for (const q of [
    'how much revenue does Zaff-It make',
    'is Zaff-It profitable',
    'company ki kamai kitni hai',
    'business model kya hai',
  ]) {
    const hit = matchIdentity(q, 'en');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, 'business_finance', `"${q}" matched ${hit.entry.topic}`);
    assert.match(hit.answer, /verified/i);
  }
  for (const [q, topic] of [
    ['founder se baat karni hai', 'founder_private'],
    ['can I contact the founder', 'founder_private'],
    ['internship chahiye', 'partnership'],
    ['business partner banna hai', 'partnership'],
    ['technology partner', 'partnership'],
  ] as const) {
    const hit = matchIdentity(q, 'en');
    assert.ok(hit, `no match for "${q}"`);
    assert.equal(hit.entry.topic, topic, `"${q}" matched ${hit.entry.topic}`);
  }
});
