/**
 * The shopping half of Zaffy's brain: what the customer is actually asking for,
 * before any model or catalogue call happens.
 *
 * ── WHY THIS IS NOT A CHATBOT ───────────────────────────────────────────────
 * "Mujhe bread chahiye" is not a search for the word `bread`. It is a request
 * that needs one question answered first — white, brown or milk bread — and the
 * difference between a keyword bot and a shopping companion is exactly that
 * question. The 100-question brief says the same thing in one line: Zaffy ko
 * customer ki shopping samajhni chahiye, sirf keywords nahi.
 *
 * So this file turns a sentence into a small structured intent (budget,
 * category, quantity, occasion, ambiguity) and then either:
 *
 *   - hands a concrete term to the catalogue (`productAnswers.ts`), or
 *   - asks the one clarifying question that makes the next turn answerable.
 *
 * Both are free: no model round, no API call. A clarifying question costs one
 * message and saves a wrong recommendation, which is the trade the brief asks
 * for ("ek sahi sawaal, das galat purchases se better hai").
 *
 * ── WHAT IT REFUSES TO DO ───────────────────────────────────────────────────
 * It never guesses a product. If the sentence is a complaint, an order question,
 * a payment problem or a wallet question, `shoppingIntent` returns nothing —
 * those have their own paths, and a cheerful "white, brown ya milk bread?" in
 * front of "mere paise refund karo" is the worst failure this file could have.
 */

import type { FaqLanguage } from './faq.ts';

/** Catalogue category slugs that exist in the database (004, 018). */
export const CATEGORY_SLUGS = [
  'dairy-breakfast',
  'atta-rice-dal',
  'oils-masala',
  'snacks-biscuits',
  'household-cleaning',
  'fruits-veggies',
] as const;

export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

/** A discovery topic that is too broad to search as typed. */
export type DiscoveryTopic =
  | 'bread'
  | 'milk'
  | 'grocery'
  | 'snacks'
  | 'fruits'
  | 'vegetables'
  | 'healthy'
  | 'gift'
  | 'anything'
  | 'cheapest';

export interface ShoppingIntent {
  /** Rupees → paise, or null when the sentence names no budget. */
  budgetPaise: number | null;
  /** The catalogue category the sentence points at, when it points at one. */
  category: CategorySlug | null;
  /** "2 packet", "1 kg", "500 g" — the first quantity in the sentence. */
  quantity: string | null;
  /** Why the customer is shopping, when they said so. */
  occasion: 'guests' | 'birthday' | 'weekly' | 'monthly' | null;
  /** Set only when the request is too broad to search as typed. */
  discovery: DiscoveryTopic | null;
}

/**
 * Words that mean "this is a support problem, not a shopping request".
 *
 * Kept broad on purpose: a false negative here shows a cheerful product question
 * to a customer whose order is late, which is worse than one model round.
 */
const NOT_SHOPPING =
  /\b(refund|paise\s+wapas|paisa\s+wapas|complaint|shikayat|damaged|fata|toota|missing|galat\s+item|expired|cancel|galat\s+price|bill|invoice|order|rider|delivery\s+address|wallet|zcoin|z\s*coin|payment|upi|otp|password|support|complaint)\b|ऑर्डर|रिफंड|शिकायत|पेमेंट/i;

const CATEGORY_WORDS: Array<{ slug: CategorySlug; words: RegExp }> = [
  {
    slug: 'dairy-breakfast',
    words:
      /\b(doodh|dudh|milk|dahi|curd|yogurt|paneer|butter|makhan|bread|egg|eggs|ande|breakfast|cheese|ghee)\b|दूध|दही|पनीर|ब्रेड|अंडे/i,
  },
  {
    slug: 'atta-rice-dal',
    words:
      /\b(atta|aata|flour|rice|chawal|dal|daal|besan|sooji|rava|sugar|cheeni|poha|suji)\b|आटा|चावल|दाल|चीनी/i,
  },
  {
    slug: 'oils-masala',
    words:
      /\b(oil|tel|masala|spice|spices|haldi|mirch|namak|salt|jeera|dhaniya)\b|तेल|मसाला|नमक|हल्दी/i,
  },
  {
    slug: 'snacks-biscuits',
    words:
      /\b(snack|snacks|biscuit|biscuits|chips|namkeen|chocolate|juice|cold\s*drink|samosa|kurkure)\b|स्नैक|बिस्किट|चिप्स|नमकीन/i,
  },
  {
    slug: 'household-cleaning',
    words:
      /\b(soap|sabun|detergent|surf|cleaner|cleaning|toothpaste|shampoo|harpic|phenyl|tissue|dishwash)\b|साबुन|सर्फ|क्लीनर|शैम्पू/i,
  },
  {
    slug: 'fruits-veggies',
    words:
      /\b(fruit|fruits|apple|seb|banana|kela|orange|santra|vegetable|vegetables|sabzi|sabji|aloo|pyaz|onion|tamatar|tomato|gobhi|bhindi|palak|dhania|mirchi|adrak|lehsun)\b|फल|सब्जी|आलू|प्याज|टमाटर/i,
  },
];

/** Broad requests that need one question before a search is possible. */
const DISCOVERY_WORDS: Array<{ topic: DiscoveryTopic; words: RegExp }> = [
  { topic: 'bread', words: /\bbread\b|ब्रेड/i },
  { topic: 'milk', words: /\b(doodh|dudh|milk)\b|दूध/i },
  {
    topic: 'grocery',
    words:
      /\b(grocery|groceries|ghar\s+ka\s+samana|rashan|ration|essentials|daily\s+use)\b|किराना|राशन/i,
  },
  { topic: 'snacks', words: /\b(snacks?|namkeen|biscuits?)\b|स्नैक|नमकीन/i },
  { topic: 'fruits', words: /\b(fruits?|phal)\b|फल/i },
  { topic: 'vegetables', words: /\b(sabzi|sabji|vegetables?|bhaji)\b|सब्जी/i },
  { topic: 'healthy', words: /\b(healthy|health|diet|protein|nutritious)\b|हेल्दी|डाइट/i },
  { topic: 'gift', words: /\b(gift|gifts|birthday|present|tohfa)\b|गिफ्ट|तोहफा|जन्मदिन/i },
  {
    topic: 'anything',
    words:
      /\b(kuch\s+achha|kuch\s+accha|suggest|recommend|kya\s+kharidu|kya\s+kharidna|samajh\s+nahi)\b|सुझाओ|क्या\s+खरीद/i,
  },
  {
    topic: 'cheapest',
    words: /\b(sasta|sasta|sabse\s+sasta|cheapest|budget\s+mein|lowest\s+price)\b|सस्ता/i,
  },
];

/**
 * Rupees named in the sentence, as paise, or null.
 *
 * A currency marker is required (`₹`, `rs`, `rupees`, `rupaye`, `inr`) or the
 * explicit "ke andar" phrase — otherwise "1 kg" and "2 packet" would parse as
 * budgets of one and two rupees, and every quantity in the app would filter the
 * catalogue to nothing.
 */
export function parseBudget(text: string): number | null {
  const q = text.toLowerCase().replace(/,/g, '');
  const patterns = [
    /(?:₹|rs\.?|inr|rupees?|rupaye)\s*(\d{2,7})/,
    /(\d{2,7})\s*(?:₹|rs\b|rupees?|rupaye|inr)/,
    /(\d{2,7})\s*(?:ke\s+andar|ke\s+andr|ke\s+beech)/,
    /\bbudget\s*(?:hai|is)?\s*(\d{2,7})/,
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (!m) continue;
    const rupees = Number(m[1]);
    if (!Number.isFinite(rupees)) continue;
    /* A budget under ₹10 or over ₹1,00,000 is not a shopping budget; it is a
       misparsed number, and filtering on it would empty the catalogue. */
    if (rupees < 10 || rupees > 100_000) continue;
    return rupees * 100;
  }
  return null;
}

/** "2 packet", "1 kg", "500 g", "3" — the quantity as typed, not converted. */
export function parseQuantity(text: string): string | null {
  const m = text.match(
    /\b(\d{1,3})\s*(kg|kgs|kilo|g|gm|gram|packet|packets|pack|packs|piece|pieces|litre|liter|ltr|ml|dozen)\b/i,
  );
  return m ? `${m[1]} ${m[2].toLowerCase()}` : null;
}

function detectCategory(text: string): CategorySlug | null {
  for (const row of CATEGORY_WORDS) {
    if (row.words.test(text)) return row.slug;
  }
  return null;
}

function detectOccasion(text: string): ShoppingIntent['occasion'] {
  if (/\b(mehmaan|mehman|guests?|guest|party)\b/i.test(text)) return 'guests';
  if (/\b(birthday|janmdin|janamdin)\b/i.test(text)) return 'birthday';
  if (/\b(weekly|hafte\s+ka|hafte\s+bhar)\b/i.test(text)) return 'weekly';
  if (/\b(monthly|mahine\s+ka|mahina|ration|rashan)\b/i.test(text)) return 'monthly';
  return null;
}

/**
 * The intent behind a shopping sentence, or null when it is not shopping.
 *
 * Null is the important return value: complaints, order questions, payments and
 * wallet questions must never be turned into a product suggestion.
 */
export function shoppingIntent(text: string): ShoppingIntent | null {
  const q = text.trim();
  if (q.length === 0 || q.length > 200) return null;
  if (NOT_SHOPPING.test(q)) return null;

  const category = detectCategory(q);
  const budgetPaise = parseBudget(q);
  const discovery = DISCOVERY_WORDS.find((row) => row.words.test(q))?.topic ?? null;

  /* Nothing to go on: no category, no budget, no discovery word. The model
     handles it — this file is for sentences it can act on. */
  if (!category && !discovery && budgetPaise === null) return null;

  return {
    budgetPaise,
    category,
    quantity: parseQuantity(q),
    occasion: detectOccasion(q),
    discovery,
  };
}

/** Copy for the clarifying question, per topic, in the four shipped languages. */
const CLARIFY: Record<FaqLanguage, Record<DiscoveryTopic, string>> = {
  en: {
    bread: 'Sure! White, brown or milk bread?',
    milk: 'Toned, full cream or standard milk?',
    grocery: 'Daily essentials, or the whole week ka stock?',
    snacks: 'Biscuits, namkeen or a cold drink?',
    fruits: 'Seasonal fruits, or something specific like apple or banana?',
    vegetables: 'For today sabzi, or the weekly stock?',
    healthy: 'Fruits, dry fruits or healthy snacks?',
    gift: 'Who is it for, and what budget?',
    anything: 'Happy to! Which side — grocery, snacks, dairy or household?',
    cheapest: 'Which category should I find the lowest price in?',
  },
  hi: {
    bread: 'ज़रूर! White, brown या milk bread?',
    milk: 'Toned, full cream या standard दूध?',
    grocery: 'रोज़ की ज़रूरत, या पूरे हफ्ते का स्टॉक?',
    snacks: 'बिस्किट, नमकीन या कोल्ड ड्रिंक?',
    fruits: 'मौसमी फल, या कोई खास जैसे सेब या केला?',
    vegetables: 'आज की सब्जी के लिए, या हफ्ते भर का स्टॉक?',
    healthy: 'फल, ड्राई फ्रूट्स या हेल्दी स्नैक्स?',
    gift: 'किसके लिए है, और कितना बजट?',
    anything: 'बिल्कुल! किस तरफ — किराना, स्नैक्स, डेयरी या घरेलू?',
    cheapest: 'किस कैटेगरी में सबसे सस्ता ढूँढूँ?',
  },
  'hi-Latn': {
    bread: 'Zaroor! White, brown ya milk bread?',
    milk: 'Toned, full cream ya standard doodh?',
    grocery: 'Roz ki zaroorat, ya poore hafte ka stock?',
    snacks: 'Biscuit, namkeen ya cold drink?',
    fruits: 'Seasonal fruits, ya koi specific jaise apple ya kela?',
    vegetables: 'Aaj ki sabzi ke liye, ya hafte bhar ka stock?',
    healthy: 'Fruits, dry fruits ya healthy snacks?',
    gift: 'Kiske liye hai, aur kitna budget?',
    anything: 'Bilkul! Kis taraf — grocery, snacks, dairy ya household?',
    cheapest: 'Kis category me sabse sasta dhoondhun?',
  },
  mwr: {
    bread: 'जरूर! White, brown या milk bread?',
    milk: 'Toned, full cream या standard दूध?',
    grocery: 'रोज़ की जरूरत, या पूरे हफ्ते को स्टॉक?',
    snacks: 'बिस्किट, नमकीन या ठंडो पेय?',
    fruits: 'मौसमी फल, या कोई खास जको सेब या केलो?',
    vegetables: 'आज की सब्जी खातिर, या हफ्ते भर को स्टॉक?',
    healthy: 'फल, ड्राई फ्रूट्स या हेल्दी स्नैक्स?',
    gift: 'किसा खातिर है, अर कितरो बजट?',
    anything: 'बिल्कुल! किण तरफ — किराना, स्नैक्स, डेयरी या घरेलू?',
    cheapest: 'किण कैटेगरी में सबसूं सस्तो ढूँढूँ?',
  },
};

/**
 * The one question that makes the next turn answerable, or null.
 *
 * Fires only when the request is broad *and* names no budget — "₹100 ke andar
 * snacks" is answerable by a filtered search, so asking "biscuits or namkeen?"
 * there would be a wasted turn.
 */
export function clarifyReply(intent: ShoppingIntent, language: FaqLanguage): string | null {
  if (!intent.discovery) return null;
  if (intent.budgetPaise !== null) return null;
  const copy = CLARIFY[language] ?? CLARIFY.en;
  return copy[intent.discovery] ?? null;
}

/**
 * The word to hand the catalogue search for this intent.
 *
 * A discovery topic searches as the product noun ("snacks"), not as the whole
 * sentence — "₹100 ke andar snacks dikhao" has no price marker, so the
 * `productQuery` probe cannot build a term for it and the budget would be lost.
 */
const DISCOVERY_TERM: Record<DiscoveryTopic, string | null> = {
  bread: 'bread',
  milk: 'milk',
  grocery: 'grocery',
  snacks: 'snacks',
  fruits: 'fruit',
  vegetables: 'sabzi',
  healthy: 'dry fruit',
  gift: null,
  anything: null,
  cheapest: null,
};

const CATEGORY_TERM: Record<CategorySlug, string> = {
  'dairy-breakfast': 'milk',
  'atta-rice-dal': 'atta',
  'oils-masala': 'oil',
  'snacks-biscuits': 'snacks',
  'household-cleaning': 'soap',
  'fruits-veggies': 'sabzi',
};

export function catalogueTerm(intent: ShoppingIntent): string | null {
  if (intent.discovery) return DISCOVERY_TERM[intent.discovery];
  if (intent.category) return CATEGORY_TERM[intent.category];
  return null;
}

/** Rows the customer can actually afford, cheapest first. */
export function withinBudget<T extends { selling_price_paise?: number | string | null }>(
  rows: readonly T[],
  budgetPaise: number | null,
): T[] {
  if (budgetPaise === null) return [...rows];
  return rows
    .filter((row) => {
      const price = Number(row.selling_price_paise);
      return Number.isFinite(price) && price > 0 && price <= budgetPaise;
    })
    .sort((a, b) => Number(a.selling_price_paise) - Number(b.selling_price_paise));
}

/**
 * The five rules from the brief, as prompt text.
 *
 * They live here rather than inline in the edge function so the prompt and the
 * tests read the same words — a rule that exists only in the prompt cannot be
 * asserted, and this repo's rule is that a rule worth having is worth pinning.
 */
export function shoppingCharter(): string {
  return [
    'SHOPPING CHARTER (you are a shopping companion, not a chatbot):',
    '1. PRODUCT AWARENESS: name only products, prices, stock and variants that came back in a <tool_result>. Never describe an item from memory.',
    '2. SMART SUGGESTIONS: match what the customer needs (budget, quantity, occasion, diet). Never dump random products.',
    '3. BUDGET INTELLIGENCE: when a budget is stated, build the best combination inside it and say what it totals. If nothing fits, say so and name the cheapest real option.',
    '4. HONEST ASSISTANCE: no invented discounts, stock, quality claims, expiry dates or delivery promises. If a fact is not in the data, say you do not have it.',
    '5. ACTION CONFIRMATION: before changing the basket, restate product, quantity and price. The customer confirms the order and the payment — never you.',
    'GOLDEN PRINCIPLE: your job is not to make the customer buy more; it is to make them buy right. When a cheaper or better-suited option exists, say it.',
  ].join('\n');
}
