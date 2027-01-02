/**
 * What customers actually type, and whether the cheap path catches it.
 *
 * ── WHY A CORPUS AND NOT MORE TEST CASES ────────────────────────────────────
 * `zaffy-faq.test.ts` pins individual phrasings, which is right for the ones we
 * know. It cannot answer the question the founder actually asks — *"how often
 * does a routine question avoid the model?"* — because a list of hand-picked
 * hits is 100% by construction.
 *
 * This file is the other half: a fixed, written-down sample of the ways people
 * ask, including the ones that miss. `scoreFaqCorpus` runs them through the real
 * matcher and reports two numbers per topic:
 *
 *   * **routed** — the question found the right topic, so it never reaches a
 *     model (static) or reaches a tool without a model round (`needs_data`).
 *   * **misrouted** — it found the *wrong* topic. This is worse than a miss: a
 *     miss costs a model call, a misroute gives a confident wrong answer.
 *
 * ── HOW THE SAMPLE WAS BUILT ────────────────────────────────────────────────
 * Every line is a phrasing heard in Indian quick-commerce support or written the
 * way a Hinglish customer types (no punctuation, mixed script, "kitna hai" not
 * "how much"). The four languages are represented; Hinglish dominates because it
 * dominates the pilot's chats. Product searches and small talk are included on
 * purpose with topic `none`, so the corpus measures precision as well as recall:
 * a matcher that answers everything scores 0 on `none` cases.
 *
 * ── HOW TO USE IT ───────────────────────────────────────────────────────────
 * The corpus is a *ratchet*: `zaffy-faq-corpus.test.ts` fails if the routed rate
 * drops below the recorded floor or if any case becomes misrouted. Adding a
 * pattern to `faq.ts` is how the number goes up; adding a corpus line is how the
 * next gap becomes visible. Never delete a line because it misses — fix the
 * matcher or accept the miss deliberately with a `note`.
 */
import type { FaqLanguage, FaqTopic } from './faq.ts';

export type CorpusExpectation = FaqTopic | 'none';

export interface FaqCorpusCase {
  /** Exactly as a customer would send it: no trailing punctuation unless they used it. */
  q: string;
  /** Which language that customer is on. Only affects the answer text, not the match. */
  lang: FaqLanguage;
  /** The topic a correct matcher must arrive at, or `none` when no canned answer may fire. */
  topic: CorpusExpectation;
  /** Why this line exists, when it is not obvious. */
  note?: string;
}

export const FAQ_CORPUS: FaqCorpusCase[] = [
  // ── delivery fee ──────────────────────────────────────────────────────────
  { q: 'delivery charge kitna hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery ka charge kya hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'kitna lagega delivery ke liye', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery pe kitna paisa lagega', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery ka kharcha kitna', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery fee kitni hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'shipping charge kya hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery charges batao', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'डिलीवरी चार्ज कितना है', lang: 'hi', topic: 'delivery_fee' },
  { q: 'डिलीवरी का खर्चा कितना', lang: 'hi', topic: 'delivery_fee' },
  { q: 'डिलीवरी में कितना लगेगा', lang: 'hi', topic: 'delivery_fee' },
  { q: 'delivery charge kitna hai bhai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'what is the delivery charge', lang: 'en', topic: 'delivery_fee' },
  { q: 'how much is delivery', lang: 'en', topic: 'delivery_fee' },

  // ── free delivery ─────────────────────────────────────────────────────────
  { q: 'delivery free kab hoti hai', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'free delivery kab milegi', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'delivery free hai kya', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'kitne ka order karu to delivery free ho', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'muft delivery kab milti hai', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'free delivery ka rule kya hai', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'डिलीवरी फ्री कब होती है', lang: 'hi', topic: 'free_delivery' },
  { q: 'मुफत डिलीवरी कितने पर', lang: 'hi', topic: 'free_delivery' },
  { q: 'when is delivery free', lang: 'en', topic: 'free_delivery' },
  { q: 'free delivery above how much', lang: 'en', topic: 'free_delivery' },

  // ── COD ───────────────────────────────────────────────────────────────────
  { q: 'cod hai kya', lang: 'hi-Latn', topic: 'cod' },
  { q: 'cash on delivery available hai', lang: 'hi-Latn', topic: 'cod' },
  { q: 'cod chalta hai', lang: 'hi-Latn', topic: 'cod' },
  { q: 'paisa cash me de sakta hoon', lang: 'hi-Latn', topic: 'cod' },
  { q: 'delivery ke time cash de dunga', lang: 'hi-Latn', topic: 'cod' },
  { q: 'कैश ऑन डिलीवरी है क्या', lang: 'hi', topic: 'cod' },
  { q: 'डिलीवरी पर कैश दे सकते हैं', lang: 'hi', topic: 'cod' },
  { q: 'do you accept cash on delivery', lang: 'en', topic: 'cod' },

  // ── payment methods ───────────────────────────────────────────────────────
  { q: 'upi se payment kar sakte hain', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'online payment kaise kare', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'card chalta hai kya', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'gpay se pay kar sakta hoon', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'payment ke kya options hain', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'यूपीआई से पेमेंट हो जाएगा', lang: 'hi', topic: 'payment_methods' },
  { q: 'which payment methods do you accept', lang: 'en', topic: 'payment_methods' },

  // ── service area ──────────────────────────────────────────────────────────
  { q: 'kahan tak delivery karte ho', lang: 'hi-Latn', topic: 'service_area' },
  { q: 'mera area me delivery hai kya', lang: 'hi-Latn', topic: 'service_area' },
  { q: 'makrana me deliver karte ho', lang: 'hi-Latn', topic: 'service_area' },
  { q: 'मकराना में डिलीवरी है क्या', lang: 'hi', topic: 'service_area' },
  { q: 'कहां तक डिलीवरी करते हैं', lang: 'hi', topic: 'service_area' },
  { q: 'do you deliver to my locality', lang: 'en', topic: 'service_area' },

  // ── how to order ──────────────────────────────────────────────────────────
  { q: 'order kaise kare', lang: 'hi-Latn', topic: 'how_to_order' },
  { q: 'order kaise karna hai', lang: 'hi-Latn', topic: 'how_to_order' },
  { q: 'order kaise place karu', lang: 'hi-Latn', topic: 'how_to_order' },
  { q: 'ऑर्डर कैसे करें', lang: 'hi', topic: 'how_to_order' },
  { q: 'how do i place an order', lang: 'en', topic: 'how_to_order' },

  // ── guest mode ────────────────────────────────────────────────────────────
  { q: 'bina login order kar sakta hoon', lang: 'hi-Latn', topic: 'guest_mode' },
  { q: 'guest mode kya hai', lang: 'hi-Latn', topic: 'guest_mode' },
  { q: 'बिना लॉगिन क्या कर सकते हैं', lang: 'hi', topic: 'guest_mode' },
  { q: 'can i browse without signing in', lang: 'en', topic: 'guest_mode' },

  // ── contact support ───────────────────────────────────────────────────────
  { q: 'support kaise milega', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'customer care number do', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'help chahiye', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'सपोर्ट से बात करनी है', lang: 'hi', topic: 'contact_support' },
  { q: 'how do i contact support', lang: 'en', topic: 'contact_support' },

  // ── medicine (its own ₹69/₹99 fee beats the generic delivery line) ────────
  { q: 'dawai kitne me aayegi', lang: 'hi-Latn', topic: 'medicine' },
  { q: 'medicine delivery charge kitna', lang: 'hi-Latn', topic: 'medicine' },
  { q: 'दवाई डिलीवरी चार्ज', lang: 'hi', topic: 'medicine' },
  { q: 'pharmacy se dawa mangwana hai', lang: 'hi-Latn', topic: 'medicine' },

  // ── needs data: tracking ──────────────────────────────────────────────────
  { q: 'mera order kahan hai', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'order status batao', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'order kab aayega', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'मेरा ऑर्डर कहाँ है', lang: 'hi', topic: 'order_tracking' },
  { q: 'where is my order', lang: 'en', topic: 'order_tracking' },

  // ── needs data: cancel / return / refund ──────────────────────────────────
  { q: 'cancel karna hai', lang: 'hi-Latn', topic: 'cancel' },
  { q: 'order cancel kaise kare', lang: 'hi-Latn', topic: 'cancel' },
  { q: 'ऑर्डर कैंसिल करना है', lang: 'hi', topic: 'cancel' },
  { q: 'return karna hai', lang: 'hi-Latn', topic: 'returns' },
  { q: 'refund kab milega', lang: 'hi-Latn', topic: 'returns' },
  { q: 'paise wapas kab aayenge', lang: 'hi-Latn', topic: 'returns' },
  { q: 'पैसे वापस कब मिलेंगे', lang: 'hi', topic: 'returns' },
  { q: 'how do i get a refund', lang: 'en', topic: 'returns' },

  // ── needs data: the rest ──────────────────────────────────────────────────
  { q: 'shop kitne baje khulti hai', lang: 'hi-Latn', topic: 'timings' },
  { q: 'dukaan kab tak khuli rehti hai', lang: 'hi-Latn', topic: 'timings' },
  { q: 'दुकान कितने बजे खुलती है', lang: 'hi', topic: 'timings' },
  { q: 'delivery kitne time me hogi', lang: 'hi-Latn', topic: 'delivery_time' },
  { q: 'kitni der me order aa jayega', lang: 'hi-Latn', topic: 'delivery_time' },
  { q: 'minimum order kitna hai', lang: 'hi-Latn', topic: 'minimum_order' },
  { q: 'wallet me kitna paisa hai', lang: 'hi-Latn', topic: 'wallet_zcoin' },
  { q: 'mere zcoin kitne hain', lang: 'hi-Latn', topic: 'wallet_zcoin' },
  { q: 'coupon lag gaya nahi', lang: 'hi-Latn', topic: 'coupon' },
  { q: 'promo code kaise lagaye', lang: 'hi-Latn', topic: 'coupon' },
  { q: 'payment fail ho gaya', lang: 'hi-Latn', topic: 'payment_failure' },
  { q: 'paise kat gaye par order nahi bana', lang: 'hi-Latn', topic: 'payment_failure' },

  // ── none: product searches, small talk, mid-checkout replies ──────────────
  { q: 'amul butter 500g chahiye', lang: 'hi-Latn', topic: 'none' },
  { q: 'tata salt ka price kya hai', lang: 'hi-Latn', topic: 'none' },
  { q: 'maggi noodles stock me hai', lang: 'hi-Latn', topic: 'none' },
  { q: 'आटा कौन सा अच्छा है', lang: 'hi', topic: 'none' },
  { q: 'do you have lactose free milk', lang: 'en', topic: 'none' },
  { q: 'haan', lang: 'hi-Latn', topic: 'none' },
  { q: 'theek hai', lang: 'hi-Latn', topic: 'none' },
  { q: 'thanks', lang: 'en', topic: 'none' },
  { q: 'good morning', lang: 'en', topic: 'none' },
  { q: 'tum kaun ho', lang: 'hi-Latn', topic: 'none' },
  {
    q: 'kitna time lagega isko pakane me',
    lang: 'hi-Latn',
    topic: 'none',
    note: 'a recipe question, not a delivery-time one — but see the note in the test: this one legitimately reads as delivery_time',
  },

  // ── moved from the first held-out set once the matcher was fixed ─────────
  { q: 'delivery ka kitna charge hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'order pe delivery kitni lagti hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery kitna paisa lagega', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'डिलीवरी के कितने पैसे लगते हैं', lang: 'hi', topic: 'delivery_fee' },
  { q: 'delivery kitne ki hai bhaiya', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'kitne pe free delivery', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'free delivery kis amount par', lang: 'hi-Latn', topic: 'free_delivery' },
  {
    q: 'delivery free karwa do',
    lang: 'hi-Latn',
    topic: 'free_delivery',
    note: 'a request, not a question — the threshold answer is still the right reply',
  },
  { q: 'cod milega kya', lang: 'hi-Latn', topic: 'cod' },
  { q: 'delivery boy ko cash de sakte hai', lang: 'hi-Latn', topic: 'cod' },
  { q: 'cash payment kar sakta hu', lang: 'hi-Latn', topic: 'cod' },
  { q: 'phonepe se pay karu', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'debit card se payment ho jayega', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'net banking chalta hai', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'मेरे इलाके में डिलीवरी मिलेगी', lang: 'hi', topic: 'service_area' },
  { q: 'makrana ke bahar delivery karte ho', lang: 'hi-Latn', topic: 'service_area' },
  { q: 'do you deliver outside makrana', lang: 'en', topic: 'service_area' },
  { q: 'order dalna hai kaise', lang: 'hi-Latn', topic: 'how_to_order' },
  { q: 'order kaise karte hai', lang: 'hi-Latn', topic: 'how_to_order' },
  { q: 'गेस्ट में ऑर्डर हो जाएगा', lang: 'hi', topic: 'guest_mode' },
  { q: 'login nahi karna hai order karne ke liye', lang: 'hi-Latn', topic: 'guest_mode' },
  { q: 'helpline number kya hai', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'complaint kaha kare', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'दवाई का ऑर्डर कैसे करें', lang: 'hi', topic: 'medicine' },
  { q: 'medicine kitne ka delivery', lang: 'hi-Latn', topic: 'medicine' },
  { q: 'मेरा सामान कहां पहुंचा', lang: 'hi', topic: 'order_tracking' },
  { q: 'parcel kahan pahuncha', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'ऑर्डर रद्द करना है', lang: 'hi', topic: 'cancel' },
  { q: 'order cancel nahi ho raha', lang: 'hi-Latn', topic: 'cancel' },
  { q: 'saman wapas karna hai', lang: 'hi-Latn', topic: 'returns' },
  { q: 'रिफंड कब तक आएगा', lang: 'hi', topic: 'returns' },
  { q: 'dukan kab khulti hai', lang: 'hi-Latn', topic: 'timings' },
  { q: 'shop band kab hoti hai', lang: 'hi-Latn', topic: 'timings' },
  { q: 'delivery kitni jaldi hogi', lang: 'hi-Latn', topic: 'delivery_time' },
  { q: 'सामान कितनी देर में आएगा', lang: 'hi', topic: 'delivery_time' },
  { q: 'minimum kitne ka order hai', lang: 'hi-Latn', topic: 'minimum_order' },
  { q: 'wallet balance kitna hai', lang: 'hi-Latn', topic: 'wallet_zcoin' },
  { q: 'zcoin kaise use kare', lang: 'hi-Latn', topic: 'wallet_zcoin' },
  { q: 'coupon code nahi chal raha', lang: 'hi-Latn', topic: 'coupon' },
  { q: 'पैसे कट गए ऑर्डर फेल', lang: 'hi', topic: 'payment_failure' },
  { q: 'payment pending dikha raha hai', lang: 'hi-Latn', topic: 'payment_failure' },
  { q: 'aata kitne ka hai', lang: 'hi-Latn', topic: 'none' },
  { q: 'sugar free biscuits hai', lang: 'hi-Latn', topic: 'none' },
  { q: 'ok done', lang: 'en', topic: 'none' },
  { q: 'tumhara naam kya hai', lang: 'hi-Latn', topic: 'none' },
  // ── ReUse: selling, renting, paying, staying safe ─────────────────────────
  { q: 'saman bechna hai', lang: 'hi-Latn', topic: 'reuse_sell' },
  { q: 'purana saman bechna hai', lang: 'hi-Latn', topic: 'reuse_sell' },
  { q: 'second hand saman bechna hai', lang: 'hi-Latn', topic: 'reuse_sell' },
  { q: 'सामान बेचना है', lang: 'hi', topic: 'reuse_sell' },
  { q: 'saman kiraye par chahiye', lang: 'hi-Latn', topic: 'reuse_rent' },
  { q: 'kiraye par saman mil jayega', lang: 'hi-Latn', topic: 'reuse_rent' },
  { q: 'सामान किराये पर चाहिए', lang: 'hi', topic: 'reuse_rent' },
  { q: 'bechne ke paise kaise milenge', lang: 'hi-Latn', topic: 'reuse_payment' },
  { q: 'saman bechne ka paisa kab milega', lang: 'hi-Latn', topic: 'reuse_payment' },
  { q: 'बेचने के पैसे कैसे मिलेंगे', lang: 'hi', topic: 'reuse_payment' },
  { q: 'reuse me dhokha ho gaya to', lang: 'hi-Latn', topic: 'reuse_safety' },
  { q: 'saman check kar sakta hoon', lang: 'hi-Latn', topic: 'reuse_safety' },
  { q: 'सेकंड हैंड में धोखा', lang: 'hi', topic: 'reuse_safety' },
  // ── Food: which kitchen, how to order ─────────────────────────────────────
  { q: 'khana order kaise kare', lang: 'hi-Latn', topic: 'food_menu' },
  { q: 'khana milega kya', lang: 'hi-Latn', topic: 'food_menu' },
  { q: 'खाना मंगवाना है', lang: 'hi', topic: 'food_menu' },
  // ── List → cart: the shipped one-tap path ─────────────────────────────────
  { q: 'list se cart kaise banaye', lang: 'hi-Latn', topic: 'list_cart' },
  { q: 'list se order kaise kare', lang: 'hi-Latn', topic: 'list_cart' },
  { q: 'लिस्ट से कार्ट बनाओ', lang: 'hi', topic: 'list_cart' },
  // ── property (the third vertical; same cheap-path promise as the other two) ──
  { q: 'ghar kiraye par chahiye', lang: 'hi-Latn', topic: 'property_rent' },
  { q: 'kiraye ka ghar dhoondhna hai', lang: 'hi-Latn', topic: 'property_rent' },
  { q: 'flat rent par chahiye makrana me', lang: 'hi-Latn', topic: 'property_rent' },
  { q: 'किराये का घर चाहिए', lang: 'hi', topic: 'property_rent' },
  { q: 'मकान किराये पर चाहिए', lang: 'hi', topic: 'property_rent' },
  { q: 'kirayanama banwana hai', lang: 'hi-Latn', topic: 'property_services' },
  { q: 'rent agreement banwana hai', lang: 'hi-Latn', topic: 'property_services' },
  { q: 'registry karwana hai kisse', lang: 'hi-Latn', topic: 'property_services' },
  { q: 'किरायानामा चाहिए', lang: 'hi', topic: 'property_services' },
  { q: 'स्टांप पेपर चाहिए', lang: 'hi', topic: 'property_services' },
  { q: 'ghar ka deposit kitna hota hai', lang: 'hi-Latn', topic: 'property_money' },
  { q: 'brokerage kitna lagega ghar par', lang: 'hi-Latn', topic: 'property_money' },
  { q: 'किराये का एडवांस कितना', lang: 'hi', topic: 'property_money' },
  { q: 'घर का टोकन देना है', lang: 'hi', topic: 'property_money' },
  // ── Parchi, Move, Pros/Laundry, Pro, Referral, Request-It, Partner, Privacy ──
  { q: 'parchi se order kaise kare', lang: 'hi-Latn', topic: 'parchi_order' },
  { q: 'पर्ची से ऑर्डर कैसे करें', lang: 'hi', topic: 'parchi_order' },
  { q: 'auto book kaise kare', lang: 'hi-Latn', topic: 'zaff_move' },
  { q: 'parcel bhejna hai makrana me', lang: 'hi-Latn', topic: 'zaff_move' },
  { q: 'electrician chahiye ghar pe', lang: 'hi-Latn', topic: 'zaff_pros_laundry' },
  { q: 'laundry kaise book kare', lang: 'hi-Latn', topic: 'zaff_pros_laundry' },
  { q: 'zaff pro membership kya hai', lang: 'hi-Latn', topic: 'zaff_pro' },
  { q: 'refer and earn kaise kare', lang: 'hi-Latn', topic: 'referral_invite' },
  { q: 'item nahi mil raha app me', lang: 'hi-Latn', topic: 'request_it' },
  { q: 'dukaan kaise jode app me', lang: 'hi-Latn', topic: 'partner_onboarding' },
  { q: 'delivery job ke liye rider banna hai', lang: 'hi-Latn', topic: 'partner_onboarding' },
  { q: 'account delete kaise kare', lang: 'hi-Latn', topic: 'account_privacy' },
  // ── Phase 1 master FAQ additions (only verified app facts) ───────────────
  { q: 'what is zaff-it', lang: 'en', topic: 'about_zaffit' },
  { q: 'zaff-it kya hai', lang: 'hi-Latn', topic: 'about_zaffit' },
  { q: 'zaff-it indian app hai kya', lang: 'hi-Latn', topic: 'about_zaffit' },
  { q: 'ज़ाफ-इट क्या है', lang: 'hi', topic: 'about_zaffit' },
  { q: 'will zaff-it replace local shops', lang: 'en', topic: 'local_shops' },
  { q: 'zaff-it se dukaan band ho jayegi kya', lang: 'hi-Latn', topic: 'local_shops' },
  { q: 'what is zaff fresh', lang: 'en', topic: 'zaff_fresh' },
  { q: 'zaff fresh kya hai', lang: 'hi-Latn', topic: 'zaff_fresh' },
  { q: 'plumber chahiye', lang: 'hi-Latn', topic: 'zaff_pros_laundry' },
  { q: 'book local services kaise kare', lang: 'hi-Latn', topic: 'local_services' },
  { q: 'are prices fixed', lang: 'en', topic: 'price_fixed' },
  { q: 'daam fixed hote hain kya', lang: 'hi-Latn', topic: 'price_fixed' },
  { q: 'zaff-it vs blinkit', lang: 'hi-Latn', topic: 'competitor_compare' },
  { q: 'difference between zaff-it and zepto', lang: 'en', topic: 'competitor_compare' },
  { q: 'product nahi mila to kya kare', lang: 'hi-Latn', topic: 'request_it' },
  { q: 'can i request a product', lang: 'en', topic: 'request_it' },
  { q: 'mera data safe hai kya', lang: 'hi-Latn', topic: 'account_privacy' },
  { q: 'privacy policy kahan hai', lang: 'hi-Latn', topic: 'account_privacy' },
  { q: 'do you remember my preferences', lang: 'en', topic: 'memory' },
  { q: 'tumhari memory me kya hai', lang: 'hi-Latn', topic: 'memory' },
  { q: 'order late ho gaya', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'galat saman aaya hai', lang: 'hi-Latn', topic: 'returns' },
  { q: 'prescription chahiye dawai ke liye', lang: 'hi-Latn', topic: 'medicine' },
  { q: 'human se baat karni hai', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'feedback dena hai', lang: 'hi-Latn', topic: 'contact_support' },
];

/**
 * The held-out set: written *after* the dev set's misses were fixed, and never
 * used to tune the matcher.
 *
 * This is the honest half of the measurement. `FAQ_CORPUS` is the dev set: its
 * phrasings are the ones the matcher was improved against, so its 100% says "the
 * misses I saw are fixed", not "the matcher is right". The first holdout scored
 * **64.4%** (29/45) before any of its lines were touched — that is the number a
 * customer would have got — and its gaps were then fixed and moved into the dev
 * set. These lines are fresh: typos, voice-to-text, "cash le lo delivery pe",
 * product searches that must *not* be answered from copy.
 *
 * **Do not tune the matcher against this list.** When a line here misses, either
 * it is a genuine gap worth fixing (fix it, then *move the line into the dev
 * set* so the fix is pinned) or it is a question no canned answer should take
 * (change the expectation, with a note). The floor in the test only ever moves
 * up.
 */
export const FAQ_CORPUS_HOLDOUT: FaqCorpusCase[] = [
  // typos and voice-to-text, the way a phone actually transcribes Hinglish
  { q: 'delivary charge kitna hai', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'delivery ka charge bata do', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'kitna dena padega delivery ke liye', lang: 'hi-Latn', topic: 'delivery_fee' },
  { q: 'डिलीवरी का कितना देना होगा', lang: 'hi', topic: 'delivery_fee' },
  { q: 'delivery free hai ya paisa lagega', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'kitne ka order free delivery ke liye', lang: 'hi-Latn', topic: 'free_delivery' },
  { q: 'cod available hai kya', lang: 'hi-Latn', topic: 'cod' },
  { q: 'cash le lo delivery pe', lang: 'hi-Latn', topic: 'cod' },
  { q: 'upi chalega', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'rupay card se payment', lang: 'hi-Latn', topic: 'payment_methods' },
  { q: 'kya aap mere ghar tak deliver karte hai', lang: 'hi-Latn', topic: 'service_area' },
  { q: 'makrana me hi deliver karte ho na', lang: 'hi-Latn', topic: 'service_area' },
  { q: 'order kaise lagau', lang: 'hi-Latn', topic: 'how_to_order' },
  { q: 'bina login ke order kar sakte hai kya', lang: 'hi-Latn', topic: 'guest_mode' },
  { q: 'support ka number chahiye', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'sikayat karni hai', lang: 'hi-Latn', topic: 'contact_support' },
  { q: 'dawa ghar pe milegi kya', lang: 'hi-Latn', topic: 'medicine' },
  { q: 'medicine ka delivery charge kitna hai', lang: 'hi-Latn', topic: 'medicine' },
  { q: 'mera order kaha pahucha', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'mera order kab tak aayega', lang: 'hi-Latn', topic: 'order_tracking' },
  { q: 'order radd karna hai', lang: 'hi-Latn', topic: 'cancel' },
  { q: 'return ka process kya hai', lang: 'hi-Latn', topic: 'returns' },
  { q: 'paise kab tak wapas milenge', lang: 'hi-Latn', topic: 'returns' },
  { q: 'dukan ka time kya hai', lang: 'hi-Latn', topic: 'timings' },
  { q: 'kitne baje tak open rehte ho', lang: 'hi-Latn', topic: 'timings' },
  { q: 'kitni der me pahunch jayega', lang: 'hi-Latn', topic: 'delivery_time' },
  { q: 'minimum order value kitni hai', lang: 'hi-Latn', topic: 'minimum_order' },
  { q: 'mera wallet me kitne z coins hai', lang: 'hi-Latn', topic: 'wallet_zcoin' },
  { q: 'discount code apply nahi ho raha', lang: 'hi-Latn', topic: 'coupon' },
  { q: 'transaction fail ho gaya paisa cut gaya', lang: 'hi-Latn', topic: 'payment_failure' },
  // negatives: product search and small talk, which must stay out of the copy
  { q: 'bread hai kya', lang: 'hi-Latn', topic: 'none' },
  { q: '1 kg chawal ka rate batao', lang: 'hi-Latn', topic: 'none' },
  { q: 'hello', lang: 'en', topic: 'none' },
  { q: 'hmm', lang: 'hi-Latn', topic: 'none' },
  { q: 'kaun ho tum', lang: 'hi-Latn', topic: 'none' },
];

/** What the matcher did with one case. */
export interface FaqCorpusOutcome {
  case: FaqCorpusCase;
  /** The topic the matcher reached, or `none`. */
  got: CorpusExpectation;
  verdict: 'routed' | 'missed' | 'misrouted';
}

export interface FaqCorpusScore {
  total: number;
  routed: number;
  /** `routed / total`, 0–1. The number the founder asked for. */
  rate: number;
  outcomes: FaqCorpusOutcome[];
  missed: FaqCorpusCase[];
  misrouted: FaqCorpusOutcome[];
  byTopic: Record<string, { total: number; routed: number }>;
}

/**
 * Run the corpus through the real matcher.
 *
 * `needs_data` cases count as routed when the *live* topic is recognised: those
 * questions never reach a model either, they reach a tool
 * (`_shared/directAnswers.ts`). Static cases count only when `matchFaq` returns
 * the right entry — a `needs_data` hint is not an answer and must not be served
 * as one.
 */
export function scoreFaqCorpus(
  matchFaq: (question: string, language: FaqLanguage) => { entry: { topic: FaqTopic } } | null,
  matchLiveTopic: (question: string) => FaqTopic | null,
  cases: FaqCorpusCase[] = FAQ_CORPUS,
): FaqCorpusScore {
  const outcomes: FaqCorpusOutcome[] = cases.map((c) => {
    const staticHit = matchFaq(c.q, c.lang)?.entry.topic ?? null;
    const liveHit = matchLiveTopic(c.q);
    const got: CorpusExpectation = staticHit ?? liveHit ?? 'none';
    const verdict = got === c.topic ? 'routed' : got === 'none' ? 'missed' : 'misrouted';
    return { case: c, got, verdict };
  });

  const byTopic: Record<string, { total: number; routed: number }> = {};
  for (const o of outcomes) {
    const row = (byTopic[o.case.topic] ??= { total: 0, routed: 0 });
    row.total += 1;
    if (o.verdict === 'routed') row.routed += 1;
  }

  const routed = outcomes.filter((o) => o.verdict === 'routed').length;
  return {
    total: outcomes.length,
    routed,
    rate: routed / outcomes.length,
    outcomes,
    missed: outcomes.filter((o) => o.verdict === 'missed').map((o) => o.case),
    misrouted: outcomes.filter((o) => o.verdict === 'misrouted'),
    byTopic,
  };
}
