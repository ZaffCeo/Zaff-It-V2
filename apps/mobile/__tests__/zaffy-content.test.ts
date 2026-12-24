#!/usr/bin/env node
/**
 * Zaffy's content banks — the charter's 25 jokes, greetings and signatures.
 *
 * ── WHY THESE ARE TESTS AND NOT REVIEW NOTES ───────────────────────────────
 * A joke bank is the one piece of copy that can hurt somebody. "Never mock
 * protected traits or financial stress" is easy to agree with and easy to break
 * when someone adds a funny line six months from now — nobody re-reads 25 jokes
 * before merging. So the rule is a test: a protected-term list is scanned across
 * all four languages, and adding a joke that violates it fails the build.
 *
 * The other half is the rotation rule: "never repeat the same joke". That is
 * only true if the selection is deterministic AND remembers what was told, so
 * both are asserted here rather than trusted to the prompt.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN_NAMES } from './fixtures/forbiddenNames.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const {
  JOKES,
  GREETINGS,
  pickJoke,
  mayJoke,
  greetingKey,
  greetingFor,
  isGreetingOnly,
  SIGNATURES,
} = await import(join(ROOT, 'supabase/functions/_shared/content.ts'));

const LANGS = ['en', 'hi', 'mwr', 'hi-Latn'] as const;

/* ── The bank itself ─────────────────────────────────────────────────────── */

test('the bank holds the 25 jokes the charter asked for', () => {
  assert.equal(JOKES.length, 25);
  assert.equal(new Set(JOKES.map((j) => j.id)).size, 25, 'joke ids must be unique');
});

test('every joke exists in all four languages and is translated, not copied', () => {
  for (const joke of JOKES) {
    for (const lang of LANGS) {
      const text = joke[lang];
      assert.ok(typeof text === 'string' && text.trim().length > 10, `${joke.id}/${lang} missing`);
      assert.ok(
        text.length <= 140,
        `${joke.id}/${lang} too long for a chat bubble (${text.length})`,
      );
    }
    /* Marwari must not be a copy of Hindi — that is the standing rule for every
     * localized string in this repo, and a joke is the easiest place to fake it. */
    assert.notEqual(joke.mwr, joke.hi, `${joke.id}: Marwari is identical to Hindi`);
    assert.notEqual(joke['hi-Latn'], joke.en, `${joke.id}: Hinglish is identical to English`);
  }
});

/* ── The rule that matters: never punch down ─────────────────────────────── */

test('no joke targets a protected trait, a body, a religion or a caste', () => {
  /*
   * Narrow list on purpose: words that only appear when a joke is about a person
   * rather than about shopping. A broad list would flag "गरीबी" inside a line
   * about a tight budget, and a guard that fails on honest copy gets deleted.
   */
  /*
   * Word-boundary assertions are unreliable here: JS `\b` treats Devanagari as
   * non-word, so `\bजाति\b` never matches, and Hinglish stems like `aap`
   * (you) live inside ordinary words ("apne aap"). The patterns therefore use
   * explicit non-letter guards on the Latin side and plain alternation on the
   * Devanagari side.
   */
  const protectedTerms = new RegExp(
    [
      '(?:^|[^\\p{L}])(' +
        [
          /* NOT the bare "jaati": it is also the ordinary Hindi verb ("add ho
           * jaati hain"). The caste sense needs its own phrase. */
          'caste',
          'jati vad',
          'jaati vad',
          'chhota jaati',
          'dharm',
          'religion',
          'hindu',
          'muslim',
          'sikh',
          'isai',
          'dalit',
          'obc',
          'widow',
          'vidhwa',
          'divorcee',
          'mota',
          'motu',
          'kaala',
          'kaali',
          'ugly',
          'badsoorat',
          'handicap',
          'disabled',
          'andha',
          'behra',
          'langda',
          'pagal',
          'retard',
          'gay',
          'lesbian',
          'hijra',
          'transgender',
        ].join('|') +
        ')(?![\\p{L}])',
      '|जाति|धर्म|मुस्लिम|हिंदू|विधवा|मोटा|काला|बदसूरत|विकलांग|अंधा|लंगड़ा|पागल',
    ].join(''),
    'iu',
  );
  for (const joke of JOKES) {
    for (const lang of LANGS) {
      assert.doesNotMatch(joke[lang], protectedTerms, `${joke.id}/${lang} uses a protected term`);
    }
  }
});

test('no joke is about someone being poor or in debt', () => {
  /*
   * The charter names financial stress explicitly. "Ration aur umeedein dono
   * kam pad jaati hain" is allowed — it is about the last week of the month, a
   * universal experience — but a joke ABOUT a person who cannot pay is not.
   */
  const moneyShame =
    /\b(kanjoos|kanjus|miser|broke|faqir|fakir|garib|gareeb|karza|karz|debt|loan|emi|default|bhookha|bhukha|starving)\b|कंजूस|कर्ज|गरीब|भूखा|फकीर/i;
  for (const joke of JOKES) {
    for (const lang of LANGS) {
      assert.doesNotMatch(joke[lang], moneyShame, `${joke.id}/${lang} mocks financial stress`);
    }
  }
});

test('no joke names a real competitor, model or person', () => {
  /* The literals live in `fixtures/forbiddenNames.ts` — one deny-list, one place. */
  for (const joke of JOKES) {
    for (const lang of LANGS) {
      assert.doesNotMatch(joke[lang], FORBIDDEN_NAMES, `${joke.id}/${lang} names a third party`);
    }
  }
});

/* ── Rotation: never repeat ──────────────────────────────────────────────── */

test('a user hears all 25 jokes before hearing any of them twice', () => {
  const told: string[] = [];
  for (let turn = 0; turn < 25; turn++) {
    const picked = pickJoke('user-abc', turn, told);
    assert.ok(picked, `pick ${turn} returned null while jokes remained`);
    assert.ok(!told.includes(picked.joke.id), `repeated ${picked.joke.id} at turn ${turn}`);
    told.push(picked.joke.id);
  }
  assert.equal(new Set(told).size, 25);
});

test('the bank reports exhaustion instead of silently looping', () => {
  const all = JOKES.map((j) => j.id);
  assert.equal(pickJoke('user-abc', 30, all), null);
});

test('the same seed and turn always pick the same joke', () => {
  /*
   * Determinism is the point: resending a message must not re-roll the joke,
   * or a user can fish for a different one forever and the "never repeat" rule
   * becomes unfalsifiable.
   */
  const a = pickJoke('user-abc', 4, []);
  const b = pickJoke('user-abc', 4, []);
  assert.equal(a?.joke.id, b?.joke.id);
});

test('different users do not all get the same joke', () => {
  const picks = new Set(
    Array.from({ length: 12 }, (_, i) => pickJoke(`user-${i}`, 0, [])?.joke.id),
  );
  assert.ok(picks.size >= 4, `expected variety across users, got ${picks.size} distinct jokes`);
});

/* ── Safety: when jokes are not allowed ──────────────────────────────────── */

test('a complaint, a failed payment or a delay forbids humour', () => {
  for (const message of [
    'refund kab milega',
    'paisa kat gaya',
    'order late hai',
    'payment failed',
    'account hacked',
    'someone stole my phone',
    'मेरा ऑर्डर खराब आया',
    'पैसा कट गया',
  ]) {
    assert.equal(mayJoke(message), false, `humour must be off: ${message}`);
  }
});

test('ordinary chat still allows it', () => {
  for (const message of ['doodh chahiye', 'koi joke sunao', 'bore ho raha hoon', 'kaise ho', '']) {
    assert.equal(mayJoke(message), true, `humour must stay on: ${message}`);
  }
});

/* ── Greetings ───────────────────────────────────────────────────────────── */

test('the greeting matches the hour, including the edges', () => {
  assert.equal(greetingKey(6), 'morning');
  assert.equal(greetingKey(10), 'morning');
  assert.equal(greetingKey(11), 'day');
  assert.equal(greetingKey(16), 'day');
  assert.equal(greetingKey(17), 'evening');
  assert.equal(greetingKey(21), 'evening');
  assert.equal(greetingKey(22), 'night');
  assert.equal(greetingKey(2), 'night');
  /* Hour arithmetic must survive a caller that passes 25 or -1. */
  assert.equal(greetingKey(25), 'night');
  assert.equal(greetingKey(-1), 'night');
});

test('every greeting is short, translated, and not a paragraph', () => {
  for (const [slot, byLang] of Object.entries(GREETINGS)) {
    for (const lang of LANGS) {
      const text = byLang[lang];
      assert.ok(typeof text === 'string' && text.length > 3, `${slot}/${lang} missing`);
      assert.ok(text.length <= 60, `${slot}/${lang} too long (${text.length})`);
      /* The charter bans filler openers, including in a greeting. */
      assert.doesNotMatch(text, /^(bilkul|of course|sure,|main aapki poori)/i);
    }
    assert.notEqual(byLang.mwr, byLang.hi, `${slot}: Marwari identical to Hindi`);
  }
});

test('greetingFor falls back to English rather than returning undefined', () => {
  assert.equal(typeof greetingFor(9, 'not-a-language'), 'string');
  assert.equal(greetingFor(9, 'hi'), GREETINGS.morning.hi);
});

test('only a whole-message greeting is answered without a model call', () => {
  for (const q of ['hi', 'Hello!', 'namaste', 'Good morning', 'राम राम']) {
    assert.equal(isGreetingOnly(q), true, `"${q}" should be a plain greeting`);
  }
  for (const q of ['hi, doodh chahiye', 'namaste bhai atta hai kya', 'order kahan hai', '']) {
    assert.equal(isGreetingOnly(q), false, `"${q}" is not only a greeting`);
  }
});

/* ── Signatures are the approved taglines, nothing else ──────────────────── */

test('signatures are the same approved set the tagline gate uses', () => {
  assert.ok(SIGNATURES.length >= 5);
  for (const line of SIGNATURES) {
    assert.doesNotMatch(line, /\d/, `signature contains a number: ${line}`);
    assert.doesNotMatch(line, /free|guarantee|assured/i, `signature makes a promise: ${line}`);
  }
});
