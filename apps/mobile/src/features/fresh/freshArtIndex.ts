/**
 * Which photograph a product name deserves — the pure half.
 *
 * ## Why this is not in `freshArt.ts`
 *
 * `freshArt.ts` holds `require('../../../assets/fresh/…')`, which only Metro can
 * resolve: there is no such thing as a `.webp` module to Node. That makes the
 * whole file untestable under `node --test`, and the interesting logic here is
 * not the asset — it is the **matching rule**, which has exactly the shape of a
 * bug that ships silently: a loose match puts a mango on a mango pickle, a
 * strict one puts no photo on "Aam (Kesar)".
 *
 * So the rule lives here, with no imports at all, and `freshRail.ts` and the
 * test can both reach it. `freshArt.ts` is then a thin table from `labelKey` to
 * the bundled image.
 */

/** What the photo is, and which counter it belongs on. */
export interface FreshMatch {
  /** Dictionary key for the item's name — also its identity in the rail. */
  labelKey: string;
  kind: 'fruit' | 'vegetable';
}

/**
 * The catalogue vocabulary, in the words sellers actually type.
 *
 * `labelKey` doubles as the dedupe key: two listings that resolve to the same
 * photo are the same thing to a shopper, which is the only identity that matters
 * on a horizontal rail. Order is irrelevant because matching is by whole word
 * and no two entries share a word.
 */
const VOCABULARY: readonly (FreshMatch & { words: readonly string[] })[] = [
  { labelKey: 'freshMango', kind: 'fruit', words: ['mango', 'mangoes', 'mangos', 'aam', 'आम'] },
  { labelKey: 'freshBanana', kind: 'fruit', words: ['banana', 'bananas', 'kela', 'केला'] },
  { labelKey: 'freshApple', kind: 'fruit', words: ['apple', 'apples', 'seb', 'सेब'] },
  {
    labelKey: 'freshPomegranate',
    kind: 'fruit',
    words: ['pomegranate', 'pomegranates', 'anar', 'anaar', 'अनार'],
  },
  {
    labelKey: 'freshOrange',
    kind: 'fruit',
    words: ['orange', 'oranges', 'santra', 'santara', 'mosambi', 'संतरा', 'मौसंबी'],
  },
  { labelKey: 'freshGrapes', kind: 'fruit', words: ['grape', 'grapes', 'angoor', 'angur', 'अंगूर'] },
  { labelKey: 'freshPapaya', kind: 'fruit', words: ['papaya', 'papayas', 'papita', 'पपीता'] },
  { labelKey: 'freshGuava', kind: 'fruit', words: ['guava', 'guavas', 'amrood', 'amrud', 'अमरूद'] },
  {
    labelKey: 'freshPineapple',
    kind: 'fruit',
    words: ['pineapple', 'pineapples', 'ananas', 'अनानास'],
  },
  { labelKey: 'freshTomato', kind: 'vegetable', words: ['tomato', 'tomatoes', 'tamatar', 'टमाटर'] },
  {
    labelKey: 'freshOnion',
    kind: 'vegetable',
    words: ['onion', 'onions', 'pyaz', 'pyaaz', 'kanda', 'प्याज़', 'प्याज'],
  },
  {
    labelKey: 'freshPotato',
    kind: 'vegetable',
    words: ['potato', 'potatoes', 'aalu', 'aloo', 'आलू'],
  },
  {
    labelKey: 'freshCauliflower',
    kind: 'vegetable',
    words: ['cauliflower', 'gobhi', 'gobi', 'फूलगोभी', 'गोभी'],
  },
  /*
   * Watermelon was in the catalogue and missing from this table — the founder's
   * own godown lists `Tarbooz`, and without an entry it fell through to the emoji
   * fallback while every other fruit had a photograph.
   */
  {
    labelKey: 'freshWatermelon',
    kind: 'fruit',
    words: ['watermelon', 'tarbooz', 'tarbuj', 'तरबूज़', 'तरबूज'],
  },
];

/**
 * Words that mean "this is a different product that happens to contain a fruit
 * name". A pickled mango, a banana chip and a mango drink are shelf goods; they
 * keep their emoji and do not get a produce photograph.
 */
const NOT_WHOLE_PRODUCE = new Set([
  'pickle',
  'achar',
  'achaar',
  'jam',
  'chips',
  'chip',
  'juice',
  'shake',
  'dry',
  'dried',
  'powder',
  'masala',
  'sauce',
  'ketchup',
  'candy',
  'namkeen',
  /*
   * Seeds are the case that actually bit: "Watermelon Seeds" is magaz, a dry
   * grocery item sold by weight, and it was inheriting the watermelon fruit
   * photograph the moment Tarbooz gained a vocabulary entry. Same rule as
   * `juice` and `candy` above — naming a fruit does not make it produce.
   */
  'seed',
  'seeds',
  'beej',
  'बीज',
  'अचार',
  'चिप्स',
  'जूस',
  'पाउडर',
]);

/** Split a name into lowercase words, keeping Devanagari letters intact. */
export function nameWords(name: string): string[] {
  /*
   * Split on anything that is not part of a word, in any script.
   *
   * `\p{M}` is not optional here and this is the trap: a Devanagari word is not
   * made of letters. `टमाटर` is ट + म + ट + र with a vowel mark (`ा`) after the
   * second ट, and that mark is a *combining* character, not a letter. Splitting
   * on `[^\p{L}\p{N}]` therefore cuts the word in half — `[ 'टम', 'टर' ]` — and
   * every Hindi product name silently stops matching its photograph. Marks
   * belong to the word they sit on.
   *
   * (`u` is mandatory for `\p{…}` at all, and an explicit `\u0900-\u097F`
   * range is what ESLint's `no-misleading-character-class` rejects, because
   * written as a range the matras do not mean what they look like.)
   */
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * The item a product name refers to, or `null` when there is no honest answer.
 *
 * `null` is a real outcome, not a failure: the caller keeps the emoji. Never
 * return "the closest thing" — a mango on a jar of pickle is worse than a jar.
 */
export function freshMatch(name: string): FreshMatch | null {
  const tokens = nameWords(name);
  if (tokens.length === 0) return null;
  if (tokens.some((token) => NOT_WHOLE_PRODUCE.has(token))) return null;

  for (const entry of VOCABULARY) {
    if (tokens.some((token) => entry.words.includes(token))) {
      return { labelKey: entry.labelKey, kind: entry.kind };
    }
  }
  return null;
}

/** Every item the counter knows, for the legend and for tests. */
export const FRESH_VOCABULARY = VOCABULARY;
