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
  topic:
    | 'delivery_fee'
    | 'free_delivery'
    | 'cod'
    | 'payment_methods'
    | 'service_area'
    | 'timings'
    | 'returns'
    | 'cancel'
    | 'medicine'
    | 'order_tracking'
    | 'delivery_time'
    | 'minimum_order'
    | 'wallet_zcoin'
    | 'coupon'
    | 'payment_failure'
    | 'how_to_order'
    | 'guest_mode'
    | 'contact_support'
    /* The verticals' own routine questions. A customer asking "saman bechna
     * hai" or "khana order kaise" should never cost a model round, for the same
     * reason "delivery charge" does not. */
    | 'reuse_sell'
    | 'reuse_rent'
    | 'reuse_payment'
    | 'reuse_safety'
    | 'food_menu'
    | 'list_cart'
    | 'property_rent'
    | 'property_services'
    | 'property_money'
    /* Token-saving static answers for Makrana errands, membership, referrals & onboarding. */
    | 'parchi_order'
    | 'zaff_move'
    | 'zaff_pros_laundry'
    | 'zaff_pro'
    | 'referral_invite'
    | 'request_it'
    | 'partner_onboarding'
    | 'account_privacy'
    /* Phase 1 master FAQ additions — only verified app facts. */
    | 'about_zaffit'
    | 'local_shops'
    | 'zaff_fresh'
    | 'local_services'
    | 'price_fixed'
    | 'competitor_compare'
    | 'memory';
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

/** The topic union, named so callers can say "one of these" without restating it. */
export type FaqTopic = FaqEntry['topic'];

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
      /* Measured missing on real Hinglish phrasings: "delivery ka kya charge
       * hai", "delivery kitna lagega", "delivery pe kitna paisa lagega". Each
       * miss cost a model round for a number that never changes. */
      'delivery ka charge',
      'delivery ka kya charge',
      'delivery kya charge',
      'delivery kitna lagega',
      'delivery lagega',
      'delivery pe kitna',
      'delivery par kitna',
      'delivery ka kharcha',
      'delivery kharcha',
      'delivery me kitna',
      'delivery kitne ka',
      'kitna lagega delivery',
      'डिलीवरी का खर्चा',
      'डिलीवरी कितने का',
      'डिलीवरी में कितना',
      'delivery cost',
      'shipping charge',
      'delivery charge kya hai',
      'delivery fee kitna',
      'delivery charges kya',
      /* English customers type "how much is delivery", not "delivery charge". */
      'how much is delivery',
      'how much for delivery',
      'how much delivery',
      'what is the delivery charge',
      'delivery ka kitna charge',
      'kitna dena padega delivery',
      'delivery ke liye kitna dena',
      'डिलीवरी का कितना देना',
      'delivery kitna paisa',
      'kitna paisa lagega',
      'delivery ke kitne paise',
      'डिलीवरी के कितने पैसे',
      'कितने पैसे लगते',
    ],
    answerable: 'static',
    answers: {
      // 209 court: base 3000 / mid 1500 / free at 29900 — 209_delivery_tiers_launch15.sql
      en: 'Delivery is ₹30 on orders below ₹199, ₹15 from ₹199, and free from ₹299.',
      hi: '₹199 से कम के ऑर्डर पर डिलीवरी ₹30 है, ₹199 से ₹15, और ₹299 से फ्री है।',
      mwr: '₹199 सूं कम रो ऑर्डर पर डिलीवरी ₹30 है, ₹199 सूं ₹15, र ₹299 सूं मुफत है।',
      'hi-Latn': '₹199 se kam order par delivery ₹30 hai, ₹199 se ₹15, aur ₹299 se free hai.',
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
      'free me delivery',
      'se upar free',
      'upar free hai',
      'uske upar free',
      /* No bare "299" pattern: measured, it matched "299 wali cream chahiye" and
       * answered a product search with the shipping threshold. A number is only
       * a delivery question with a word attached. */
      'delivery free hai',
      'free delivery hai',
      'free delivery kab',
      'कब मुफत',
      'फ्री डिलीवरी कब',
      'free delivery kab milegi',
      'delivery kab free hogi',
      'free delivery kab hoti',
    ],
    answerable: 'static',
    answers: {
      // 209: service_zones.free_delivery_threshold2_paise = 29900
      en: 'Delivery is free when your cart is ₹299 or more.',
      hi: 'जब आपका कार्ट ₹299 या उससे ज़्यादा हो, डिलीवरी फ्री है।',
      mwr: 'जिब थारो कार्ट ₹299 या उससूं ज्यादा होवै, डिलीवरी मुफत है।',
      'hi-Latn': 'Jab aapka cart ₹299 ya usse zyada ho, delivery free hai.',
    },
  },
  {
    id: 'cod',
    topic: 'cod',
    patterns: [
      /* "cash payment kar sakta hu" is COD; without these it fell through to
       * `payment_methods` and told a customer who wanted to pay cash about UPI. */
      'cash payment',
      'cash se payment',
      'cash de sakta',
      'cash de dunga',
      'cash de sakte',
      'cod',
      'cash on delivery',
      'cash on dlvry',
      'cash',
      /* `paise kab` used to live here, and it answered "paise kab tak wapas
       * milenge" (a refund question) with the COD line. A phrase that only says
       * "money when" names no payment method; `needs_data` refund/tracking
       * entries own it. */
      'cash se',
      'pay on delivery',
      'delivery par cash',
      'delivery pe cash',
      'कैश ऑन डिलीवरी',
      'कैश',
      'नगद',
      'नकद',
      'डिलीवरी पर कैश',
      'cod available hai',
      'cash on delivery hai kya',
      'cod milega kya',
    ],
    answerable: 'static',
    answers: {
      // orders.payment_method check constraint: ('razorpay','cod')
      en: 'Yes — cash on delivery is generally available. COD can be refused for some high-value orders or accounts. You can also pay online by UPI or card.',
      hi: 'हाँ, कैश ऑन डिलीवरी आम तौर पर उपलब्ध है। कुछ बड़े ऑर्डर या खातों पर COD मना हो सकता है। UPI या कार्ड से ऑनलाइन भी पे कर सकते हैं।',
      mwr: 'हाँ, कैश ऑन डिलीवरी आम तौर पर उपलब्ध है। किणी बडे ऑर्डर या खातां पर COD मना हो सकै है। UPI या कार्ड सूं ऑनलाइन भी पे कर सको हो।',
      'hi-Latn':
        'Haan, cash on delivery aam taur par available hai. Kuch bade order ya accounts par COD mana ho sakta hai. UPI ya card se online bhi pay kar sakte ho.',
    },
  },
  {
    id: 'timings',
    topic: 'timings',
    patterns: [
      'timing',
      'timings',
      'kitne baje',
      'kab tak khula',
      'shop kab',
      'shop open',
      'open kab',
      'band kab',
      'khula hai',
      'dukaan kab',
      'dukan kab',
      'dukan khulti',
      'dukan ka time',
      'dukaan ka time',
      'दुकान कब',
      'दुकान खुली',
      'दुकान बंद',
      'समय',
      'कितने बजे',
      'shop timing kya hai',
      'dukaan kitne baje khulti hai',
      'timing kya hai',
    ],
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
    patterns: [
      'return',
      'returns',
      'wapas',
      'vapas',
      'refund',
      'paise wapas',
      'return karna',
      'return kaise',
      'refund kab',
      'refund kaise',
      'वापस',
      'रिफंड',
      'पैसे वापस',
      'रिटर्न कैसे',
      'रिफंड कब',
      'return policy kya hai',
      'refund policy kya hai',
      'galat saman',
      'galat product',
      'galat item',
      'wrong product',
      'wrong item',
      'galat saman aaya',
      'गलत सामान',
      'गलत प्रोडक्ट',
      'गलत आइटम',
    ],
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
    patterns: [
      'cancel',
      'cancellation',
      'cancel kaise',
      'cancel kar',
      'order cancel',
      'radd',
      'rad',
      'रद्द',
      'कैंसिल',
      'कैंसिल कैसे',
      'ऑर्डर कैंसिल',
      'order cancel kaise kare',
      'cancel kaise kare',
    ],
    answerable: 'needs_data',
    answers: {
      // 003_atomic_rpcs.sql: customer may cancel through 'accepted'; from
      // 'preparing'/'ready_for_pickup' it needs support.
      en: 'You can cancel until the shop starts preparing your order. After that, tell me and I will ask support to cancel it.',
      hi: 'दुकान के ऑर्डर पैक करना शुरू करने तक आप रद्द कर सकते हैं। उसके बाद बताइए, मैं सपोर्ट से रद्द करवा दूँगा।',
      mwr: 'दुकान ऑर्डर पैक करण शुरू करण तांई थां रद्द कर सको हो। उससूं पछै बताओ, मैं सपोर्ट सूं रद्द करवा देसूं।',
      'hi-Latn':
        'Dukaan order pack karna shuru karne tak aap cancel kar sakte ho. Uske baad batao, main support se cancel karwa doonga.',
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
      'medicine charge',
      'medicine ka charge',
      'dawai ka charge',
      'dawai kitne',
      'दवाई डिलीवरी',
      'दवा डिलीवरी',
      'दवाई का चार्ज',
      'दवाई कितने',
      'दवाई',
      'दवा',
      'मेडिसिन',
      'dawai delivery charge kitna hai',
      'prescription',
      'parcha',
      'medical store',
      'medicine chahiye',
      'dawai chahiye',
      'dawai milegi',
      'medicine milegi',
      'dawai order',
      'दवाई चाहिए',
      'दवाई मिलेगी',
      'पर्चा',
    ],
    answerable: 'static',
    answers: {
      // 069_medicine_delivery.sql: day_delivery_paise 6900, night 9900 after 22:00
      en: 'Medicine delivery is ₹69 by day and ₹99 between 10 PM and 6 AM. A prescription is needed for Schedule H medicines.',
      hi: 'दवाई डिलीवरी दिन में ₹69 और रात 10 से सुबह 6 बजे तक ₹99 है। Schedule H दवाइयों के लिए पर्चा ज़रूरी है।',
      mwr: 'दवाई डिलीवरी दिन में ₹69 अर रात 10 सूं सुबह 6 बजे तांई ₹99 है। Schedule H दवाई खातिर पर्चो जरूरी है।',
      'hi-Latn':
        'Medicine delivery din me ₹69 aur raat 10 se subah 6 tak ₹99 hai. Schedule H dawai ke liye parcha zaroori hai.',
    },
  },
  {
    id: 'order_tracking',
    topic: 'order_tracking',
    patterns: [
      /* "order kab aayega" is a tracking question, not a delivery-time one: the
       * answer depends on which order. Measured: the longer "kab aayega"
       * pattern in `delivery_time` won, and the customer got a generic promise
       * instead of their order's status. Longest-pattern scoring means the
       * longer phrase here is what makes tracking win. */
      'order kab aayega',
      'parcel',
      'pahuncha',
      'सामान कहां',
      'कहां पहुंचा',
      'order kab aayegi',
      'order kahan',
      'order kaha',
      'mera order',
      'mere order',
      'my order',
      'order status',
      'order kab',
      'order track',
      'track',
      'tracking',
      'ऑर्डर कहाँ',
      'ऑर्डर कब',
      'ऑर्डर स्टेटस',
      'ऑर्डर ट्रैक',
      'मेरा ऑर्डर',
      'order status kya hai',
      'order late',
      'order delay',
      'order delayed',
      'late ho gaya',
      'delay ho gaya',
      'order nahi aaya',
      'order nahi mila',
      'ऑर्डर लेट',
      'ऑर्डर देर',
      'देर हो गई',
    ],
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
  {
    id: 'payment_methods',
    topic: 'payment_methods',
    /* orders.payment_method check constraint: ('razorpay','cod'). */
    patterns: [
      'upi',
      'online payment',
      'online pay',
      'online payment hai',
      'card se',
      'card chalta',
      'card chalega',
      'card se pay',
      'card payment',
      /* A customer says the wallet's name, not "UPI": the gateways behind
       * Razorpay are the same, so the answer is the same. */
      'gpay',
      'google pay',
      'phonepe',
      'phone pe',
      'paytm',
      'upi se',
      'upi chalega',
      'upi se pay',
      'debit card',
      'credit card',
      'payment',
      'payment kaise',
      'payment method',
      'net banking',
      'यूपीआई',
      'ऑनलाइन पेमेंट',
      'ऑनलाइन पे',
      'कार्ड से',
      'पेमेंट',
      'पेमेंट कैसे',
      'भुगतान',
      'भुगतान कैसे',
      'payment options kya hai',
      'kaise pay kare',
      'payment methods kya hai',
    ],
    answerable: 'static',
    answers: {
      en: 'You can pay online by UPI or card, or choose cash on delivery. COD can be refused for some high-value orders or accounts.',
      hi: 'आप UPI या कार्ड से ऑनलाइन पे कर सकते हैं, या कैश ऑन डिलीवरी चुन सकते हैं। कुछ बड़े ऑर्डर या खातों पर COD मना हो सकता है।',
      mwr: 'थे UPI या कार्ड सूं ऑनलाइन पे कर सको हो, या कैश ऑन डिलीवरी चुण सको हो। किणी बडे ऑर्डर या खातां पर COD मना हो सकै है।',
      'hi-Latn':
        'Aap UPI ya card se online pay kar sakte ho, ya cash on delivery chun sakte ho. Kuch bade order ya accounts par COD mana ho sakta hai.',
    },
  },
  {
    id: 'service_area',
    topic: 'service_area',
    /* Pilot region: Makrana, PIN 341505 — see README. No radius number here:
     * serviceability is checked by the app against the customer's address. */
    patterns: [
      /* "mera area me delivery hai kya" and "do you deliver to my locality" were
       * the two most common service-area phrasings the corpus missed: both name
       * the customer's own area instead of the town. */
      'service area',
      'delivery area',
      'kahan delivery',
      'kaha delivery',
      'kahan tak delivery',
      'kaha tak delivery',
      'kitne km delivery',
      'kitne km tak',
      'kitna door delivery',
      'delivery kaha tak',
      'delivery kahan tak',
      'makrana',
      'मकराना',
      'कहाँ डिलीवरी',
      'कहां डिलीवरी',
      'कहाँ तक डिलीवरी',
      'कहां तक डिलीवरी',
      'डिलीवरी एरिया',
      'delivery area kya hai',
      'kahan delivery hoti hai',
      'delivery kahan hoti hai',
      'mera area me delivery',
      'mere area me delivery',
      'mera area',
      'mere area',
      'my area',
      'mera ilaka',
      'mere ilake',
      'इलाके में डिलीवरी',
      'मेरे इलाके',
      'my locality',
      'meri locality',
      'do you deliver to',
      'ghar tak deliver',
      'ghar tak delivery',
      'mere ghar tak',
      'deliver to my',
    ],
    answerable: 'static',
    answers: {
      en: 'We currently deliver in Makrana (PIN 341505). Enter your address in the app and it will tell you if your area is covered.',
      hi: 'हम अभी मकराना (PIN 341505) में डिलीवरी करते हैं। ऐप में अपना पता डालिए, वह बता देगा कि आपका एरिया कवर है या नहीं।',
      mwr: 'अमे अजे मकराना (PIN 341505) में डिलीवरी करां। ऐप में थारो पतो घालो, वो बताएलो कि थारो एरिया कवर है कि कोनी।',
      'hi-Latn':
        'Hum abhi Makrana (PIN 341505) me delivery karte hain. App me apna address daaliye, wo bata dega ki aapka area cover hai ya nahi.',
    },
  },
  {
    id: 'delivery_time',
    topic: 'delivery_time',
    /* Varies per shop (prep_time_minutes) and per order — never canned. */
    patterns: [
      /* "delivery kitne time me hogi" contains `delivery kitne`, which the fee
       * entry answers. These longer phrases beat it on length, which is the
       * only tie-break available at equal priority. */
      'delivery time',
      'delivery kitne time',
      'kitni jaldi',
      'delivery kitni jaldi',
      'delivery kitna time',
      'kitne time me delivery',
      'kitne der',
      'kitni der',
      'kitne time me',
      'kab aayega',
      'kab milega',
      'how long',
      'कितनी देर',
      'कितने समय',
      'कब आएगा',
      'कब मिलेगा',
      'delivery kab aayegi',
      'kitne time me delivery milegi',
    ],
    answerable: 'needs_data',
    answers: {
      en: 'Delivery time depends on the shop and your area — let me check the shops for you.',
      hi: 'डिलीवरी का समय दुकान और आपके एरिया पर निर्भर करता है — मैं दुकानें देख लेता हूँ।',
      mwr: 'डिलीवरी को समय दुकान अर थारे एरिया पर आधारित है — मैं दुकानां देख लेसूं।',
      'hi-Latn':
        'Delivery time shop aur aapke area par depend karta hai — main dukaanein dekh leta hoon.',
    },
  },
  {
    id: 'minimum_order',
    topic: 'minimum_order',
    /* Per-shop minimum (stores.min_order_paise) — never a fixed number. */
    patterns: [
      'minimum order',
      'min order',
      'minimum kitna',
      'kitne ka order',
      'kitne ka minimum',
      'मिनिमम ऑर्डर',
      'कितने का ऑर्डर',
      'न्यूनतम ऑर्डर',
      'मिनिमम कितना',
      'minimum kitna order karna padta hai',
    ],
    answerable: 'needs_data',
    answers: {
      en: 'Each shop sets its own minimum order — let me check the shop you mean.',
      hi: 'हर दुकान का न्यूनतम ऑर्डर अलग होता है — बताइए कौन सी दुकान, मैं देख लेता हूँ।',
      mwr: 'हर दुकान रो न्यूनतम ऑर्डर अलग होवै — बताओ कुणसी दुकान, मैं देख लेसूं।',
      'hi-Latn':
        'Har dukaan ka minimum order alag hota hai — batao kaunsi dukaan, main dekh leta hoon.',
    },
  },
  {
    id: 'wallet_zcoin',
    topic: 'wallet_zcoin',
    /* Personal balance — always a tool call (get_my_wallet). */
    patterns: [
      'wallet',
      'zcoin',
      'z coin',
      'zcoins',
      'mera coin',
      'mere coins',
      'my coins',
      'वॉलेट',
      'जेड कॉइन',
      'सिक्के',
      'कॉइन',
      'wallet kaise check kare',
      'zcoin kaise use kare',
      'coins kaise use kare',
    ],
    answerable: 'needs_data',
    answers: {
      en: 'Let me check your wallet and Z-Coins.',
      hi: 'आपका वॉलेट और Z-Coins देख लेता हूँ।',
      mwr: 'थारो वॉलेट अर Z-Coins देख लेसूं।',
      'hi-Latn': 'Aapka wallet aur Z-Coins dekh leta hoon.',
    },
  },
  {
    id: 'coupon',
    topic: 'coupon',
    /* Active offers live in the promotions table — never canned. */
    patterns: [
      'coupon',
      'discount',
      'promo code',
      'promocode',
      'promo',
      'offer',
      'offers',
      'कूपन',
      'छूट',
      'ऑफर',
      'डिस्काउंट',
      'coupon kaise lagaye',
      'discount kaise milega',
      'offer kya hai',
      'aaj kya offer hai',
    ],
    answerable: 'needs_data',
    answers: {
      en: 'Let me check which offers are active right now.',
      hi: 'अभी कौन से ऑफर चालू हैं, देख लेता हूँ।',
      mwr: 'अजे कुणसे ऑफर चालू है, देख लेसूं।',
      'hi-Latn': 'Abhi kaunse offer chalu hain, dekh leta hoon.',
    },
  },
  {
    id: 'payment_failure',
    topic: 'payment_failure',
    /*
     * A failed payment is a NEEDS_DATA question that used to be answered with
     * the payment-methods card.
     *
     * "payment fail ho gaya" contains the word "payment", which matched
     * `payment_methods`, so a customer whose money had just left their account
     * was told "You can pay online by UPI or card, or choose cash on
     * delivery" — a cheerful non-answer to a frightened question. The words are
     * the same; the situation is the opposite.
     *
     * Higher priority than `payment_methods` so `matchFaq` refuses to answer it
     * from copy, and the tool path runs instead (`payment_status` / the order
     * row). Nothing is promised here: we do not know whether the money moved.
     */
    priority: 20,
    patterns: [
      'payment pending',
      'transaction fail',
      'transaction failed',
      'payment fail',
      'payment failed',
      'payment nahi hua',
      'payment nahi hui',
      'payment nhi hua',
      'payment kat',
      'paise kat',
      'paise cut',
      'paisa kat',
      'paise kata',
      'double payment',
      'do baar payment',
      'पेमेंट फेल',
      'भुगतान फेल',
      'पैसे कट',
      'पैसा कट',
      'दो बार पेमेंट',
    ],
    answerable: 'needs_data',
    answers: {
      /* A hint for the model, never served to a customer: the answer must come
       * from the payment/order row. */
      en: 'Let me check that payment against your order before saying anything about the money.',
      hi: 'पैसे के बारे में कुछ कहने से पहले मैं वह पेमेंट आपके ऑर्डर से मिला कर देख लेता हूँ।',
      mwr: 'पैसां बाबत कांई कहण सूं पैली मैं वो पेमेंट थारे ऑर्डर सूं मिला कर देख लेसूं।',
      'hi-Latn':
        'Paise ke baare me kuch kehne se pehle main wo payment aapke order se mila kar dekh leta hoon.',
    },
  },
  {
    id: 'how_to_order',
    topic: 'how_to_order',
    patterns: [
      'order kaise kare',
      'order kaise karna hai',
      'kaise order kare',
      'order kaise place kare',
      'order kaise karu',
      'order kaise dalu',
      'order place kaise kare',
      'kaise mangwau',
      'ऑर्डर कैसे करे',
      'ऑर्डर कैसे करें',
      'ऑर्डर कैसे डाले',
      'order kaise karna',
      'order kaise place karu',
      'order dalna',
      'order kaise lagau',
      'kaise lagau order',
      'dalna hai kaise',
      'order kaise karte',
      'kaise place karu',
      'order karu kaise',
      'how do i order',
      'place an order',
      'how to order',
    ],
    answerable: 'static',
    answers: {
      en: 'Add items to your basket, then go to checkout, pick your address, and pay. You press the final Confirm button — Zaffy never places the order itself.',
      hi: 'पहले बास्केट में आइटम जोड़िए, फिर चेकआउट पर जाइए, पता चुनिए और पे कीजिए। आख़िरी Confirm बटन आप दबाते हैं — ज़ैफ़ी खुद ऑर्डर नहीं लगाता।',
      mwr: 'पहली बास्केट में आइटम घालो, फेर चेकआउट पर जाओ, पतो चुणो अर पे करो। छेल्लो Confirm बटन थे दबाओ — ज़ैफ़ी खुद ऑर्डर कोनी लगावै।',
      'hi-Latn':
        'Pehle basket me items add karo, phir checkout par jao, address chuno, aur pay karo. Final Confirm button aap dabate ho — Zaffy khud order nahi lagata.',
    },
  },
  {
    id: 'guest_mode',
    topic: 'guest_mode',
    patterns: [
      'guest mode',
      'guest mode kya hai',
      'bina login',
      'bina sign in',
      'login ke bina',
      'sign in ke bina',
      'bina account',
      'गेस्ट में',
      'गेस्ट',
      'login nahi karna',
      'login ki zarurat nahi',
      'without signing in',
      'without login',
      'without an account',
      'browse without',
      'without signing up',
      'guest kya kar sakta',
      'guest me kya kar sakte',
      'बिना लॉगिन',
      'बिना साइन इन',
      'गेस्ट मोड',
      'बिना अकाउंट',
    ],
    answerable: 'static',
    answers: {
      en: 'Without signing in you can still search products and compare prices. To place an order, use your wallet, Request-It or see order history, you need to sign in.',
      hi: 'लॉगिन के बिना भी आप सामान खोज सकते हैं और रेट मिला सकते हैं। ऑर्डर करने, वॉलेट देखने, Request-It या पुराने ऑर्डर देखने के लिए साइन-इन ज़रूरी है।',
      mwr: 'लॉगिन बिना भी थे सामान ढूंढ सको हो अर रेट मिला सको हो। ऑर्डर देवण, वॉलेट देखण, Request-It या पुराणा ऑर्डर देखण खातिर साइन-इन जरूरी है।',
      'hi-Latn':
        'Sign-in ke bina bhi aap product search aur price compare kar sakte ho. Order dena, wallet dekhna, Request-It ya order history ke liye sign-in zaroori hai.',
    },
  },
  {
    id: 'contact_support',
    topic: 'contact_support',
    patterns: [
      'support',
      'help chahiye',
      'help karo',
      'contact',
      'kaise contact kare',
      'customer care',
      'customer service',
      'support kaise milega',
      'helpdesk',
      'helpline',
      'complaint',
      'shikayat',
      'शिकायत',
      'हेल्पलाइन',
      'सपोर्ट',
      'हेल्प',
      'कस्टमर केयर',
      'सहायता',
      'feedback',
      'suggestion',
      'sujhav',
      'human support',
      'human se baat',
      'insaan se baat',
      'real person',
      'talk to human',
      'talk to a person',
      'agent se baat',
      'human chahiye',
      'security issue',
      'security problem',
      'report security',
      'bug report',
      'report a bug',
      'app crash',
      'app issue',
      'app problem',
      'प्रतिक्रिया',
      'सुझाव',
    ],
    answerable: 'static',
    answers: {
      en: 'Tell me your order number or the issue and I will raise it with support. For urgent help, use the Help button in the chat header.',
      hi: 'अपना ऑर्डर नंबर या समस्या बताइए, मैं सपोर्ट तक पहुँचा दूँगा। तुरंत मदद के लिए चैट के ऊपर Help बटन दबाइए।',
      mwr: 'थारो ऑर्डर नंबर या तकलीफ़ बताओ, मैं सपोर्ट तक पूंचा देसूं। तुरंत मदद खातिर चैट रे ऊपर Help बटन दबाओ।',
      'hi-Latn':
        'Apna order number ya problem batao, main support tak pahuncha dunga. Urgent help ke liye chat header ka Help button use karo.',
    },
  },
  /*
   * ── ReUse and Food: the questions the new verticals created ──────────────
   *
   * Every answer here is a promise the shipped screens keep. Nothing is
   * aspirational: ReUse really takes no money in the app (`reuseDealNote`), a
   * rental really is a day rate plus a refundable deposit, and the Food screen
   * really lists the kitchens open now. When one of those changes, this file
   * changes with it — a canned answer that outlives its feature is worse than a
   * model round, because it is wrong in the same words every time.
   */
  {
    id: 'reuse_payment',
    topic: 'reuse_payment',
    /* Beats the generic payment answers when the question is about *selling*. */
    priority: 6,
    patterns: [
      'bechne ke paise',
      'bechne ka paisa',
      'saman bechne ka paisa',
      'saman bechne ke paise',
      'sell karne ke paise',
      'paisa kaise milega bechne',
      'बेचने के पैसे',
      'बेचने का पैसा',
      'सामान बेचने का पैसा',
      'सामान बेचने के पैसे',
      'reuse me paisa',
      'reuse paisa',
    ],
    answerable: 'static',
    answers: {
      en: 'ReUse takes no money in the app. You agree a price with the buyer, meet, check the item, and pay each other in cash or UPI. The app only records that the deal is agreed.',
      hi: 'ReUse ऐप में पैसा नहीं लेता। खरीदने वाले से रेट तय होता है, मिलते हैं, सामान देखते हैं, और पैसा आपस में कैश या UPI से देते हैं। ऐप सिर्फ़ डील पक्की होने का रिकॉर्ड रखता है।',
      mwr: 'ReUse ऐप में पैसो कोनी लेता। खरीदण वाळा सूं रेट तय हुवे, मिलो, सामान देखो, अर पैसो आपस में कैश या UPI सूं दो। ऐप सिर्फ डील पक्की हुवण रो रिकॉर्ड राखे।',
      'hi-Latn':
        'ReUse app me paisa nahi leta. Kharidne wale se rate tay hota hai, milte hain, saman dekhte hain, aur paisa aapas me cash ya UPI se dete hain. App sirf deal pakki hone ka record rakhta hai.',
    },
  },
  {
    id: 'reuse_sell',
    topic: 'reuse_sell',
    patterns: [
      'saman bechna',
      'saman bechna hai',
      'purana saman bechna',
      'second hand bechna',
      'reuse par bechna',
      'reuse me bechna',
      'sell kaise kare',
      'saman sell karna',
      'सामान बेचना',
      'पुराना सामान बेचना',
      'बेचना है सामान',
      'सेकंड हैंड बेचना',
    ],
    answerable: 'static',
    answers: {
      en: 'Open ReUse and tap Sell. Add photos, a price, the condition and how it should change hands — listing is free. Buyers send you an offer, and you decide.',
      hi: 'ReUse खोलिए और Sell दबाइए। फ़ोटो, रेट, हालत और सामान कैसे देगे — ये भर दीजिए, लिस्टिंग मुफ़्त है। खरीदने वाला ऑफ़र भेजता है, फ़ैसला आपका।',
      mwr: 'ReUse खोलो अर Sell दबाओ। फोटो, रेट, हालत अर सामान कियां देदो — ये भर दो, listing मुफत है। खरीदण वाळो offer भेजे, फैसलो थारो।',
      'hi-Latn':
        'ReUse kholo aur Sell dabao. Photo, rate, haalat aur saman kaise doge — ye bhar do, listing free hai. Kharidne wala offer bhejta hai, faisla aapka.',
    },
  },
  {
    id: 'reuse_rent',
    topic: 'reuse_rent',
    patterns: [
      'saman kiraye',
      'kiraye par saman',
      'kiraye pe saman',
      'saman rent par',
      'rent par saman',
      'reuse rent',
      'saman kiraye par lena',
      'सामान किराये',
      'किराये पर सामान',
      'सामान किराये पर',
    ],
    answerable: 'static',
    answers: {
      en: 'Rentals are priced per day, plus a refundable deposit agreed with the owner. Pick your start date and days before you send an offer. The app records the dates and the deposit, but does not hold the money.',
      hi: 'किराया रोज़ के हिसाब से है, और उसके साथ मालिक से तय वापस मिलने वाली डिपॉज़िट। ऑफ़र भेजने से पहले शुरू की तारीख़ और दिन चुनिए। ऐप तारीख़ें और डिपॉज़िट दर्ज करता है, पैसा अपने पास नहीं रखता।',
      mwr: 'किरायो दिण रो हिसाब सूं है, अर उसा साथ मालिक सूं तय वापस मिलण वाळी deposit। Offer भेजण सूं पैली शुरू री तारीख अर दिण चुणो। ऐप तारीखां अर deposit दर्ज करे, पैसो अपणे कने कोनी राखे।',
      'hi-Latn':
        'Kiraya roz ke hisaab se hai, aur uske saath malik se tay wapas milne wali deposit. Offer bhejne se pehle start date aur din chuno. App dates aur deposit record karta hai, paisa apne paas nahi rakhta.',
    },
  },
  {
    id: 'reuse_safety',
    topic: 'reuse_safety',
    patterns: [
      'reuse safe',
      'reuse me dhokha',
      'saman lene me dhokha',
      'second hand dhokha',
      'saman check kar sakta',
      'paisa advance dena',
      'advance dena sahi',
      'रेयूज सुरक्षित',
      'सामान लेने में धोखा',
      'सेकंड हैंड धोखा',
      'सेकंड हैंड में धोखा',
      'पैसा एडवांस',
    ],
    answerable: 'static',
    answers: {
      en: 'Meet in a public place, check the item before paying, and never send an advance to hold something. If a listing looks wrong, report it and we remove it.',
      hi: 'किसी सार्वजनिक जगह पर मिलिए, पैसा देने से पहले सामान देख लीजिए, और कुछ रोकने के लिए एडवांस कभी मत भेजिए। लिस्टिंग गलत लगे तो रिपोर्ट कीजिए, हम हटा देंगे।',
      mwr: 'किणी सार्वजनिक जगह मिलो, पैसो देण सूं पैली सामान देख लो, अर कांई रोकण खातर advance कदी मत भेजो। Listing गलत लागे तो report करो, म्हैं हटा देसां।',
      'hi-Latn':
        'Kisi public jagah milo, paisa dene se pehle saman dekh lo, aur kuch rokne ke liye advance kabhi mat bhejo. Listing galat lage to report karo, hum hata denge.',
    },
  },
  {
    id: 'food_menu',
    topic: 'food_menu',
    patterns: [
      'khana order kaise',
      'khana order kaise kare',
      'khana order karna',
      'khana order karna hai',
      'khana order',
      'khana kaise order',
      'khana mangwana',
      'khana mangwana hai',
      'food order',
      'khana milega',
      'khana available',
      'khana kaun bana',
      'khana kaun banata',
      'खाना ऑर्डर',
      'खाना मिलेगा',
      'खाना कैसे ऑर्डर',
      'खाना मंगवाना',
    ],
    answerable: 'static',
    answers: {
      en: 'Open Food to see the kitchens on Zaff-It, with the dishes each one can serve and its cheapest price. Tap a kitchen to see only its menu, and + on a dish to put it in the cart.',
      hi: 'Food खोलिए — Zaff-It की रसोइयाँ, हर एक के पकवान और सबसे सस्ता रेट दिख जाएगा। रसोई पर टैप कीजिए तो सिर्फ़ उसका मेन्यू, और पकवान पर + दबाइए तो कार्ट में।',
      mwr: 'Food खोलो — Zaff-It री रसोई, हर एक रा पकवान अर सबसूं सस्तो रेट दिख जासी। रसोई पर टैप करो तो सिर्फ उसरो मेन्यू, अर पकवान पर + दबाओ तो कार्ट में।',
      'hi-Latn':
        'Food kholo — Zaff-It ki rasoiyan, har ek ke pakwan aur sabse sasta rate dikh jayega. Rasoi par tap karo to sirf uska menu, aur pakwan par + dabao to cart me.',
    },
  },
  {
    id: 'list_cart',
    topic: 'list_cart',
    patterns: [
      'list se cart',
      'list ka cart',
      'list se order kaise',
      'list se order kaise kare',
      'list se order karna',
      'list se order',
      'shopping list cart',
      'list bana ke cart',
      'list se cart banao',
      'list se saman',
      'लिस्ट से कार्ट',
      'सूची से कार्ट',
      'लिस्ट का कार्ट',
      'लिस्ट से ऑर्डर',
    ],
    answerable: 'static',
    answers: {
      en: 'Save what you need in the shopping list, then say "list se cart banao" or tap the button on the list. Zaff picks the one shop that stocks most of it and fills the cart; whatever that shop does not have stays on the list.',
      hi: 'जो चाहिए वो शॉपिंग लिस्ट में डालिए, फिर "लिस्ट से कार्ट बनाओ" कहिए या लिस्ट पर बटन दबाइए। Zaff वो एक दुकान चुनता है जिसके पास सबसे ज़्यादा सामान है और कार्ट भर देता है; जो उस दुकान पर नहीं है वो लिस्ट में रह जाता है।',
      mwr: 'जो चाहीजे वो shopping list में घालो, फेर "list se cart banao" कहो या list पर button दबाओ। Zaff वो एक दुकान चुणे जिणे कने सबसूं ज्यादा सामान है अर cart भर दे; जो उस दुकान पर कोनी वो list में रै जासी।',
      'hi-Latn':
        'Jo chahiye wo shopping list me daalo, phir "list se cart banao" kaho ya list par button dabao. Zaff wo ek dukaan chunta hai jiske paas sabse zyada saman hai aur cart bhar deta hai; jo us dukaan par nahi hai wo list me reh jata hai.',
    },
  },
  {
    id: 'property_rent',
    topic: 'property_rent',
    /* A rental question is not a ReUse question even when both say "kiraye". */
    priority: 7,
    patterns: [
      'ghar kiraye par chahiye',
      'ghar kiraye pe chahiye',
      'kiraye ka ghar',
      'kiraye pe ghar',
      'ghar rent par chahiye',
      'flat kiraye par',
      'flat rent par',
      'kiraye par kamra',
      'किराये का घर',
      'किराये पर घर',
      'फ्लैट किराये पर',
      'मकान किराये पर',
      'कमरा किराये पर',
    ],
    answerable: 'static',
    answers: {
      en: 'Open Zaff Property and pick Rent. Set your monthly budget and bedrooms, and add the locality — the list updates as you type. Asking for a visit is free and does not commit you to anything.',
      hi: 'Zaff Property खोलिए और Rent चुनिए। महीने का बजट और कमरे चुनिए, मोहल्ला लिखिए — लिस्ट वहीं बदलती है। विज़िट माँगना मुफ़्त है और इससे कोई वादा नहीं बनता।',
      mwr: 'Zaff Property खोलो अर Rent चुणो। म्हीने रो बजट अर कमरा चुणो, मोहल्लो लिखो — लिस्ट वंई बदले। विजिट मांगणो मुफत है अर इसूं कोई वादो कोनी बणे।',
      'hi-Latn':
        'Zaff Property kholo aur Rent chuno. Mahine ka budget aur kamre chuno, mohalla likho — list wahin badalti hai. Visit maangna free hai aur isse koi vaada nahi banta.',
    },
  },
  {
    id: 'property_services',
    topic: 'property_services',
    patterns: [
      'kirayanama banwana',
      'rent agreement banwana',
      'kirayanama chahiye',
      'registry karwana',
      'registry kaise karaye',
      'stamp paper chahiye',
      'property me vakil',
      'vakil chahiye kirayanama',
      'broker chahiye ghar ke liye',
      'किरायानामा बनवाना',
      'किरायानामा चाहिए',
      'रजिस्ट्री करवाना',
      'स्टांप पेपर चाहिए',
      'वकील चाहिए',
    ],
    answerable: 'static',
    answers: {
      en: 'Property has four service tiles: broker, vakil, typing, and stamp or registry help. Each one sends us your number and someone calls you — we do not list lawyers we have not checked, so these are requests, not a directory.',
      hi: 'Property में चार सर्विस टाइल हैं: ब्रोकर, वकील, टाइपिंग, और स्टांप या रजिस्ट्री की मदद। हर एक पर आपका नंबर हमें जाता है और कोई फ़ोन करता है — बिना जाँचे वकील की लिस्ट हम नहीं दिखाते, इसलिए ये माँग है, डायरेक्टरी नहीं।',
      mwr: 'Property में चार सर्विस टाइल हैं: ब्रोकर, वकील, टाइपिंग, अर स्टांप या रजिस्ट्री री मदद। हर एक पर थारो नंबर म्हांकूं जावे अर कोई फोन करे — बिना जांचे वकील री लिस्ट म्हैं कोनी दिखावां, इस खातर ये मांग है, डायरेक्टरी कोनी।',
      'hi-Latn':
        'Property me chaar service tile hain: broker, vakil, typing, aur stamp ya registry ki madad. Har ek par aapka number humein jaata hai aur koi phone karta hai — bina jaanche vakil ki list hum nahi dikhate, isliye ye maang hai, directory nahi.',
    },
  },
  {
    id: 'property_money',
    topic: 'property_money',
    priority: 7,
    patterns: [
      'ghar ka deposit kitna',
      'flat ka deposit kitna',
      'property deposit',
      'kiraye ka advance',
      'ghar ka advance',
      'brokerage kitna lagega',
      'ghar par brokerage',
      'token dena hai ghar ka',
      'booking amount ghar',
      'घर का डिपॉज़िट कितना',
      'फ्लैट का डिपॉज़िट',
      'किराये का एडवांस',
      'ब्रोकरेज कितना',
      'घर का टोकन',
    ],
    answerable: 'static',
    answers: {
      en: 'Deposit and brokerage are shown as separate numbers on every listing, and Zaff takes neither. Deposit goes to the owner, brokerage to the broker — and if brokerage is zero the card says ₹0 instead of hiding it. Zaff never holds your booking amount, token or deposit.',
      hi: 'डिपॉज़िट और ब्रोकरेज हर लिस्टिंग पर अलग-अलग नंबर में दिखते हैं, और Zaff दोनों में से कुछ नहीं लेता। डिपॉज़िट मालिक को, ब्रोकरेज ब्रोकर को — ब्रोकरेज शून्य हो तो कार्ड ₹0 लिखता है, छिपाता नहीं। बुकिंग रकम, टोकन या डिपॉज़िट Zaff कभी अपने पास नहीं रखता।',
      mwr: 'डिपॉजिट अर ब्रोकरेज हर लिस्टिंग पर अलग-अलग नंबर में दिखे, अर Zaff दोनों में सूं कांई कोनी लेता। डिपॉजिट मालिक नै, ब्रोकरेज ब्रोकर नै — ब्रोकरेज सूनो होवे तो कार्ड ₹0 लिखे, छिपावे कोनी। बुकिंग रकम, टोकन या डिपॉजिट Zaff कदे अपणे कने कोनी राखे।',
      'hi-Latn':
        'Deposit aur brokerage har listing par alag-alag number me dikhte hain, aur Zaff dono me se kuch nahi leta. Deposit malik ko, brokerage broker ko — brokerage zero ho to card ₹0 likhta hai, chhupata nahi. Booking rakam, token ya deposit Zaff kabhi apne paas nahi rakhta.',
    },
  },
  {
    id: 'parchi_order',
    topic: 'parchi_order',
    priority: 8,
    patterns: [
      'parchi',
      'parchi order',
      'parchi se order',
      'parchi scan',
      'handwritten list',
      'kagaj par likh',
      'kagaz ki list',
      'list ki photo',
      'photo se order',
      'पर्ची',
      'पर्ची से ऑर्डर',
      'लिस्ट की फोटो',
      'फोटो से ऑर्डर',
      'how to order with parchi',
    ],
    answerable: 'static',
    answers: {
      en: 'Tap the Parchi icon in the search bar on Home or Explore, snap a clear photo of your handwritten list, review the matched items and add them to your basket.',
      hi: 'होम या एक्सप्लोर के सर्च बार में पर्ची आइकन दबाइए, अपनी हाथ से लिखी लिस्ट की साफ़ फ़ोटो खींचिए, आइटम जाँचिए और एक टैप में कार्ट में जोड़िए।',
      mwr: 'होम या एक्सप्लोर रे सर्च बार में पर्ची आइकन दबाओ, हाथ सूं लिखी लिस्ट री साफ़ फ़ोटो खींचो, आइटम देखो अर कार्ट में घाल दो।',
      'hi-Latn':
        'Home ya Explore ke search bar me Parchi icon dabao, haath se likhi list ki saaf photo khicho, items check karo aur ek tap me cart me add karo.',
    },
  },
  {
    id: 'zaff_move',
    topic: 'zaff_move',
    priority: 8,
    patterns: [
      'zaff move',
      'auto book',
      'auto kaise book',
      'tempo book',
      'tempo chahiye',
      'loader chahiye',
      'loader book',
      'parcel bhejna',
      'parcel kaise bheje',
      'saman bhejna',
      'makrana me auto',
      'ऑटो बुक',
      'टेम्पो बुक',
      'सामान भेजना',
      'पार्सल भेजना',
      'पार्सल कैसे भेजें',
    ],
    answerable: 'static',
    answers: {
      en: 'Open Explore and tap Zaff Move to check Makrana pickup-to-drop vehicle estimates (e-auto, loader, cargo) across zones before booking.',
      hi: 'Explore खोलकर Zaff Move पर जाइए — मकराना के अलग-अलग ज़ोन के बीच ई-ऑटो या लोडर का अनुमानित किराया देखकर बुकिंग कर सकते हैं।',
      mwr: 'Explore खोल र Zaff Move पर जाओ — मकराना रे अलग-अलग ज़ोन बीच ई-ऑटो या लोडर रो अनुमानित भाड़ो देख र बुकिंग कर सको हो।',
      'hi-Latn':
        'Explore khol kar Zaff Move par jao — Makrana ke zones ke beech e-auto ya loader ka kiraya estimate dekh kar book kar sakte ho.',
    },
  },
  {
    id: 'zaff_pros_laundry',
    topic: 'zaff_pros_laundry',
    priority: 8,
    patterns: [
      'karigar',
      'electrician',
      'plumber',
      'carpenter',
      'ac repair',
      'ac mechanic',
      'bijli wala',
      'nal wala',
      'laundry',
      'wash and press',
      'kapde dhone',
      'kapde press',
      'istri wala',
      'कारीगर',
      'बिजली मिस्त्री',
      'प्लंबर',
      'लॉन्ड्री',
      'कपड़े धोने',
      'कपड़े प्रेस',
    ],
    answerable: 'static',
    answers: {
      en: 'Open Explore for Zaff Fix (verified local electricians, plumbers, carpenters, AC pros) or Wash & Press for doorstep laundry and ironing.',
      hi: 'Explore में Zaff Fix से मकराना के कारीगर (इलेक्ट्रीशियन, प्लंबर, एसी मैकेनिक) और Wash & Press से कपड़ों की धुलाई-प्रेस बुक कर सकते हैं।',
      mwr: 'Explore में Zaff Fix सूं मकराना रा कारीगर (बिजली, प्लंबर, एसी मिस्त्री) अर Wash & Press सूं कपड़ा धुलाई-प्रेस बुक कर सको हो।',
      'hi-Latn':
        'Explore me Zaff Fix se verified karigar (electrician, plumber, AC repair) aur Wash & Press se doorstep laundry book kar sakte ho.',
    },
  },
  {
    id: 'zaff_pro',
    topic: 'zaff_pro',
    priority: 8,
    patterns: [
      'zaff pro',
      'pro membership',
      'pro pass',
      'pro plan',
      'vip membership',
      'membership kya hai',
      'फ्री डिलीवरी पास',
      'प्रो मेंबरशिप',
      'प्रो पास',
    ],
    answerable: 'static',
    answers: {
      en: 'Zaff Pro is our town membership pass with extra delivery savings and member perks. Open Account or Explore -> Zaff Pro to see active plan pricing.',
      hi: 'Zaff Pro हमारी मेंबरशिप सेवा है जिसमें डिलीवरी बचत और ख़ास फायदे मिलते हैं। सक्रिय प्लान देखने के लिए Account या Explore में Zaff Pro खोलिए।',
      mwr: 'Zaff Pro म्हारी मेंबरशिप सेवा है जिमें डिलीवरी बचत अर ख़ास फायदा मिले। चालू प्लान देखण खातिर Account या Explore में Zaff Pro खोलो।',
      'hi-Latn':
        'Zaff Pro hamari membership pass hai jisme delivery savings aur member benefits milte hain. Active plan dekhne ke liye Account ya Explore me Zaff Pro kholo.',
    },
  },
  {
    id: 'referral_invite',
    topic: 'referral_invite',
    priority: 8,
    patterns: [
      'refer',
      'refer and earn',
      'referral',
      'referral code',
      'invite',
      'invite friend',
      'dost ko invite',
      'share and earn',
      'invite kaise kare',
      'दोस्त को इनवाइट',
      'रेफर कैसे',
      'रेफरल कोड',
    ],
    answerable: 'static',
    answers: {
      en: 'Open Account -> Invite Friends or tap Share App on Explore to send your link. Rewards credit as shown on the Invite screen once your friend completes their qualifying order.',
      hi: 'Account में Invite Friends खोलिए या Explore पर Share App दबाकर लिंक भेजिए। दोस्त का पहला योग्य ऑर्डर पूरा होने पर इनाम नियम के अनुसार मिलता है।',
      mwr: 'Account में Invite Friends खोलो या Explore पर Share App दबा र लिंक भेजो। दोस्त रो पहलो पक्को ऑर्डर पूरो हुवण पर इनाम नियम अनुसार मिले।',
      'hi-Latn':
        'Account me Invite Friends kholo ya Explore par Share App dabao. Dost ka qualifying order complete hone par Invite screen ke hisaab se reward milta hai.',
    },
  },
  {
    id: 'request_it',
    topic: 'request_it',
    priority: 8,
    patterns: [
      'request it',
      'item nahi mil raha',
      'saman nahi mil raha',
      'app me nahi hai',
      'product nahi mil raha',
      'naya item mangwana',
      'जो सामान नहीं है',
      'ऐप में नहीं मिल रहा',
      'सामान नहीं मिल रहा',
      'can i request a product',
      'request a product',
      'new product request',
      'request a new product',
      'product request',
      'product nahi mila',
      'item nahi mila',
      'product not found',
      'item not found',
      'product available nahi',
      'प्रोडक्ट नहीं मिला',
      'आइटम नहीं मिला',
    ],
    answerable: 'static',
    answers: {
      en: 'Can’t find something in the catalogue? Open Request-It from Search or Explore, type the item name and details, and our local team tries to source it in Makrana.',
      hi: 'अगर कोई सामान ऐप में नहीं मिल रहा, तो Search या Explore से Request-It खोलिए और नाम लिख दीजिए — हमारी मकराना टीम उसे मँगवाने की कोशिश करेगी।',
      mwr: 'जको सामान ऐप में कोनी मिले, तो Search या Explore सूं Request-It खोल र नाम लिख दो — म्हारी मकराना टीम मंगावण री कोशिश करेली।',
      'hi-Latn':
        'Agar koi saman app me nahi mil raha, to Search ya Explore se Request-It kholo aur item likh do — hamari Makrana team source karne ki koshish karegi.',
    },
  },
  {
    id: 'partner_onboarding',
    topic: 'partner_onboarding',
    priority: 8,
    patterns: [
      'seller kaise bane',
      'dukaan kaise jode',
      'dukan kaise jode',
      'shop register',
      'become a seller',
      'partner banna',
      'rider banna',
      'rider job',
      'delivery boy banna',
      'delivery job',
      'दुकान कैसे जोड़ें',
      'राइडर बनना है',
      'डिलीवरी जॉब',
      'पार्टनर बनना',
    ],
    answerable: 'static',
    answers: {
      en: 'To join as a Makrana Seller or Delivery Rider, tap the Zaff-It center button or go to Account -> Partner With Us and submit your phone and shop or rider details.',
      hi: 'मकराना में सेलर या डिलीवरी राइडर बनने के लिए नीचे बीच वाला ∞ ZAFF बटन या Account में Partner With Us खोलकर अपना आवेदन भरिए।',
      mwr: 'मकराना में सेलर या डिलीवरी राइडर बणण खातिर नीचे बीच रो ∞ ZAFF बटन या Account में Partner With Us खोल र अर्जी भरो।',
      'hi-Latn':
        'Makrana me Seller ya Delivery Rider banne ke liye center ∞ ZAFF button ya Account me Partner With Us khol kar apni details submit karo.',
    },
  },
  {
    id: 'account_privacy',
    topic: 'account_privacy',
    priority: 8,
    patterns: [
      'account delete',
      'delete account',
      'delete my account',
      'account band',
      'data delete',
      'privacy policy',
      'data safe',
      'अकाउंट डिलीट',
      'डेटा डिलीट',
      'प्राइवेसी',
      'privacy',
      'is my data safe',
      'my data safe',
      'personal information safe',
      'personal info safe',
      'mera data safe',
      'meri jankari safe',
      'personal details safe',
      'account kaise delete',
      'mera account delete',
      'मेरा डेटा',
      'डेटा सुरक्षित',
    ],
    answerable: 'static',
    answers: {
      en: 'You stay in control of your data. Go to Account -> Privacy & Security (or Account Compliance) anytime to review policies or request permanent account deletion.',
      hi: 'आपका डेटा आपके नियंत्रण में है। नीतियाँ देखने या हमेशा के लिए अकाउंट डिलीट करने के लिए Account में Privacy & Compliance खोल सकते हैं।',
      mwr: 'थारो डेटा थारे कंट्रोल में है। नीतियां देखण या हमेशा खातिर अकाउंट डिलीट करण खातिर Account में Privacy & Compliance खोल सको हो।',
      'hi-Latn':
        'Aapka data aapke control me hai. Policies dekhne ya account delete karne ke liye Account me Privacy & Compliance khol sakte ho.',
    },
  },
  {
    id: 'about_zaffit',
    topic: 'about_zaffit',
    /* Platform facts only. Service area stays "Makrana" because that is what
     * the live zone table covers; the master FAQ's Borawar is pre-launch. */
    patterns: [
      'what is zaff it',
      'what is zaffit',
      'what is zaff it app',
      'about zaff it',
      'about zaffit',
      'zaff it kya hai',
      'zaffit kya hai',
      'zaff it kya karta hai',
      'zaff it kaise kaam karta hai',
      'what does zaff it do',
      'what does zaff it offer',
      'is zaff it an indian app',
      'zaff it indian app',
      'zaff it sirf grocery ke liye',
      'is zaff it only for groceries',
      'zaff it me kya milta hai',
      'ज़ाफ इट क्या है',
      'ज़ाफिट क्या है',
    ],
    answerable: 'static',
    answers: {
      en: 'Zaff-It is a local shopping and delivery app from ZaffmIND Technologies, built first for Makrana. You can shop nearby stores, order Food, use ReUse and browse Property — all in one app.',
      hi: 'Zaff-It, ZaffmIND Technologies की local shopping और delivery ऐप है, जो पहले मकराना के लिए बनी है। पास की दुकानों से सामान, Food, ReUse और Property — सब एक ऐप में।',
      mwr: 'Zaff-It, ZaffmIND Technologies री local shopping अर delivery ऐप है, जको पैली मकराना खातिर बणी है। पास री दुकानां सूं सामान, Food, ReUse अर Property — सब एक ऐप में।',
      'hi-Latn':
        'Zaff-It, ZaffmIND Technologies ki local shopping aur delivery app hai, jo pehle Makrana ke liye bani hai. Paas ki dukaano se saman, Food, ReUse aur Property — sab ek app me.',
    },
  },
  {
    id: 'local_shops',
    topic: 'local_shops',
    patterns: [
      'replace local shops',
      'local shops replace',
      'will zaff it replace',
      'zaff it local shops',
      'dukaan band ho jayegi',
      'dukaan band ho jayenge',
      'dukaan walo ka nuksan',
      'local shops ka nuksan',
      'shopkeepers loss',
      'are you against local shops',
      'local shops ko nuksan',
      'दुकान बंद हो जाएगी',
      'दुकानें बंद हो जाएंगी',
      'दुकानों को नुकसान',
      'दुकानदार का नुकसान',
    ],
    answerable: 'static',
    answers: {
      en: 'No. Zaff-It works with local shops — they keep their shop and get more customers online. The aim is to bring neighbourhood sellers online, not to replace them.',
      hi: 'नहीं। Zaff-It स्थानीय दुकानों के साथ काम करता है — दुकान अपनी रहती है और ऑनलाइन ज़्यादा ग्राहक मिलते हैं। मकसद मोहल्ले की दुकानों को ऑनलाइन लाना है, हटाना नहीं।',
      mwr: 'कोनी। Zaff-It स्थानीय दुकानां साथ काम करे — दुकान अपणी रैवे अर ऑनलाइन ज्यादा ग्राहक मिले। मकसद मोहल्ले री दुकानां नै ऑनलाइन लाणो है, हटावणो कोनी।',
      'hi-Latn':
        'Nahi. Zaff-It local dukaano ke saath kaam karta hai — dukaan apni rehti hai aur online zyada customers milte hain. Maqsad mohalle ki dukaano ko online laana hai, hatana nahi.',
    },
  },
  {
    id: 'zaff_fresh',
    topic: 'zaff_fresh',
    patterns: [
      'zaff fresh',
      'what is zaff fresh',
      'zaff fresh kya hai',
      'zaff fresh me kya',
      'zaff fresh kya bechta',
      'ज़ाफ फ्रेश',
    ],
    answerable: 'static',
    answers: {
      en: 'Zaff Fresh is the fruits and vegetables section of Zaff-It. See Fresh Fruits & Veg on Home, or tell me the item and I will search it for you.',
      hi: 'Zaff Fresh, Zaff-It का फल और सब्ज़ी वाला सेक्शन है। Home पर Fresh Fruits & Veg देखिए, या सामान का नाम बताइए, मैं ढूँढ देता हूँ।',
      mwr: 'Zaff Fresh, Zaff-It रो फल अर सब्जी वाळो section है। Home पर Fresh Fruits & Veg देखो, या सामान रो नाम बताओ, मैं ढूँढ देसूं।',
      'hi-Latn':
        'Zaff Fresh, Zaff-It ka fruits aur vegetables section hai. Home par Fresh Fruits & Veg dekho, ya item ka naam batao, main dhoondh deta hoon.',
    },
  },
  {
    id: 'local_services',
    topic: 'local_services',
    /* ServicesScreen: post a job, nearby providers send quotes; provider apply
     * uses the same screen. No provider count is promised (none are onboarded). */
    patterns: [
      'local services',
      'book local services',
      'zaff services',
      'zaff service',
      'services kya hai',
      'services kaise book',
      'service provider banna',
      'provider banna',
      'कारीगर',
      'सर्विस',
    ],
    answerable: 'static',
    answers: {
      en: 'Open Services in Zaff-It to post a job — pick a category, describe the work, and nearby providers send quotes. You can also apply as a provider from the same screen.',
      hi: 'Zaff-It में Services खोलिए और काम डालिए — कैटेगरी चुनिए, काम लिखिए, और आस-पास के provider कोटेशन भेजते हैं। उसी स्क्रीन से provider बनने के लिए भी अप्लाई कर सकते हैं।',
      mwr: 'Zaff-It में Services खोलो अर काम घालो — category चुणो, काम लिखो, अर पास रा provider quote भेजे। उसी screen सूं provider बणण खातिर भी apply कर सको हो।',
      'hi-Latn':
        'Zaff-It me Services kholo aur kaam daalo — category chuno, kaam likho, aur paas ke providers quote bhejte hain. Usi screen se provider banne ke liye bhi apply kar sakte ho.',
    },
  },
  {
    id: 'price_fixed',
    topic: 'price_fixed',
    patterns: [
      'are prices fixed',
      'price fixed',
      'prices fixed',
      'price change',
      'prices change',
      'rate fixed',
      'rate change',
      'daam fixed',
      'daam badalta',
      'price badal',
      'are products cheaper',
      'products cheaper',
      'zaff it sasta',
      'zaff it cheaper',
      'कीमत कम',
      'दाम कम',
      'दाम तय',
      'रेट कम',
    ],
    answerable: 'static',
    answers: {
      en: 'Each shop sets its own prices, and they can change when a shop updates them or when an offer applies. Compare the price, delivery fee and active offers before you order.',
      hi: 'हर दुकान अपने दाम खुद तय करती है, और दुकान के अपडेट या ऑफर से दाम बदल सकते हैं। ऑर्डर से पहले कीमत, डिलीवरी चार्ज और चालू ऑफर देख लीजिए।',
      mwr: 'हर दुकान अपणे दाम खुद तय करे, अर दुकान रे update या offer सूं दाम बदल सकै है। Order सूं पैली कीमत, delivery charge अर चालू offer देख लो।',
      'hi-Latn':
        'Har dukaan apne daam khud tay karti hai, aur dukaan ke update ya offer se daam badal sakte hain. Order se pehle price, delivery charge aur chalu offer dekh lo.',
    },
  },
  {
    id: 'competitor_compare',
    topic: 'competitor_compare',
    /* No claims about other apps. Only what Zaff-It itself is, which the code
     * backs. The master FAQ's "better than" answers were deliberately not used. */
    patterns: [
      'blinkit',
      'zepto',
      'instamart',
      'bigbasket',
      'jiomart',
      'jio mart',
      'urban company',
      'zaff it vs',
      'zaffit vs',
      'zaff it better than',
      'zaffit better than',
      'difference between zaff it',
      'zaff it and blinkit',
      'zaff it and zepto',
      'zaff it and amazon',
      'zaff it and flipkart',
      'zaff it and olx',
      'quick commerce',
      'dark store',
      'dark stores',
      'ब्लिंकिट',
      'ज़ेप्टो',
      'जियोमार्ट',
    ],
    answerable: 'static',
    answers: {
      en: 'Zaff-It is built around local Makrana shops: you see nearby stores, their prices and delivery in one app, with Food, ReUse and Property too. Other apps follow different models. Tell me what you need and I will show what local shops have.',
      hi: 'Zaff-It मकराना की स्थानीय दुकानों के आसपास बना है: पास की दुकानें, उनके दाम और डिलीवरी एक ऐप में — Food, ReUse और Property भी। दूसरी ऐप्स का मॉडल अलग है। बताइए क्या चाहिए, मैं बताता हूँ स्थानीय दुकानों पर क्या है।',
      mwr: 'Zaff-It मकराना री स्थानीय दुकानां रे आसपास बण्यो है: पास री दुकानां, उनरा दाम अर delivery एक ऐप में — Food, ReUse अर Property भी। दूजी ऐप्स रो model अलग है। बताओ काई चाईजे, मैं बतासूं स्थानीय दुकानां पर काई है।',
      'hi-Latn':
        'Zaff-It Makrana ki local dukaano ke aas-paas bana hai: paas ki dukaanein, unke daam aur delivery ek app me — Food, ReUse aur Property bhi. Doosri apps ka model alag hai. Batao kya chahiye, main batata hoon local dukaano par kya hai.',
    },
  },
  {
    id: 'memory',
    topic: 'memory',
    /* zaffy_user_memories + the memory settings screen: memories wait for the
     * user's approval, can be deleted one by one, and the switch starts off. */
    patterns: [
      'do you remember',
      'what do you remember',
      'do you remember me',
      'remember my preference',
      'remember my choices',
      'meri pasand yaad',
      'meri preference yaad',
      'tumhari memory',
      'tumhari yaad',
      'memory me kya',
      'memory settings',
      'memory delete',
      'memory band',
      'memory kaise',
      'yaad rakhte ho',
      'kya yaad rakhte',
      'याद रखते',
      'मेमोरी',
      'मेरी पसंद याद',
    ],
    answerable: 'static',
    answers: {
      en: 'Only with your approval: Zaffy can remember a preference like your language or a brand, and you can see or delete it in memory settings. The memory switch starts off.',
      hi: 'सिर्फ़ आपकी मंज़ूरी से: Zaffy भाषा या ब्रांड जैसी पसंद याद रख सकता है, और आप memory settings में उसे देख या delete कर सकते हैं। Memory switch शुरू में बंद रहता है।',
      mwr: 'सिर्फ थारी मंजूरी सूं: Zaffy भाषा या brand जैसी पसंद याद राख सकै है, अर थे memory settings में उसे देख या delete कर सको हो। Memory switch शुरू में बंद रैवे है।',
      'hi-Latn':
        'Sirf aapki manzoori se: Zaffy language ya brand jaisi pasand yaad rakh sakta hai, aur aap memory settings me use dekh ya delete kar sakte ho. Memory switch shuru me band rehta hai.',
    },
  },
];

/**
 * Misspellings that are not typos but *spellings*: what a Hinglish customer
 * types, and what a phone's speech-to-text returns.
 *
 * A pattern list cannot carry these — every entry would need a dozen variants —
 * and a fuzzy matcher would start answering questions nobody asked. Normalising
 * the handful that are stable in the corpus is the narrow fix: the canonical
 * word is what the patterns already know.
 */
const SPELLING_FIXES: [RegExp, string][] = [
  [/\bdelivary\b/g, 'delivery'],
  [/\bdilevery\b/g, 'delivery'],
  [/\bdelivry\b/g, 'delivery'],
  [/\bdelvery\b/g, 'delivery'],
  [/\bdelevry\b/g, 'delivery'],
  [/\bdelivey\b/g, 'delivery'],
  [/\bsikayat\b/g, 'shikayat'],
  [/\bshikayat\b/g, 'shikayat'],
  [/\bordar\b/g, 'order'],
  [/\bcancle\b/g, 'cancel'],
  [/\bparchee\b/g, 'parchi'],
  [/\bparchee?\b/g, 'parchi'],
  [/\bdawaai\b/g, 'dawai'],
  [/\bdawaiya\b/g, 'dawai'],
  [/\bmedicin\b/g, 'medicine'],
  [/\bloundry\b/g, 'laundry'],
  [/\blaundary\b/g, 'laundry'],
  [/\brifund\b/g, 'refund'],
  [/\braddh\b/g, 'radd'],
  [/\bpaymnt\b/g, 'payment'],
  [/\bpayemnt\b/g, 'payment'],
];

/** Lowercase, collapse spaces, strip punctuation. Mirrors `normaliseQuestion`. */
export function normaliseForFaq(text: string): string {
  let out = text
    .toLowerCase()
    .replace(/[?!.,;:"'`()[\]{}\-–—/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, canonical] of SPELLING_FIXES) out = out.replace(re, canonical);
  return out;
}

/**
 * Score every entry once, keeping the best `static` and the best `needs_data`
 * match separately.
 *
 * Both callers need the same arithmetic: `matchFaq` must know when live data
 * outranks its copy, and `matchLiveTopic` needs to know *which* live topic a
 * question is about so the assistant can call that tool without a model round.
 */
function scoreEntries(q: string): {
  staticBest: { entry: FaqEntry; score: number; priority: number } | null;
  liveBest: { entry: FaqEntry; score: number; priority: number } | null;
} {
  let staticBest: { entry: FaqEntry; score: number; priority: number } | null = null;
  let liveBest: { entry: FaqEntry; score: number; priority: number } | null = null;
  for (const entry of FAQ_ENTRIES) {
    let score = 0;
    for (const pattern of entry.patterns) {
      if (matchesPattern(q, pattern)) score = Math.max(score, pattern.length);
    }
    if (score === 0) continue;
    const candidate = { entry, score, priority: entry.priority ?? 0 };
    const slot = entry.answerable === 'needs_data' ? liveBest : staticBest;
    const wins =
      !slot ||
      candidate.priority > slot.priority ||
      (candidate.priority === slot.priority && candidate.score > slot.score);
    if (!wins) continue;
    if (entry.answerable === 'needs_data') liveBest = candidate;
    else staticBest = candidate;
  }
  return { staticBest, liveBest };
}

function outranks(
  a: { score: number; priority: number },
  b: { score: number; priority: number },
): boolean {
  return a.priority > b.priority || (a.priority === b.priority && a.score > b.score);
}

/**
 * Which live-data topic is this question about — or null.
 *
 * Used to answer the top personal questions *without a model round*: knowing the
 * topic means knowing the tool (`wallet_zcoin` → `get_my_wallet`), which is the
 * only part a model was being paid to work out. See `_shared/directAnswers.ts`.
 */
export function matchLiveTopic(question: string): FaqTopic | null {
  const q = normaliseForFaq(question);
  if (q.length === 0) return null;
  return scoreEntries(q).liveBest?.entry.topic ?? null;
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
  const { staticBest: best, liveBest: live } = scoreEntries(q);
  if (!best) return null;
  /* Strictly more specific: only the real failure phrases outrank the copy. On
   * a tie the published fact still wins, so adding a `needs_data` entry can
   * never silently turn a cheap static answer into a tool round. */
  if (live && outranks(live, best)) return null;
  /*
   * Fall back to English, not Hindi, for an unknown tag: Hinglish customers read
   * Latin script, and handing them Devanagari (which `answers.hi` is) looks like
   * a bug even though the content is right. `language` is typed, but it arrives
   * from a client payload.
   */
  return { entry: best.entry, answer: best.entry.answers[language] ?? best.entry.answers.en };
}

/**
 * May a static FAQ answer be served when this is NOT the first message?
 *
 * Static shop facts (delivery fee, COD, UPI) do not depend on the chat
 * history, so asking "delivery charge?" on turn 5 deserves the same free canned
 * answer as on turn 1. The guard is for the other case: a short reply like
 * "cod" or "haan" mid-checkout may be an answer to the assistant, not a
 * question about COD. Those go to the model. A real question has a `?` or at
 * least three words.
 */
export function mayAnswerMidChat(question: string): boolean {
  const q = normaliseForFaq(question);
  if (q.length === 0) return false;
  if (question.includes('?')) return true;
  return q.split(' ').filter(Boolean).length >= 3;
}

/**
 * Is this question *about* something that needs real data?
 *
 * Used to skip the cache lookup entirely for "mera order kahan hai" — a cache
 * lookup costs a round-trip, and a personalised question can never hit.
 */
export function needsLiveData(question: string): boolean {
  const q = normaliseForFaq(question);
  return FAQ_ENTRIES.some(
    (e) => e.answerable === 'needs_data' && e.patterns.some((p) => matchesPattern(q, p)),
  );
}

/**
 * Word-boundary match, not `includes`.
 *
 * `includes` matched "cod" inside "code" ("promo code") and "कैश" inside
 * "कैशलेस" — a canned COD answer for a question that was not about COD. Same
 * rule as `matchIdentity` in `identity.ts`: a short pattern must match the whole
 * word or phrase, never a piece of a longer token.
 */
function matchesPattern(q: string, pattern: string): boolean {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'u');
  return re.test(q);
}
