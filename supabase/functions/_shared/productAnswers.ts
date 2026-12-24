/**
 * "Tata salt ka price kya hai" answered from the catalogue, with no model round.
 *
 * ── WHY ─────────────────────────────────────────────────────────────────────
 * Price and stock questions are the single most common thing a shopping
 * assistant is asked, and they are also the easiest to answer: the number is in
 * `products`, one indexed search away. Until this file existed they went
 * through the model — one call to decide to call `search_products`, a second
 * call to turn the rows into a sentence — and the second call's only real work
 * was putting "₹" in front of a number it had been given.
 *
 * On the free tiers that matters twice: a price question is `quality` tier by
 * `routeTier` (money is involved, correctly), and the quality pool is the
 * smallest one we have (Gemini Flash, 20 requests a day). A deterministic
 * formatter turns those into zero calls.
 *
 * ── THE RULE FOR WHAT QUALIFIES ─────────────────────────────────────────────
 * A question is answered here only when:
 *   - it names something to look up (a term survives stop-word removal), and
 *   - it asks about price/stock in a way a row can answer, and
 *   - nothing personal is in play (`needsLiveData` is the caller's guard, and
 *     this module refuses the same shapes independently), and
 *   - the catalogue actually returned rows. Empty results fall through to the
 *     model, because "nahi mila" deserves a suggestion, not silence.
 *
 * A question that merely *mentions* a product is not one of these: "atta, doodh
 * aur 2 kg chawal cart me daalo" is a task, and it goes to the tools.
 */

import { inr } from './money.ts';
import type { FaqLanguage } from './faq.ts';
import { withinBudget } from './shopping.ts';

/** One row of `public.search_products` (see 016_search_synonyms.sql). */
export interface CatalogueRow {
  name?: string | null;
  brand?: string | null;
  unit_label?: string | null;
  selling_price_paise?: number | string | null;
  mrp_paise?: number | string | null;
  available_to_sell?: number | string | null;
  store_name?: string | null;
}

/** Words that make it a price/stock question. */
const ASK_MARKERS =
  /\b(price|rate|rates|mrp|cost|kitne\s*ka|kitna\s*ka|kitne\s*me|kitne\s*mein|kimat|keemat|daam|dam|stock|available|milega|milegi|milta|milti|hai\s*kya|hain\s*kya|chahiye|do\s*you\s*have)\b|कीमत|दाम|कितने|कितना|स्टॉक|मिलेगा|मिलेगी|है\s*क्या/i;

/**
 * The weakest marker: a bare "X hai" / "X hain" at the end. It is also the most
 * common way to ask for an item, so it is allowed only when the term is short —
 * otherwise "upi se payment kar sakte hain" becomes a catalogue search.
 */
const TRAILING_HAI = /\b(hai|hain)\s*[?.!]*\s*$/i;

/** Subjects that are never a catalogue product, whatever the sentence shape. */
const NOT_A_PRODUCT =
  /\b(payment|pay|upi|razorpay|cod|wallet|refund|return|cancel|order|delivery|deliver|address|charge|charges|fee|fees|timing|timings|khata|account|bill|invoice|support|help|offer|offers|coupon|damaged|fata|toota|missing|expired|complaint|shikayat|galat|replacement)\b/i;
/* "aata" is both flour and the verb "comes to" — the phrase decides, not the
   word. "aata kitne ka hai" must stay a catalogue question. */
const VERB_PHRASE = /\bkaam\s+aata\b|\bkis\s+kaam\b/i;

/**
 * Words that describe a *question about* a product, never the product itself.
 *
 * The stop-list below removes grammar; this list removes concepts. Without it,
 * "Zaff Coin kya hai" searched the catalogue for "zaff coin" and "Ek item
 * missing hai" searched for "missing" — a real RPC spent on a complaint, and an
 * empty result shown as if the shop had nothing. A term made only of these words
 * is not a product search, so `productQuery` returns null and the question goes
 * to the path that can answer it.
 */
const CONCEPT_WORDS = new Set([
  'product',
  'products',
  'item',
  'items',
  'brand',
  'brands',
  'size',
  'quantity',
  'original',
  'expiry',
  'expire',
  'vegetarian',
  'veg',
  'nonveg',
  'difference',
  'discount',
  'offer',
  'offers',
  'coupon',
  'replacement',
  'refund',
  'missing',
  'galat',
  'bill',
  'total',
  'basket',
  'cart',
  'order',
  'delivery',
  'coin',
  'coins',
  'zcoin',
  'seller',
  'shop',
  'shopkeeper',
  'free',
  'move',
  'zaff',
  'healthy',
  'khana',
  'cheez',
  'cheezein',
  'cheezon',
  'bachchon',
  'bacchon',
  'bache',
  'kids',
  'children',
  'gift',
  'sasta',
  'saste',
  'mehenga',
  'mehnga',
  'best',
  'quality',
  'naya',
  'nayi',
  /* Follow-up questions that name no product: "isse achha kuch hai", "kis kaam
     aata hai", "worth buying", "value for money", "zaroori cheezein". */
  'achha',
  'accha',
  'kaam',
  'worth',
  'buying',
  'value',
  'money',
  'zaroori',
  'mann',
  'man',
  'hua',
  'hui',
  'hai',
  'kaunsi',
  'packet',
]);

/**
 * Words that never belong in a search term: the question, not the product.
 *
 * Kept deliberately small. A long stop-list starts eating real product words
 * ("hai" is in "Haldi"), so anything not listed here is treated as part of the
 * product name and left for the search RPC to match.
 */
const STOPWORDS = new Set([
  'ka',
  'ki',
  'ke',
  'ko',
  'me',
  'mein',
  'se',
  'par',
  'hai',
  'hain',
  'kya',
  'ky',
  'kyu',
  'kyun',
  'batao',
  'bata',
  'do',
  'de',
  'dedo',
  'karo',
  'kar',
  'chahiye',
  'milega',
  'milegi',
  'kab',
  'kabtak',
  'kabhi',
  'kal',
  'hoga',
  'hogi',
  'lagega',
  'lagegi',
  'time',
  'din',
  'bahar',
  'bahut',
  'zyada',
  'jyada',
  'itna',
  'itni',
  'itne',
  'fresh',
  'budget',
  'nahi',
  'nahin',
  'mat',
  'bhi',
  'sirf',
  'bas',
  'aur',
  'tha',
  'thi',
  'the',
  'karne',
  'kar',
  'liye',
  'milta',
  'milti',
  'price',
  'rate',
  'rates',
  'mrp',
  'cost',
  'stock',
  'available',
  'kitne',
  'kitna',
  'kitni',
  'kaun',
  'konsa',
  'kaunsa',
  'konsi',
  'aaj',
  'abhi',
  'please',
  'pls',
  /* Pronouns: "mujhe bread chahiye" used to search for "mujhe bread", which
     matches nothing and made a stocked item look unavailable. */
  'mujhe',
  'mujhko',
  'muje',
  'mere',
  'mera',
  'meri',
  'hume',
  'humein',
  'hame',
  'hamein',
  'i',
  'me',
  'my',
  'want',
  'need',
  'kripya',
  'liye',
  'liya',
  'li',
  'khatir',
  /* Determiners and pronouns that survived the first pass: "ye product" searched
     for "ye product" and "gift lena" for "gift lena". */
  'ye',
  'yeh',
  'iska',
  'iske',
  'iski',
  'isse',
  'isme',
  'inme',
  'ise',
  'usme',
  'dono',
  'ek',
  'wala',
  'wali',
  'vala',
  'doosra',
  'doosri',
  'kuch',
  'koi',
  'sab',
  'lena',
  'leni',
  'lene',
  'dikhao',
  'dikha',
  'suggest',
  'recommend',
  'kharidu',
  'khareed',
  'banao',
  'banau',
  'mangwau',
  'karna',
  'karu',
  'shopping',
  'kare',
  'milegi',
  'the',
  'a',
  'an',
  'of',
  'is',
  'are',
  'do',
  'you',
  'have',
  'has',
  'any',
  'there',
  'what',
  'how',
  'much',
  'many',
  'in',
  'me',
  'my',
  'for',
  'and',
  'to',
  'it',
  'this',
  'that',
  'price',
  'sell',
  'selling',
  'buy',
  'can',
  'i',
  'we',
  'your',
  'sakte',
  'sakta',
  'sakti',
  'sakta',
  'hoga',
  'hogi',
  'karte',
  'karta',
  'karti',
  'raha',
  'rahi',
  'की',
  'का',
  'के',
  'को',
  'में',
  'से',
  'है',
  'हैं',
  'क्या',
  'बताओ',
  'कितना',
  'कितने',
  'कीमत',
  'दाम',
  'स्टॉक',
  'मिलेगा',
  'मिलेगी',
]);

/** A term longer than this is a sentence, not a product. */
const MAX_TERM_CHARS = 40;

/**
 * The search term, when the message is a price/stock question. Otherwise null.
 *
 * Returns the term rather than a boolean so the caller passes exactly what was
 * matched to `search_products` — no second guess about what the customer meant.
 */
export function productQuery(question: string): string | null {
  const q = question.trim();
  if (q.length === 0 || q.length > 160) return null;
  /* A task ("cart me daalo", "order karo") is not a lookup, even with a price
     word in it. */
  if (/\b(cart|daal|dal|daalo|add|book|karo|kar\s*do|place)\b/i.test(q)) return null;
  if (NOT_A_PRODUCT.test(q) || VERB_PHRASE.test(q)) return null;
  const strongMarker = ASK_MARKERS.test(q);
  if (!strongMarker && !TRAILING_HAI.test(q)) return null;

  const term = q
    .toLowerCase()
    .replace(/[?!.,;:"'`()]/g, ' ')
    .split(/\s+/)
    /* Two-letter words are postpositions in every language we ship ("ne", "ko",
       "se", "of") and never a product; "kg" and "g" are quantities the RPC does
       not need in the term. */
    .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !CONCEPT_WORDS.has(w))
    .join(' ')
    .trim();

  if (term.length === 0 || term.length > MAX_TERM_CHARS) return null;
  /* Nothing left but grammar and concepts: a question *about* a product, not a
     search for one ("zaff coin", "missing", "ye product", "gift lena"). */
  if (term.length === 0) return null;
  /* The weak marker only carries a short, product-shaped term. */
  if (!strongMarker && term.split(' ').length > 3) return null;
  /* Digits alone ("1 kg") are a quantity, not a product. */
  if (/^[\d\s./]+$/.test(term)) return null;
  return term;
}

/** The sentence fragments, in the four shipped languages. */
const COPY: Record<
  FaqLanguage,
  {
    out: string;
    inStock: string;
    notFoundStore: string;
    more: (n: number) => string;
    noneInBudget: (label: string, price: string, budget: string) => string;
  }
> = {
  en: {
    out: 'out of stock right now',
    inStock: 'in stock',
    notFoundStore: 'at',
    more: (n) => `and ${n} more`,
    noneInBudget: (label, price, budget) =>
      `Nothing under ${budget} right now. The cheapest option is ${label} at ${price}.`,
  },
  hi: {
    out: 'अभी स्टॉक में नहीं है',
    inStock: 'स्टॉक में है',
    notFoundStore: 'पर',
    more: (n) => `और ${n} और`,
    noneInBudget: (label, price, budget) =>
      `${budget} में अभी कुछ नहीं है। सबसे सस्ता ${label} — ${price}।`,
  },
  'hi-Latn': {
    out: 'abhi stock me nahi hai',
    inStock: 'stock me hai',
    notFoundStore: 'par',
    more: (n) => `aur ${n} aur`,
    noneInBudget: (label, price, budget) =>
      `${budget} me abhi kuch nahi hai. Sabse sasta ${label} — ${price}.`,
  },
  mwr: {
    out: 'अजे स्टॉक में कोनी',
    inStock: 'स्टॉक में है',
    notFoundStore: 'पर',
    more: (n) => `अर ${n} अजो`,
    noneInBudget: (label, price, budget) =>
      `${budget} में अजे कुछ कोनी है। सबसूं सस्तो ${label} — ${price}।`,
  },
};

/** Distinct products, cheapest in-stock offer first. */
function pickRows(rows: CatalogueRow[], limit: number): CatalogueRow[] {
  const seen = new Set<string>();
  const out: CatalogueRow[] = [];
  const sorted = [...rows].sort((a, b) => {
    const stockA = Number(a.available_to_sell ?? 0) > 0 ? 0 : 1;
    const stockB = Number(b.available_to_sell ?? 0) > 0 ? 0 : 1;
    if (stockA !== stockB) return stockA - stockB;
    return Number(a.selling_price_paise ?? Infinity) - Number(b.selling_price_paise ?? Infinity);
  });
  for (const row of sorted) {
    const key = `${(row.name ?? '').toLowerCase()}|${row.unit_label ?? ''}`;
    if (!row.name || seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length === limit) break;
  }
  return out;
}

/**
 * A deterministic answer from catalogue rows, or null when there is nothing
 * honest to say (no rows) — in which case the caller lets the model explain.
 *
 * Shape, one line per product:
 *   Tata Salt · 1 kg — ₹28 (stock me hai, Anand Kirana)
 */
export function formatCatalogueAnswer(
  rows: readonly CatalogueRow[],
  language: FaqLanguage,
  limit = 3,
  budgetPaise: number | null = null,
): string | null {
  const affordable =
    budgetPaise === null ? (rows as CatalogueRow[]) : withinBudget(rows, budgetPaise);
  const picked = pickRows(affordable, limit);
  if (picked.length === 0) {
    /* Nothing fits the budget: name the cheapest real option instead of
       pretending the shop is empty, and never stretch the budget silently. */
    if (budgetPaise === null) return null;
    const cheapest = withinBudget(rows, null)[0];
    if (!cheapest) return null;
    const copy = COPY[language] ?? COPY.en;
    const label = [cheapest.name, cheapest.unit_label].filter(Boolean).join(' · ');
    return copy.noneInBudget(
      label,
      inr(cheapest.selling_price_paise, { trimZeros: true }),
      inr(budgetPaise, { trimZeros: true }),
    );
  }
  const copy = COPY[language] ?? COPY.en;

  const lines = picked.map((row) => {
    const label = [row.name, row.unit_label].filter(Boolean).join(' · ');
    const stock = Number(row.available_to_sell ?? 0) > 0;
    const status = stock ? copy.inStock : copy.out;
    const store = row.store_name ? `, ${row.store_name}` : '';
    /* An out-of-stock row still shows its last price — a customer asking about
       it wants to know both facts, and hiding the number reads as "unknown". */
    return `${label} — ${inr(row.selling_price_paise, { trimZeros: true })} (${status}${store})`;
  });

  const hidden =
    new Set(rows.map((r) => `${(r.name ?? '').toLowerCase()}|${r.unit_label ?? ''}`)).size -
    picked.length;
  if (hidden > 0) lines.push(copy.more(hidden));
  return lines.join('\n');
}
