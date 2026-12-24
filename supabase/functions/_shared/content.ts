/**
 * Zaffy's content banks — the charter's jokes, greetings and signatures.
 *
 * ── WHY IN CODE AND NOT IN THE PROMPT ──────────────────────────────────────
 * The charter asks for three things about humour that a prompt cannot deliver:
 *
 *   1. "never repeat the same joke"
 *   2. "never mock protected traits or financial stress"
 *   3. "zero jokes during complaints, failed payments, delays, security"
 *
 * (1) needs memory of what was already said, (2) needs a safety judgement that
 * survives a model in a playful mood, and (3) needs to outrank the user's own
 * requested mode. So the JOKES live here as data, the selection is deterministic
 * from a seed, and the safety gate is the same `needsSeriousTone()` the rest of
 * the charter uses. The prompt is told which joke to use, not asked to invent one
 * — an invented joke is exactly how a model mocks somebody's electricity bill.
 *
 * ── WHY HASH-SEEDED AND NOT RANDOM ─────────────────────────────────────────
 * `pickJoke(userId, turn)` is stable: the same customer, the same turn, the same
 * joke. That makes it testable ("this user does not repeat until the bank is
 * exhausted"), cacheable, and impossible to re-roll by resending a message —
 * which is what a user would do to fish for a different joke.
 */

/** A joke, in all four languages Zaffy speaks. */
export interface Joke {
  /** Stable id — used to track what was already told, and to never reword silently. */
  id: string;
  /** Hinglish — the default voice, and the one the others are written to match. */
  'hi-Latn': string;
  en: string;
  hi: string;
  mwr: string;
}

/**
 * 25 jokes. Every one is about shopping, delivery, prices, chai, or Makrana —
 * never about a person, a body, a caste, a religion, an income, a debt, or how
 * much money somebody has. That rule is enforced by a test, not by good
 * intentions: `zaffy-content.test.ts` asserts no joke matches a protected-term
 * list, so a future addition that breaks the rule fails the build.
 */
export const JOKES: Joke[] = [
  {
    id: 'j01',
    'hi-Latn': 'Doodh khatam hone ka dukh sirf wo jaanta hai jiske ghar me chai ka shauk ho.',
    en: 'Nobody understands an empty milk pouch like a household that runs on chai.',
    hi: 'दूध खत्म होने का दुख वही जानता है जिसके घर में चाय का शौक हो।',
    mwr: 'दूध खतम हुणो रो दुख वै जाणै जेके घर में चा रो शौक हो।',
  },
  {
    id: 'j02',
    'hi-Latn': 'Aata khatam, mehmaan aa gaye — yeh life ka sabse bada timing test hai.',
    en: 'Flour finished and guests arrived: life\u2019s hardest timing test.',
    hi: 'आटा खत्म और मेहमान आ गए — यह ज़िंदगी का सबसे बड़ा timing test है।',
    mwr: 'आटो खतम अर मेहमान आ गया — यो जिंदगी रो सबसूं बड़ो timing test है।',
  },
  {
    id: 'j03',
    'hi-Latn': 'Shopping list bina jaana aur exam bina padhna — result dono ka same hota hai.',
    en: 'Going shopping without a list is like an exam without studying. Same result.',
    hi: 'बिना लिस्ट shopping पर जाना और बिना पढ़े exam देना — रिज़ल्ट एक जैसा ही होता है।',
    mwr: 'बिना लिस्ट shopping जावणो अर बिना पढ्यो exam देवणो — नतीजो एक जैसो ई होवै।',
  },
  {
    id: 'j04',
    'hi-Latn': 'Makrana me ghee ka dabba khatam hona ek national emergency jaisa lagta hai.',
    en: 'A ghee tin running out in Makrana feels like a national emergency.',
    hi: 'मकराना में घी का डिब्बा खत्म होना राष्ट्रीय आपातकाल जैसा लगता है।',
    mwr: 'मकराना में घी रो डिब्बो खतम हुणो राष्ट्रीय आपातकाल जैसो लागै।',
  },
  {
    id: 'j05',
    'hi-Latn': 'Chai ke bina meeting = meeting ke bina decisions. Dono waste.',
    en: 'A meeting without chai is a meeting without decisions. Both wasted.',
    hi: 'चाय के बिना मीटिंग = बिना फैसलों वाली मीटिंग। दोनों बेकार।',
    mwr: 'चा बिना मीटिंग = बिना फैसला आली मीटिंग। दोनों बेकार।',
  },
  {
    id: 'j06',
    'hi-Latn': 'Ghar ka ration list banane me jitna dimag lagta hai, utne me exam pass ho jaye.',
    en: 'The brainpower a household grocery list takes could pass an exam.',
    hi: 'घर की राशन लिस्ट बनाने में जितना दिमाग लगता है, उतने में exam पास हो जाए।',
    mwr: 'घर री राशन लिस्ट बणावण में जितरो दिमाग लागै, उतरे में exam पास हुवै जावै।',
  },
  {
    id: 'j07',
    'hi-Latn': 'Delivery wale ko "bas 5 minute" bolna — sabse badi optimism hai.',
    en: 'Telling the delivery rider "just 5 minutes" is peak optimism.',
    hi: 'डिलीवरी वाले को "बस 5 मिनट" कहना — सबसे बड़ी optimistic बात है।',
    mwr: 'डिलीवरी वाले ने "बस 5 मिनट" कहणो — सबसूं बड़ी optimistic बात है।',
  },
  {
    id: 'j08',
    'hi-Latn': 'Sabzi mandi me bhav-tao me expert banna, phir ghar pe bhool jaana ki kya lena tha.',
    en: 'Become a haggling expert at the market, then forget what you went for.',
    hi: 'सब्ज़ी मंडी में भाव-ताव में expert बन जाना, फिर घर पे भूल जाना कि लेना क्या था।',
    mwr: 'सब्जी मंडी में भाव-ताव में expert बण जावणो, फेर घर आयर भूल जावणो के लेवणो कांय हो।',
  },
  {
    id: 'j09',
    'hi-Latn': 'Ek biscuit ka packet kholne ke baad "sirf ek" bolna sabse bada jhooth hai.',
    en: 'Saying "just one" after opening a biscuit packet is the biggest lie.',
    hi: 'बिस्किट का पैकेट खोलने के बाद "सिर्फ एक" कहना सबसे बड़ा झूठ है।',
    mwr: 'बिस्किट रो पैकेट खोलण रे बाद "बस एक" कहणो सबसूं बड़ो झूठ है।',
  },
  {
    id: 'j10',
    'hi-Latn': 'Budget banane ka asli test: list le kar dukaan pe jaana aur list bhool jaana.',
    en: 'The real budget test: take the list to the shop and forget the list.',
    hi: 'बजट का असली टेस्ट: लिस्ट लेकर दुकान जाना और लिस्ट भूल जाना।',
    mwr: 'बजट रो साचो टेस्ट: लिस्ट लेयर दुकान जावणो अर लिस्ट भूल जावणो।',
  },
  {
    id: 'j11',
    'hi-Latn': 'Namak khatam hone pe pata chalta hai ki padosi ka darwaza kitna kaam ka hai.',
    en: 'Running out of salt is when you discover how useful a neighbour\u2019s door is.',
    hi: 'नमक खत्म होने पे पता चलता है कि पड़ोसी का दरवाज़ा कितना काम का है।',
    mwr: 'लूण खतम हुणे पे पता पड़ै के पड़ोसी रो बार कितरो काम रो है।',
  },
  {
    id: 'j12',
    'hi-Latn': 'Free delivery ka word sunte hi cart me do cheezein apne aap add ho jaati hain.',
    en: 'The words "free delivery" add two items to the cart by themselves.',
    hi: '"Free delivery" सुनते ही cart में दो चीज़ें अपने आप जुड़ जाती हैं।',
    mwr: '"Free delivery" सुणते ई cart में दो चीजां आपोआप जुड़ जावै।',
  },
  {
    id: 'j13',
    'hi-Latn': 'Ghar pe sab kuch hai — phir bhi dukaan pe ja kar "kya lena tha" poochna padta hai.',
    en: 'Everything is at home, yet you still get to the shop and ask what you came for.',
    hi: 'घर पे सब कुछ है — फिर भी दुकान जाकर "क्या लेना था" पूछना पड़ता है।',
    mwr: 'घर पे सब कांय है — फेर भी दुकान जायर "कांय लेवणो हो" पूछणो पड़ै।',
  },
  {
    id: 'j14',
    'hi-Latn': 'Dahi jamne ka wait aur phone charge hone ka wait — dono me sabr chahiye.',
    en: 'Waiting for curd to set and a phone to charge both need the same patience.',
    hi: 'दही जमने का इंतज़ार और फोन चार्ज होने का इंतज़ार — दोनों में सब्र चाहिए।',
    mwr: 'दही जमण रो इंतजार अर फोन चार्ज हुण रो इंतजार — दोनों में सब्र चाइजे।',
  },
  {
    id: 'j15',
    'hi-Latn': 'Chhota packet lena "paisa bachane" ke liye, phir dobara dukaan jaana. Classic.',
    en: 'Buying the small packet to save money, then going back to the shop again. Classic.',
    hi: 'पैसे बचाने के लिए छोटा पैकेट लेना, फिर दोबारा दुकान जाना। Classic।',
    mwr: 'पैसा बचावण खातिर छोटो पैकेट लेवणो, फेर दुबारा दुकान जावणो। Classic।',
  },
  {
    id: 'j16',
    'hi-Latn': 'Makrana me chappal ki dukaan dhoondhna = ek chhoti si treasure hunt.',
    en: 'Finding the right chappal shop in Makrana is a small treasure hunt.',
    hi: 'मकराना में सही चप्पल की दुकान ढूँढना = एक छोटी सी treasure hunt।',
    mwr: 'मकराना में सही चप्पल री दुकान ढूंढणो = एक छोटी सी treasure hunt।',
  },
  {
    id: 'j17',
    'hi-Latn': 'Sabse mehnga item wahi hota hai jo "sirf ek baar" keh kar liya gaya ho.',
    en: 'The most expensive item is always the one you bought "just this once".',
    hi: 'सबसे महंगी चीज़ वही होती है जो "सिर्फ एक बार" कहकर ली गई हो।',
    mwr: 'सबसूं महंगी चीज वई होवै जको "बस एक बार" कह्यर लीजै।',
  },
  {
    id: 'j18',
    'hi-Latn': 'Fridge kholna aur band karna — nutrition ka sabse fast research.',
    en: 'Opening and closing the fridge: the fastest nutrition research there is.',
    hi: 'फ्रिज खोलना और बंद करना — nutrition की सबसे तेज़ रिसर्च।',
    mwr: 'फ्रिज खोलणो अर बंद करणो — nutrition री सबसूं तेज रिसर्च।',
  },
  {
    id: 'j19',
    'hi-Latn': 'Dukaan wale ka "aaj fresh maal aaya hai" — sabse purana marketing line.',
    en: 'The shopkeeper\u2019s "fresh stock just arrived" is the oldest marketing line.',
    hi: 'दुकानदार का "आज फ्रेश माल आया है" — सबसे पुरानी मार्केटिंग लाइन।',
    mwr: 'दुकानदार रो "आज फ्रेश माल आयो है" — सबसूं पुराणी मार्केटिंग लाइन।',
  },
  {
    id: 'j20',
    'hi-Latn': 'Ek chhata lena bhool gaye to barish pakki. Yeh universal law hai.',
    en: 'Forget the umbrella and the rain is guaranteed. Universal law.',
    hi: 'छाता लेना भूल गए तो बारिश पक्की। यह universal law है।',
    mwr: 'छतरी लेवणो भूल गया तो बरसात पक्की। यो universal law है।',
  },
  {
    id: 'j21',
    'hi-Latn': 'Shopping me "thoda sa" bolna khatre ki ghanti hai — thoda kitna hota hai?',
    en: 'Saying "a little" while shopping is a warning sign. How much is a little?',
    hi: 'Shopping में "थोड़ा सा" कहना खतरे की घंटी है — थोड़ा कितना होता है?',
    mwr: 'Shopping में "थोड़ो सो" कहणो खतरा री घंटी है — थोड़ो कितरो होवै?',
  },
  {
    id: 'j22',
    'hi-Latn':
      'Ghar wapas aake pata chalta hai ki dukaan wala sahi bol raha tha — sab "fresh" tha.',
    en: 'Coming home you realise the shopkeeper was right: everything was "fresh".',
    hi: 'घर आकर पता चलता है कि दुकानदार सही बोल रहा था — सब "fresh" था।',
    mwr: 'घर आयर पता पड़ै के दुकानदार साचो कैवतो हो — सब "fresh" हो।',
  },
  {
    id: 'j23',
    'hi-Latn': 'Ration aur umeedein — dono mahine ke aakhri hafte me kam padi jaati hain.',
    en: 'Groceries and hopes both run low in the last week of the month.',
    hi: 'राशन और उम्मीदें — दोनों महीने के आखिरी हफ्ते में कम पड़ जाती हैं।',
    mwr: 'राशन अर आसां — दोनों महीना रे आखरी हफ्ता में कम पड़ जावै।',
  },
  {
    id: 'j24',
    'hi-Latn': 'Makrana ki galiyon me shortcut dhoondhna — Google Maps ka bhi confidence fail.',
    en: 'Finding a shortcut through Makrana lanes can defeat Google Maps too.',
    hi: 'मकराना की गलियों में shortcut ढूँढना — Google Maps का भी confidence फेल।',
    mwr: 'मकराना री गलियां में shortcut ढूंढणो — Google Maps रो भी confidence फेल।',
  },
  {
    id: 'j25',
    'hi-Latn': 'Aaj ka plan: list banao, budget banao, aur phir dukaan pe sab bhool jao.',
    en: 'Today\u2019s plan: make a list, make a budget, then forget both at the shop.',
    hi: 'आज का प्लान: लिस्ट बनाओ, बजट बनाओ, और फिर दुकान पे सब भूल जाओ।',
    mwr: 'आज रो प्लान: लिस्ट बणावो, बजट बणावो, अर फेर दुकान पे सब भूल जावो।',
  },
];

/**
 * Greetings by time of day — charter: 1–2 short lines, never a paragraph.
 * `morning` and `evening` exist because Makrana conversations use them by name;
 * everything between them uses `day`.
 */
export const GREETINGS: Record<'morning' | 'day' | 'evening' | 'night', Record<string, string>> = {
  morning: {
    en: 'Good morning! Chai ka stock check kar lein?',
    hi: 'सुप्रभात! चाय का स्टॉक चेक कर लें?',
    mwr: 'सुबह री राम! चा रो स्टॉक चेक कर लेवां?',
    'hi-Latn': 'Good morning! Chai ka stock check kar lein?',
  },
  day: {
    en: 'Hi! What do you need today?',
    hi: 'नमस्ते! आज क्या चाहिए?',
    mwr: 'राम राम! आज कांय चाइजे?',
    'hi-Latn': 'Hi! Aaj kya chahiye?',
  },
  evening: {
    en: 'Good evening! Dinner ka saaman?',
    hi: 'शुभ संध्या! डिनर का सामान?',
    mwr: 'शुभ संध्या! डिनर रो सामान?',
    'hi-Latn': 'Good evening! Dinner ka saaman?',
  },
  night: {
    en: 'Late night? Zaffy is up too.',
    hi: 'देर रात? ज़ैफी भी जाग रही है।',
    mwr: 'रात देर? Zaffy भी जाग री है।',
    'hi-Latn': 'Late night? Zaffy bhi jaag rahi hai.',
  },
};

/**
 * The charter's approved sign-offs. Same set as `TAGLINES` in identity.ts — kept
 * here as the "signature" concept the charter names, re-exported so there is one
 * source of truth for approved brand text.
 */
export { TAGLINES as SIGNATURES } from './identity.ts';

/** FNV-1a, the same hash the answer cache uses. Stable, no crypto dependency. */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Choose a joke: stable for (user, turn), never one the user already heard.
 *
 * `alreadyTold` is ids already sent in THIS conversation. The charter says
 * "never repeat the same joke" — with 25 jokes and a 128-turn cap there is no
 * way to honour it forever, so the bank is exhausted first and then it is honest:
 * `exhausted: true` lets the caller say "mazaak khatam" instead of silently
 * repeating, which is exactly the tell that a bot is on a loop.
 */
export function pickJoke(
  seedKey: string,
  turn: number,
  alreadyTold: readonly string[],
): { joke: Joke; exhausted: boolean } | null {
  const told = new Set(alreadyTold);
  const fresh = JOKES.filter((j) => !told.has(j.id));
  if (fresh.length === 0) return null;
  const index = hash(`${seedKey}|${turn}`) % fresh.length;
  return { joke: fresh[index], exhausted: fresh.length === 1 };
}

/**
 * Should a joke be allowed right now?
 *
 * Deliberately blunt: the same serious-tone check that guards taglines and modes
 * guards humour, because "the user asked for a joke mode" is not consent to make
 * light of a failed payment that arrives three messages later. An empty query
 * (a greeting tap, not a message) is not serious.
 */
export function mayJoke(message: string): boolean {
  if (!message.trim()) return true;
  return !/(refund|complain|shikayat|kharab|damaged|galat|fraud|cheat|paisa\s*kat|paise\s*kat|fail|failed|blocked|hack|hacked|stolen|stole|theft|loot|chori|safety|emergency|urgent|cancel|late|delay|der\s*ho|शिकायत|खराब|गलत|धोखा|रिफंड|देरी|नहीं मिला|रद्द|पैसा\s*कट)/i.test(
    message,
  );
}

/** Time-of-day key from an IST hour (0–23). Makrana is IST, no DST. */
export function greetingKey(hourIst: number): 'morning' | 'day' | 'evening' | 'night' {
  const h = ((Math.floor(hourIst) % 24) + 24) % 24;
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

/** The greeting for this hour, in the user's language, defaulting to English. */
export function greetingFor(hourIst: number, language: string): string {
  const row = GREETINGS[greetingKey(hourIst)];
  return row[language] ?? row.en;
}

/**
 * Is this message ONLY a greeting ("hi", "namaste", "good morning")?
 *
 * Such a message needs no model call: the time-of-day greeting is already
 * written in all four languages. Deliberately exact-match on the whole message
 * (after normalising punctuation/case) so "hi, doodh chahiye" still goes to
 * the real shopping flow.
 */
const GREETING_ONLY = new Set([
  'hi',
  'hii',
  'hiii',
  'hello',
  'hey',
  'namaste',
  'namaste ji',
  'namaskar',
  'ram ram',
  'ramram',
  'khamma ghani',
  'good morning',
  'good afternoon',
  'good evening',
  'good night',
  'salam',
  'salaam',
  'assalamualaikum',
  'sat sri akal',
  'hola',
  'नमस्ते',
  'नमस्कार',
  'राम राम',
  'खम्मा घणी',
  'सुप्रभात',
]);

export function isGreetingOnly(message: string): boolean {
  const q = message
    .toLowerCase()
    /* Keep combining marks (\p{M}): Devanagari matras are marks, not letters, and
     * stripping them turned "राम राम" into "र म र म" so it never matched. */
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  /* "hi zaffy" is the same act as "hi": addressing the assistant by name does
   * not make a greeting less of a greeting, and the alternative is 20 more
   * lines in the set. Stripped as a whole word so "zafran" survives. */
  const bare = q
    .replace(/\bzaffy\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return bare.length > 0 && GREETING_ONLY.has(bare);
}
