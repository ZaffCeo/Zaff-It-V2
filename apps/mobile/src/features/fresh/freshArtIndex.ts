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
 * on a horizontal rail.
 *
 * Two passes, in this order, because one word is not always one item:
 *
 *   1. **Phrases** — `patta gobhi` is cabbage, not "cauliflower with a prefix".
 *      Checked first, longest-first, so a two-word item always beats the single
 *      word hiding inside it (`sweet potato` must not fall through to potato,
 *      `shimla mirch` must not fall through to chilli).
 *   2. **Whole words** — the everyday case: `bhindi`, `टमाटर`, `okra`.
 *
 * Never a substring, and never a shelf good: "Chikoo Shake" is a packaged drink
 * and "Coconut Oil" is not a coconut — both are stopped by NOT_WHOLE_PRODUCE,
 * which is why its word list grows every time the produce vocabulary does.
 */
const VOCABULARY: readonly (FreshMatch & {
  words: readonly string[];
  phrases?: readonly string[];
})[] = [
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
    words: ['cauliflower', 'gobhi', 'gobi', 'phoolgobhi', 'फूलगोभी', 'गोभी'],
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
  /* ── the vegetable shelf ──────────────────────────────────────────────────
   * 099 stocks the rest of the godown's produce lines. Every item that has a
   * bundled photograph gets an entry here; the ones still waiting on a
   * photograph are listed too, deliberately — a word with no source falls back
   * to the emoji (see `freshArtFor`), so the vocabulary can grow ahead of the
   * art without ever rendering an empty card.
   *
   * Order matters. `capsicum` sits above green chilli because "Shimla Mirch"
   * contains the word mirch, and the bell pepper is the right picture for it.
   */
  {
    labelKey: 'freshCabbage',
    kind: 'vegetable',
    words: ['cabbage', 'pattagobhi', 'bandhgobhi', 'पत्तागोभी'],
    phrases: ['patta gobhi', 'patta gobi', 'bandh gobhi', 'पत्ता गोभी'],
  },
  {
    labelKey: 'freshOkra',
    kind: 'vegetable',
    words: ['okra', 'bhindi', 'bhindhi', 'ladyfinger', 'भिंडी'],
  },
  {
    labelKey: 'freshBrinjal',
    kind: 'vegetable',
    words: ['brinjal', 'baingan', 'bengan', 'eggplant', 'aubergine', 'बैंगन'],
  },
  {
    labelKey: 'freshCapsicum',
    kind: 'vegetable',
    words: ['capsicum', 'shimlamirch', 'bellpepper', 'शिमलामिर्च'],
    phrases: ['shimla mirch', 'shimla mirchi', 'bell pepper', 'शिमला मिर्च'],
  },
  {
    labelKey: 'freshGreenChilli',
    kind: 'vegetable',
    words: ['chilli', 'chili', 'chillies', 'harimirch', 'हरीमिर्च'],
    phrases: ['hari mirch', 'hara mirch', 'green chilli', 'green chili', 'हरी मिर्च'],
  },
  {
    labelKey: 'freshBottleGourd',
    kind: 'vegetable',
    words: ['lauki', 'dudhi', 'bottlegourd', 'calabash', 'लौकी'],
    phrases: ['bottle gourd'],
  },
  {
    labelKey: 'freshBitterGourd',
    kind: 'vegetable',
    words: ['karela', 'karele', 'bittergourd', 'करेला'],
    phrases: ['bitter gourd', 'bitter melon'],
  },
  {
    labelKey: 'freshCarrot',
    kind: 'vegetable',
    words: ['carrot', 'carrots', 'gajar', 'गाजर'],
  },
  {
    labelKey: 'freshRadish',
    kind: 'vegetable',
    words: ['radish', 'mooli', 'muli', 'daikon', 'मूली'],
  },
  {
    labelKey: 'freshCucumber',
    kind: 'vegetable',
    words: ['cucumber', 'kheera', 'khira', 'kakdi', 'खीरा'],
  },
  {
    labelKey: 'freshPumpkin',
    kind: 'vegetable',
    words: ['pumpkin', 'kaddu', 'kaddoo', 'कद्दू'],
  },
  {
    labelKey: 'freshGreenPeas',
    kind: 'vegetable',
    words: ['peas', 'matar', 'मटर'],
    phrases: ['green peas', 'hari matar'],
  },
  {
    labelKey: 'freshTaro',
    kind: 'vegetable',
    words: ['taro', 'arbi', 'arvi', 'colocasia', 'अरबी'],
  },
  {
    labelKey: 'freshBeetroot',
    kind: 'vegetable',
    words: ['beetroot', 'chukandar', 'चुकंदर'],
  },
  {
    labelKey: 'freshSweetPotato',
    kind: 'vegetable',
    words: ['shakarkandi', 'shakarkand', 'sweetpotato', 'शकरकंदी', 'शकरकंद'],
    phrases: ['sweet potato'],
  },
  {
    labelKey: 'freshSpinach',
    kind: 'vegetable',
    words: ['spinach', 'palak', 'पालक'],
  },
  {
    labelKey: 'freshCoriander',
    kind: 'vegetable',
    words: ['coriander', 'dhaniya', 'dhania', 'cilantro', 'धनिया'],
  },
  {
    labelKey: 'freshFenugreek',
    kind: 'vegetable',
    words: ['fenugreek', 'methi', 'मेथी'],
  },
  {
    labelKey: 'freshGinger',
    kind: 'vegetable',
    words: ['ginger', 'adrak', 'adarak', 'अदरक'],
  },
  {
    labelKey: 'freshGarlic',
    kind: 'vegetable',
    words: ['garlic', 'lehsun', 'lahsun', 'lasan', 'लहसुन'],
  },
  {
    labelKey: 'freshGuarPhali',
    kind: 'vegetable',
    words: ['guar', 'gawar', 'guarphali', 'clusterbeans', 'ग्वार', 'ग्वारफली'],
    phrases: ['guar phali', 'cluster beans'],
  },
  {
    labelKey: 'freshSangri',
    kind: 'vegetable',
    words: ['sangri', 'sangari', 'सांगरी'],
  },
  {
    labelKey: 'freshKachri',
    kind: 'vegetable',
    words: ['kachri', 'kachari', 'काचरी'],
  },
  /* ── the fruit shelf, continued ─────────────────────────────────────────── */
  {
    labelKey: 'freshChikoo',
    kind: 'fruit',
    words: ['chikoo', 'chiku', 'sapota', 'sapodilla', 'चीकू'],
  },
  {
    labelKey: 'freshCustardApple',
    kind: 'fruit',
    words: ['sitaphal', 'custardapple', 'sharifa', 'सीताफल'],
    phrases: ['custard apple'],
  },
  {
    labelKey: 'freshPear',
    kind: 'fruit',
    words: ['pear', 'pears', 'nashpati', 'नाशपाती'],
  },
  {
    labelKey: 'freshAmla',
    kind: 'fruit',
    words: ['amla', 'amala', 'gooseberry', 'आंवला'],
  },
  {
    labelKey: 'freshCoconut',
    kind: 'fruit',
    words: ['coconut', 'nariyal', 'naariyal', 'नारियल'],
  },
  {
    labelKey: 'freshSweetLime',
    kind: 'fruit',
    words: ['sweetlime', 'mosambi', 'musambi', 'मौसंबी'],
    phrases: ['sweet lime'],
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
  /*
   * Oils, pastes and waters are the shelf twins of produce: "Coconut Oil" is not
   * a coconut, "Ginger Garlic Paste" is not ginger, and "Coconut Water" is a
   * packaged drink. Without these three words every one of them inherited the
   * produce photograph the moment the 099 vocabulary landed.
   */
  'oil',
  'tel',
  'paste',
  'water',
  'pani',
  'tea',
  'chai',
  'murabba',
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

  /*
   * Pass 1 — multi-word items, longest phrase first.
   *
   * Sorting by word count rather than trusting table order means a future entry
   * like `sweet lime` cannot be shadowed by a shorter `lime` added above it; the
   * specific item always wins, which is the property the customer sees.
   */
  const joined = ` ${tokens.join(' ')} `;
  const withPhrases = VOCABULARY.filter((entry) => entry.phrases?.length).sort(
    (a, b) => longestPhrase(b) - longestPhrase(a),
  );
  for (const entry of withPhrases) {
    for (const phrase of entry.phrases ?? []) {
      const normalized = nameWords(phrase).join(' ');
      if (normalized && joined.includes(` ${normalized} `)) {
        return { labelKey: entry.labelKey, kind: entry.kind };
      }
    }
  }

  /* Pass 2 — a single whole word, which is what most catalogue names are. */
  for (const entry of VOCABULARY) {
    if (tokens.some((token) => entry.words.includes(token))) {
      return { labelKey: entry.labelKey, kind: entry.kind };
    }
  }
  return null;
}

/** Word count of an entry's longest phrase — the pass-1 ordering key. */
function longestPhrase(entry: { phrases?: readonly string[] }): number {
  return (entry.phrases ?? []).reduce((max, phrase) => Math.max(max, nameWords(phrase).length), 0);
}

/** Every item the counter knows, for the legend and for tests. */
export const FRESH_VOCABULARY = VOCABULARY;
