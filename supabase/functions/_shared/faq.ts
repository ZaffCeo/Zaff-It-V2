/**
 * Frequently-asked-question answers, pre-seeded so they cost zero tokens.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * Opening a shop, a customer asks the same six things: delivery charge, free
 * delivery threshold, COD, timings, return policy, "where is my order". Those
 * answers are *the same for everyone* and change on the hour, not the minute.
 * Sending them to a model every time is the single easiest waste to remove.
 *
 * A pre-seed is better than the runtime cache (`070_zaffy_answer_cache.sql`) for
 * two reasons:
 *
 *   1. **The runtime cache starts empty.** Day one of the pilot, the first
 *      customer asking "delivery charge kitna hai" still pays a model call, and
 *      so do the first N customers, one per phrasing.
 *   2. **The runtime cache keys on exact-ish text.** "delivery charge kitna hai",
 *      "delivery kitne ki hai", "delivery ka charge?" are three keys. The
 *      matcher below runs on *normalised tokens*, so all three hit one answer.
 *
 * ── WHY THE ANSWERS ARE WRITTEN, NOT GENERATED ──────────────────────────────
 * A model can hallucinate ₹199 as ₹1999. These are prices and policies; they are
 * copied from the schema that charges them (`004_seed_makrana.sql` zone fees,
 * `069_medicine_delivery.sql` DIN/RAAT, `003_atomic_rpcs.sql` cancel rules) and
 * `zaffy-faq.test.ts` re-reads that SQL and fails if a number here drifts from
 * the number the database actually uses. That is the whole point: the answer
 * cannot silently become wrong.
 *
 * ── WHAT MUST NEVER GO HERE ─────────────────────────────────────────────────
 * Anything personalised — order status, wallet balance, saved addresses, cart.
 * Those need a `tool_result`, and a canned answer would be someone else's data.
 * The matcher is deliberately limited to `static` intent classes.
 */

/**
 * `mwr` is Marwari (ISO 639-3). It was `mr` until Pass 11, which in BCP-47 means
 * Marathi — see `apps/mobile/src/i18n/types.ts` for the full note. The DB check
 * constraint in `070_zaffy_answer_cache.sql` uses the same four codes.
 */
export type FaqLanguage = 'en' | 'hi' | 'mwr' | 'hi-Latn';

/**
 * One question, in every shipped language.
 *
 * `patterns` are matched against the **normalised** question (lowercase, single
 * spaces, no punctuation) — see `normaliseForFaq`. They are token sequences, not
 * regexes, so a translator can add a phrasing without touching code.
 */
export interface FaqEntry {
  /** Stable id — used by the seed migration and by tests. Never renumber. */
  id: string;
  /** Which kinds of question this answers. */
  topic: 'delivery_fee' | 'free_delivery' | 'cod' | 'timings' | 'returns' | 'cancel' | 'medicine' | 'order_tracking';
  /**
   * Ordered by specificity: the first entry whose patterns match wins, so
   * "free delivery" must be checked before "delivery".
   */
  patterns: string[];
  /**
   * `static` entries can be served without the database, and are safe to cache.
   * `needs_data` entries (e.g. order tracking) only ever produce a *hint*; the
   * assistant still has to call a tool, so they are not answerable from here.
   */
  answerable: 'static' | 'needs_data';
  /**
   * Higher wins when two entries match. Default 0.
   *
   * Needed because a real question can name two topics at once: "दवाई डिलीवरी
   * चार्ज" is about medicine, but it contains the words "डिलीवरी चार्ज" too, and
   * length-based scoring picked the generic ₹20 delivery line over the special
   * ₹69/₹99 medicine price. A *narrower* category must beat a broader one when
   * both are mentioned — that is a precedence rule, not a similarity score, so
   * it is declared rather than inferred.
   */
  priority?: number;
  answers: Record<FaqLanguage, string>;
}

/**
 * The answers below are the shop's published facts, not a paraphrase of them.
 * Where a number appears, the source column/file is named inline so the next
 * person can re-check it in one place.
 */
export const FAQ_ENTRIES: FaqEntry[] = [
  {
    id: 'delivery_fee',
    /*
     * Checked before `free_delivery` is not right — the other way round. See
     * `matchFaq()`: entries are scanned in this array's order, and "free
     * delivery" must beat "delivery charge" for "delivery free kab hoti hai".
     * So free_delivery comes first in the array (below).
     */
    topic: 'delivery_fee',
    patterns: [
      'delivery charge',
      'delivery charges',
      'delivery ka charge',
      'delivery kitne',
      'delivery kitni',
      'delivery fee',
      'delivery charge kitna',
      'kitna delivery charge',
      'डिलीवरी चार्ज',
      'डिलीवरी का चार्ज',
      'डिलीवरी कितने',
      'डिलीवरी कितनी',
      'delivery mharo',
    ],
    answerable: 'static',
    answers: {
      // ₹20 court: service_zones.base_delivery_fee_paise = 2000 in 004_seed_makrana.sql
      en: 'Delivery is ₹20 on orders below ₹199. Above ₹199 it is free.',
      hi: '₹199 से कम के ऑर्डर पर डिलीवरी ₹20 है। ₹199 से ज़्यादा पर फ्री है।',
      mwr: '₹199 सूं कम रो ऑर्डर पर डिलीवरी ₹20 है। ₹199 सूं ज्यादा पर मुफत है।',
      'hi-Latn': '₹199 se kam order par delivery ₹20 hai. ₹199 se zyada par free hai.',
    },
  },
  {
    id: 'free_delivery',
    topic: 'free_delivery',
    /* Beats the generic delivery answer for "delivery free hai ya charge?". */
    priority: 5,
    /* Must be scanned before `delivery_fee` — see the note above. */
    patterns: [
      'free delivery',
      'delivery free',
      'delivery muft',
      'muft delivery',
      'kab free',
      'free kab',
      'मुफत डिलीवरी',
      'फ्री डिलीवरी',
      'डिलीवरी मुफत',
      'डिलीवरी फ्री',
    ],
    answerable: 'static',
    answers: {
      // service_zones.free_delivery_threshold_paise = 19900
      en: 'Delivery is free when your cart is ₹199 or more.',
      hi: 'जब आपका कार्ट ₹199 या उससे ज़्यादा हो, डिलीवरी फ्री है।',
      mwr: 'जिब थारो कार्ट ₹199 या उससूं ज्यादा होवै, डिलीवरी मुफत है।',
      'hi-Latn': 'Jab aapka cart ₹199 ya usse zyada ho, delivery free hai.',
    },
  },
  {
    id: 'cod',
    topic: 'cod',
    patterns: ['cod', 'cash on delivery', 'cash on dlvry', 'paise kab', 'cash se', 'कैश ऑन डिलीवरी', 'कैश', 'नगद', 'नकद'],
    answerable: 'static',
    answers: {
      // orders.payment_method check constraint: ('razorpay','cod')
      en: 'Yes — cash on delivery is available. You can also pay online by UPI or card.',
      hi: 'हाँ, कैश ऑन डिलीवरी उपलब्ध है। UPI या कार्ड से ऑनलाइन भी पे कर सकते हैं।',
      mwr: 'हाँ, कैश ऑन डिलीवरी उपलब्ध है। UPI या कार्ड सूं ऑनलाइन भी पे कर सको हो।',
      'hi-Latn': 'Haan, cash on delivery available hai. UPI ya card se online bhi pay kar sakte ho.',
    },
  },
  {
    id: 'timings',
    topic: 'timings',
    patterns: ['timing', 'timings', 'kitne baje', 'kab tak khula', 'shop kab', 'open kab', 'band kab', 'समय', 'कितने बजे', 'दुकान कब'],
    answerable: 'needs_data',
    answers: {
      /*
       * Timings differ per shop, so this one is a *hint*: the assistant still
       * reads the store row. It exists so the model knows which tool to reach
       * for instead of guessing "9 to 9".
       */
      en: 'Each shop sets its own hours — I can check the shop you mean.',
      hi: 'हर दुकान के समय अलग होते हैं — बताइए कौन सी दुकान, मैं देख लेता हूँ।',
      mwr: 'हर दुकान रो समय अलग होवै — बताओ कुणसी दुकान, मैं देख लेसूं।',
      'hi-Latn': 'Har dukaan ke time alag hote hain — batao kaunsi dukaan, main dekh leta hoon.',
    },
  },
  {
    id: 'returns',
    topic: 'returns',
    patterns: ['return', 'returns', 'wapas', 'vapas', 'refund', 'paise wapas', 'वापस', 'रिफंड', 'पैसे वापस'],
    answerable: 'needs_data',
    answers: {
      /*
       * There is no blanket return window in the schema — refunds are handled
       * per order by support. Saying "7 days" here would be an invented policy,
       * so the answer routes to a real person.
       */
      en: 'For a return or refund, tell me the order and I will raise it with support.',
      hi: 'रिटर्न या रिफंड के लिए ऑर्डर बताइए — मैं सपोर्ट तक पहुँचा देता हूँ।',
      mwr: 'रिटर्न या रिफंड खातिर ऑर्डर बताओ — मैं सपोर्ट तक पूंचा देसूं।',
      'hi-Latn': 'Return ya refund ke liye order batao — main support tak pahuncha deta hoon.',
    },
  },
  {
    id: 'cancel',
    topic: 'cancel',
    patterns: ['cancel', 'cancellation', 'radd', 'rad', 'रद्द', 'कैंसिल'],
    answerable: 'needs_data',
    answers: {
      // 003_atomic_rpcs.sql: customer may cancel until 'accepted'; after
      // 'preparing'/'ready_for_pickup' it needs support.
      en: 'You can cancel until the shop accepts your order. After that, tell me and I will ask support to cancel it.',
      hi: 'दुकान के ऑर्डर स्वीकार करने तक आप रद्द कर सकते हैं। उसके बाद बताइए, मैं सपोर्ट से रद्द करवा दूँगा।',
      mwr: 'दुकान रो ऑर्डर कबूल करण तांई थां रद्द कर सको हो। उससूं पछै बताओ, मैं सपोर्ट सूं रद्द करवा देसूं।',
      'hi-Latn': 'Dukaan ke order accept karne tak aap cancel kar sakte ho. Uske baad batao, main support se cancel karwa doonga.',
    },
  },
  {
    id: 'medicine',
    topic: 'medicine',
    /* Medicine has its own published fee (₹69/₹99), so it must beat the
     * generic delivery fee even when the question says "delivery charge". */
    priority: 10,
    /*
     * Kept short and *containing* the topic word: scoring counts matched words,
     * so "दवाई डिलीवरी चार्ज" scores medicine=1 + delivery=2 and would lose to
     * delivery_fee without an explicit multi-word pattern here.
     */
    patterns: [
      'medicine delivery',
      'dawai delivery',
      'dawa delivery',
      'medicine',
      'dawai',
      'dawa',
      'pharmacy',
      'दवाई डिलीवरी',
      'दवा डिलीवरी',
      'दवाई',
      'दवा',
      'मेडिसिन',
    ],
    answerable: 'static',
    answers: {
      // 069_medicine_delivery.sql: day_delivery_paise 6900, night 9900 after 22:00
      en: 'Medicine delivery is ₹69 by day and ₹99 between 10 PM and 6 AM. A prescription is needed for Schedule H medicines.',
      hi: 'दवाई डिलीवरी दिन में ₹69 और रात 10 से सुबह 6 बजे तक ₹99 है। Schedule H दवाइयों के लिए पर्चा ज़रूरी है।',
      mwr: 'दवाई डिलीवरी दिन में ₹69 अर रात 10 सूं सुबह 6 बजे तांई ₹99 है। Schedule H दवाई खातिर पर्चो जरूरी है।',
      'hi-Latn': 'Medicine delivery din me ₹69 aur raat 10 se subah 6 tak ₹99 hai. Schedule H dawai ke liye parcha zaroori hai.',
    },
  },
  {
    id: 'order_tracking',
    topic: 'order_tracking',
    patterns: ['order kahan', 'mera order', 'order status', 'order kab', 'track', 'tracking', 'ऑर्डर कहाँ', 'ऑर्डर कब', 'मेरा ऑर्डर'],
    answerable: 'needs_data',
    answers: {
      /* Never answered from here — always a tool call. Kept so the matcher can
       * *recognise* it and skip the cache rather than waste a lookup. */
      en: 'Let me check your latest order.',
      hi: 'आपका आख़िरी ऑर्डर देख लेता हूँ।',
      mwr: 'थारो छेल्लो ऑर्डर देख लेसूं।',
      'hi-Latn': 'Aapka last order dekh leta hoon.',
    },
  },
];

/** Lowercase, collapse spaces, strip punctuation. Mirrors `normaliseQuestion`. */
export function normaliseForFaq(text: string): string {
  return text
    .toLowerCase()
    .replace(/[?!.,;:"'`()[\]{}\-–—/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find the best canned answer for a question, or null.
 *
 * Candidates are scored by how many of the entry's patterns match, so a more
 * specific question beats a generic one. Ties are broken by array order, which
 * is why `free_delivery` is declared before `delivery_fee`.
 *
 * Returns null for `needs_data` entries: those need a tool call, and handing
 * back "let me check your latest order" without checking anything would be a
 * lie (the assistant would claim to be looking when it is not).
 */
export function matchFaq(
  question: string,
  language: FaqLanguage,
): { entry: FaqEntry; answer: string } | null {
  const q = normaliseForFaq(question);
  if (q.length === 0) return null;

  /*
   * Two dimensions, in this order:
   *
   *   1. `priority` — declared precedence between topics. A narrower category
   *      (medicine's own ₹69/₹99 fee) beats a broader one (the generic ₹20
   *      delivery fee) even when the question contains both sets of words.
   *   2. longest matched pattern — within the same priority, the more specific
   *      phrasing wins.
   *
   * Ties break on `FAQ_ENTRIES` order. Word-count scoring was tried and was
   * wrong: it gave the ₹20 line to a customer asking what medicine delivery
   * costs.
   */
  let best: { entry: FaqEntry; score: number; priority: number } | null = null;
  for (const entry of FAQ_ENTRIES) {
    if (entry.answerable !== 'static') continue;
    let score = 0;
    for (const pattern of entry.patterns) {
      if (q.includes(pattern)) score = Math.max(score, pattern.length);
    }
    if (score === 0) continue;
    const priority = entry.priority ?? 0;
    if (
      !best ||
      priority > best.priority ||
      (priority === best.priority && score > best.score)
    ) {
      best = { entry, score, priority };
    }
  }
  if (!best) return null;
  /*
   * Fall back to English, not Hindi, for an unknown tag: Hinglish customers read
   * Latin script, and handing them Devanagari (which `answers.hi` is) looks like
   * a bug even though the content is right. `language` is typed, but it arrives
   * from a client payload.
   */
  return { entry: best.entry, answer: best.entry.answers[language] ?? best.entry.answers.en };
}

/**
 * Is this question *about* something that needs real data?
 *
 * Used to skip the cache lookup entirely for "mera order kahan hai" — a cache
 * lookup costs a round-trip, and a personalised question can never hit.
 */
export function needsLiveData(question: string): boolean {
  const q = normaliseForFaq(question);
  return FAQ_ENTRIES.some((e) => e.answerable === 'needs_data' && e.patterns.some((p) => q.includes(p)));
}
