/**
 * The translator-facing phrase data — deliberately NOT in the app bundle.
 *
 * ## What this file is
 *
 * Every translated string the app has, as source-English → `{ hi, hi-Latn, mwr }`.
 * It is the file a translator edits, and it is the file `npm run i18n:check`
 * reads. What it is *not* is something the app imports: splitting this data by
 * language is what `scripts/gen-phrase-bundles.mjs` does, and the app loads one
 * language's half of it on demand (`phrases/index.ts`).
 *
 * ## Why the data moved out of `index.ts`
 *
 * `index.ts` used to import all of this and build the same tables at module
 * scope, which put ~320 KB of Hindi, Marwari and Hinglish copy in the entry chunk
 * for every visitor — three languages a session never uses. See
 * `docs/PERFORMANCE.md` §5.
 *
 * ## The rule for this file
 *
 * Data only: no imports other than the type, no logic, no runtime consumers. If
 * something needs to *use* these strings at runtime it belongs in `index.ts` and
 * must read them from a generated bundle, not from here.
 */
import type { UiTranslation } from '../types';
import { UI_TEXT_APP_CUSTOMER } from './app-customer';
import { UI_TEXT_APP_FLOWS } from './app-flows';
import { UI_TEXT_APP_HERO } from './app-home-hero';
import { UI_TEXT_APP_OPS } from './app-ops';
import { UI_TEXT_CUSTOMER } from './customer';
import { UI_TEXT_EXTRA } from './extra';
import { UI_TEXT_OPS } from './ops';

/**
 * Source-text catalog.
 *
 * The UI is written in professional English. Rather than move every string
 * through JSX by hand, the localized Text/TextInput components look the exact
 * English source up here and render the active language. Anything without an
 * entry falls back to the English source, so a missing translation can never
 * break a screen.
 *
 * Rules for entries:
 *  - Only multi-word phrases or distinctive labels (never bare words such as
 *    "Store"), so user data like a product name is never rewritten.
 *  - Hindi is standard, polite written Hindi; Hinglish is everyday Indian
 *    English in Roman script. Both keep a professional, app-grade tone.
 */
export type { UiTranslation } from '../types';

export const UI_TEXT: Record<string, UiTranslation> = {
  // ── Common actions & states ────────────────────────────────────────────────
  'Try again': { hi: 'फिर कोशिश करें', 'hi-Latn': 'Phir koshish karein', mwr: 'फिर कोशिश करो' },
  Cancel: { hi: 'रद्द करें', 'hi-Latn': 'Cancel karein', mwr: 'रद्द करो' },
  Retry: { hi: 'फिर कोशिश करें', 'hi-Latn': 'Phir try karein', mwr: 'फिर कोशिश करो' },
  Clear: { hi: 'साफ़ करें', 'hi-Latn': 'Saaf karein', mwr: 'साफ़ करो' },
  Select: { hi: 'चुनें', 'hi-Latn': 'Chunein', mwr: 'चुणो' },
  Apply: { hi: 'लागू करें', 'hi-Latn': 'Lagayein', mwr: 'लागू करो' },
  'Saving…': { hi: 'सेव हो रहा है…', 'hi-Latn': 'Save ho raha…', mwr: 'सूंव हो रहा है…' },
  'Verifying…': { hi: 'सत्यापित हो रहा है…', 'hi-Latn': 'Verify ho raha hai…', mwr: 'जाँच हो रही है…' },
  'Loading zones…': {
    hi: 'ज़ोन लोड हो रहे हैं…',
    'hi-Latn': 'Zones load ho rahe hain…',
    mwr: 'ज़ोन लोड हो रहे है…',
  },
  Approved: { hi: 'स्वीकृत', 'hi-Latn': 'Manzoor', mwr: 'मंजूर' },
  Rejected: { hi: 'अस्वीकृत', 'hi-Latn': 'Namaanzoor', mwr: 'नामंजूर' },
  Pending: { hi: 'लंबित', 'hi-Latn': 'Baaki', mwr: 'बाकी' },
  Verified: { hi: 'सत्यापित', 'hi-Latn': 'Verified', mwr: 'जाँचो हुयो' },
  Delivered: { hi: 'डिलीवर हुआ', 'hi-Latn': 'Pahunch gaya', mwr: 'डिलीवर हुयो' },
  Cancelled: { hi: 'रद्द', 'hi-Latn': 'Cancel hua', mwr: 'रद्द' },
  'In Stock': { hi: 'स्टॉक में उपलब्ध', 'hi-Latn': 'Stock me hai', mwr: 'स्टॉक में मौजूद' },
  'Out of Stock': { hi: 'स्टॉक में नहीं', 'hi-Latn': 'Stock khatam', mwr: 'स्टॉक में कोनी' },
  'Stock khatam': { hi: 'स्टॉक खत्म', 'hi-Latn': 'Stock khatam', mwr: 'स्टॉक खत्म' },

  // ── Errors & empty states ─────────────────────────────────────────────────
  'Something went wrong. Please try again.': {
    hi: 'कुछ गड़बड़ हो गई। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Kuch problem aa gayi. Dobara try karein.',
    mwr: 'कुछ गड़बड़ हो गई। कृपया फिर कोशिश करो।',
  },
  'Network error. Please try again.': {
    hi: 'नेटवर्क में दिक्कत है। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Network issue hai. Dobara try karein.',
    mwr: 'नेटवर्क में दिक्कत है। कृपया फिर कोशिश करो।',
  },
  'Network issue. Please try again.': {
    hi: 'नेटवर्क में दिक्कत है। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Network issue hai. Dobara try karein.',
    mwr: 'नेटवर्क में दिक्कत है। कृपया फिर कोशिश करो।',
  },
  'Could not load. Please retry.': {
    hi: 'लोड नहीं हो सका। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Load nahi hua. Dobara try karein.',
    mwr: 'लोड कोनी हो सरो। कृपया फिर कोशिश करो।',
  },
  'Load failed — tap to retry': {
    hi: 'लोड नहीं हुआ — फिर कोशिश करने के लिए टैप करें',
    'hi-Latn': 'Load nahi hua — retry ke liye tap karein',
    mwr: 'लोड कोनी हुयो — फिर कोशिश करने रा खातर टैप करो',
  },
  /*
   * The one offline sentence, so it translates wherever it is rendered. The
   * wording is owned by `core/errors/userFacingErrors.ts`; this entry exists
   * because the localized <Text> looks source strings up by exact match, and
   * three languages of "backend unavailable" were the old form.
   */
  'We could not reach Zaff-It. Check your connection and try again.': {
    hi: 'Zaff-It से संपर्क नहीं हुआ। कनेक्शन जाँचें और फिर कोशिश करें।',
    'hi-Latn': 'Zaff-It se contact nahi hua. Connection jaancho aur phir try karo.',
    mwr: 'Zaff-It सूं संपर्क कोनी हुयो। कनेक्शन जाँचो अर फिर कोशिश करो।',
  },
  'Could not load your identity': {
    hi: 'आपकी पहचान लोड नहीं हो सकी',
    'hi-Latn': 'Aapki identity load nahi hui',
    mwr: 'थारी पहचान लोड कोनी हो सरी',
  },

  // ── Home & discovery ──────────────────────────────────────────────────────
  'Your cart is empty': {
    hi: 'आपका कार्ट खाली है',
    'hi-Latn': 'Aapka cart khali hai',
    mwr: 'थारो रोर्ट खाली है',
  },
  'We are coming to your area soon': {
    hi: 'हम जल्द आपके क्षेत्र में आ रहे हैं',
    'hi-Latn': 'Hum jald aapke area me aa rahe hain',
    mwr: 'म्हां जल्द थारा क्षेत्र में आ रहे है',
  },
  'From milk to marble — everything from Makrana stores in 25–30 minutes. Ask Zaffy for anything.':
    {
      hi: 'दूध से मार्बल तक — मकराना की दुकानों से सब कुछ 25–30 मिनट में। कुछ भी चाहिए तो Zaffy से पूछें।',
      'hi-Latn':
        'Doodh se marble tak — Makrana ki dukano se sab kuch 25–30 minute me. Kuch bhi chahiye to Zaffy se poochein.',
      mwr: 'दूध सूं मार्बल तांई — मकराना री दुरोनों सूं सब कुछ 25–30 मिनट में। कुछ भी चाहिए तो Zaffy सूं पूछें।',
    },
  'Check the spelling, or try one of these popular items — Zaffy also understands close matches.': {
    hi: 'स्पेलिंग जाँचें या इन लोकप्रिय आइटम में से कोई चुनें — Zaffy करीबी नाम भी समझ लेता है।',
    'hi-Latn':
      'Spelling check karein ya in popular items me se chunein — Zaffy paas ke naam bhi samajh leta hai.',
    mwr: 'स्पेलिंग जाँचें या इन लोकप्रिय आइटम में सूं कोई चुनें — Zaffy करीबी नाम भी समझ लेता है।',
  },
  'Stores near you': {
    hi: 'आस-पास की दुकानें',
    'hi-Latn': 'Aas-paas ki dukanein',
    mwr: 'आस-पास री दुरोनें',
  },
  'Browse categories': { hi: 'श्रेणियाँ देखें', 'hi-Latn': 'Categories dekhein', mwr: 'श्रेणी देखो' },
  'Browse stores': { hi: 'दुकानें देखें', 'hi-Latn': 'Dukanein dekhein', mwr: 'दुरोनें देखें' },
  'Recent searches': { hi: 'हाल की खोज', 'hi-Latn': 'Pichhli khojein', mwr: 'हाल री खोज' },
  'Delivery in 25–30 min in Makrana': {
    hi: 'मकराना में 25–30 मिनट में डिलीवरी',
    'hi-Latn': 'Makrana me 25–30 min me delivery',
    mwr: 'मकराना में 25–30 मिनट में डिलीवरी',
  },
  'Delivering to': { hi: 'डिलीवरी पता', 'hi-Latn': 'Deliver to', mwr: 'डिलीवरी पतो' },
  'FREE delivery unlocked!': {
    hi: 'मुफ़्त डिलीवरी अनलॉक हो गई!',
    'hi-Latn': 'Free delivery unlock ho gayi!',
    mwr: 'मुफ़्त डिलीवरी खुल गई!',
  },
  'Main Zaffy hoon!': { hi: 'मैं Zaffy हूँ', 'hi-Latn': 'Main Zaffy hoon', mwr: 'मैं Zaffy हूँ!' },

  // ── Cart, checkout & orders ───────────────────────────────────────────────
  Basket: { hi: 'कार्ट', 'hi-Latn': 'Cart', mwr: 'रोर्ट' },
  'Items from another store': {
    hi: 'दूसरी दुकान का सामान',
    'hi-Latn': 'Dusri dukan ka saman',
    mwr: 'दूसरी दुरोन रो सामान',
  },
  Replace: { hi: 'बदलें', 'hi-Latn': 'Badlein', mwr: 'बदलो' },
  'Cash on Delivery': { hi: 'कैश ऑन डिलीवरी', 'hi-Latn': 'Delivery par cash', mwr: 'डिलीवरी पर कैश' },
  'Prepaid · Online': { hi: 'प्रीपेड · ऑनलाइन', 'hi-Latn': 'Prepaid · Online', mwr: 'प्रीपेड · ऑनलैन' },
  'Opening secure payment…': {
    hi: 'सुरक्षित भुगतान खुल रहा है…',
    'hi-Latn': 'Secure payment khul raha hai…',
    mwr: 'सुरक्षित भुगतान खुल रयो है…',
  },
  'Order Placed! 🎉': { hi: 'ऑर्डर मिल गया', 'hi-Latn': 'Order place ho gaya', mwr: 'ऑर्डर मिल गयो' },
  'Invoice No': { hi: 'बिल नंबर', 'hi-Latn': 'Invoice no.', mwr: 'बिल नंबर' },
  'Order Date': { hi: 'ऑर्डर की तारीख', 'hi-Latn': 'Order date', mwr: 'ऑर्डर री तारीख' },
  Payment: { hi: 'भुगतान', 'hi-Latn': 'Payment', mwr: 'भुगतान' },
  Subtotal: { hi: 'सामान का कुल', 'hi-Latn': 'Saaman ka total', mwr: 'सामान रो कुल' },
  'Delivery Fee': { hi: 'डिलीवरी शुल्क', 'hi-Latn': 'Delivery fee', mwr: 'डिलीवरी रो खर्चो' },
  'Handling Fee': { hi: 'हैंडलिंग शुल्क', 'hi-Latn': 'Handling fee', mwr: 'हैडलिंग शुल्क' },
  'Promo Discount': { hi: 'छूट', 'hi-Latn': 'Discount', mwr: 'छूट' },
  'Free cancel': { hi: 'मुफ़्त रद्द', 'hi-Latn': 'Muft cancel', mwr: 'मुफ़्त रद्द' },
  'Rate Your Delivery Hero': {
    hi: 'अपने डिलीवरी पार्टनर को रेट करें',
    'hi-Latn': 'Apne delivery partner ko rate karein',
    mwr: 'अपने डिलीवरी पार्टनर को रेट करो',
  },

  // ── Services & extras ────────────────────────────────────────────────────
  'Medicine Delivery': { hi: 'दवा डिलीवरी', 'hi-Latn': 'Medicine delivery', mwr: 'दवाई डिलीवरी' },
  'Laundry Pickup': { hi: 'लॉन्ड्री पिकअप', 'hi-Latn': 'Laundry pickup', mwr: 'लॉन्ड्री पिकअप' },
  'Home Services': { hi: 'घर की सेवाएँ', 'hi-Latn': 'Home services', mwr: 'घर री सूंवाएँ' },
  'Quotes from verified professionals': {
    hi: 'सत्यापित पेशेवरों से कोटेशन',
    'hi-Latn': 'Verified professionals se quotes',
    mwr: 'सत्यापित पेशेवरों सूं कोटेशन',
  },
  'Send quote': { hi: 'कोटेशन भेजें', 'hi-Latn': 'Quote bhejein', mwr: 'कोटेशन भेजो' },
  Cleaning: { hi: 'सफ़ाई', 'hi-Latn': 'Safai', mwr: 'सफाई' },
  Tuition: { hi: 'ट्यूशन', 'hi-Latn': 'Tuition', mwr: 'ट्यूशन' },
  Beauty: { hi: 'ब्यूटी', 'hi-Latn': 'Beauty', mwr: 'ब्यूटी' },
  Orders: { hi: 'ऑर्डर', 'hi-Latn': 'Orders', mwr: 'ऑर्डर' },
  Services: { hi: 'सेवाएँ', 'hi-Latn': 'Sevayein', mwr: 'सूंवाएँ' },
  Wallet: { hi: 'वॉलेट', 'hi-Latn': 'Wallet', mwr: 'वॉलेट' },
  Notifications: { hi: 'सूचनाएँ', 'hi-Latn': 'Soochnayein', mwr: 'सूचना' },

  // ── Merchant ─────────────────────────────────────────────────────────────
  Inventory: { hi: 'इन्वेंटरी', 'hi-Latn': 'Stock', mwr: 'इन्वेंटरी' },
  Catalog: { hi: 'कैटलॉग', 'hi-Latn': 'Catalogue', mwr: 'कैटलॉग' },
  Approvals: { hi: 'स्वीकृतियाँ', 'hi-Latn': 'Manzooriyan', mwr: 'मंजूरी' },
  Merchants: { hi: 'व्यापारी', 'hi-Latn': 'Dukaanein', mwr: 'धंधा' },
  'COD Vault': { hi: 'COD वॉल्ट', 'hi-Latn': 'COD vault', mwr: 'COD वॉल्ट' },
  'Zaff Ads': { hi: 'Zaff विज्ञापन', 'hi-Latn': 'Zaff Ads', mwr: 'Zaff विज्ञापन' },
  'Deactivate ZaffID': {
    hi: 'ZaffID निष्क्रिय करें',
    'hi-Latn': 'ZaffID deactivate karein',
    mwr: 'ZaffID निष्क्रिय करो',
  },
  'Reactivate ZaffID': {
    hi: 'ZaffID फिर चालू करें',
    'hi-Latn': 'ZaffID reactivate karein',
    mwr: 'ZaffID फिर चालू करो',
  },
};

export const PHRASE_CATALOG: Record<string, UiTranslation> = {
  ...UI_TEXT,
  ...UI_TEXT_EXTRA,
  ...UI_TEXT_CUSTOMER,
  ...UI_TEXT_OPS,
  ...UI_TEXT_APP_CUSTOMER,
  ...UI_TEXT_APP_FLOWS,
  ...UI_TEXT_APP_OPS,
  ...UI_TEXT_APP_HERO,
  /* The service-card status chip (ComingSoonCard). It printed LIVE / COMING SOON
     in every language, including Hindi, where the card sits under a Hindi heading.
     They belong here and not in TEMPLATES: a template needs a placeholder. */
  LIVE: { hi: 'लाइव', 'hi-Latn': 'Chalu', mwr: 'चालू' },
  'COMING SOON': { hi: 'जल्द आ रहा है', 'hi-Latn': 'Jald aa raha hai', mwr: 'जल्दी आ रहो है' },
};

export const PHRASE_TEMPLATES: Record<string, UiTranslation> = {
  '{prep} min prep · min {min}': {
    hi: '{prep} मिनट में तैयार · न्यूनतम {min}',
    'hi-Latn': '{prep} min me ready · min {min}',
    mwr: '{prep} मिनट में तैयार · घट सूं घट {min}',
  },
  '{count} item(s) • {pay} • {total}': {
    hi: '{count} सामान • {pay} • {total}',
    'hi-Latn': '{count} item • {pay} • {total}',
    mwr: '{count} चीजां • {pay} • {total}',
  },
  'I can help with shopping, order tracking and support — in Hindi, Hinglish or English.': {
    hi: 'मैं खरीदारी, ऑर्डर ट्रैकिंग और सहायता में मदद कर सकता हूँ — हिंदी, हिंग्लिश या अंग्रेज़ी में।',
    'hi-Latn':
      'Main kharidari, order tracking aur support me madad kar sakta hoon — Hindi, Hinglish ya English me.',
    mwr: 'मैं खरीदी, ऑर्डर ट्रैकिंग अर सहायता में मदद कर सकूं — हिंदी, हिंग्लिश या अंग्रेज़ी में।',
  },
  '{x0} — {x1} Z-Coins': {
    hi: '{x0} — {x1} Z-कॉइन',
    'hi-Latn': '{x0} — {x1} Z-Coins',
    mwr: '{x0} — {x1} Z-कॉइन',
  },
  'You save {x0} on delivery': {
    hi: 'डिलीवरी पर {x0} की बचत',
    'hi-Latn': 'Delivery par {x0} bachat',
    mwr: 'डिलीवरी पर {x0} बचत',
  },
  'You saved {amount} on this order': {
    hi: 'इस ऑर्डर पर आपने {amount} बचाए',
    'hi-Latn': 'Is order par aapne {amount} bachaye',
    mwr: 'इण ऑर्डर पर थे {amount} बचाया',
  },
  '{count} neighbours bought this in the last 24h': {
    hi: '24 घंटे में {count} पड़ोसियों ने यह खरीदा',
    'hi-Latn': '24 ghante me {count} padosiyon ne ye kharida',
    mwr: '24 घंटा में {count} पड़ोसी नै यो खरीदियो',
  },
  '{amount} delivery · {window} · rider brings it home': {
    hi: '{amount} डिलीवरी · {window} · राइडर घर पहुँचाता है',
    'hi-Latn': '{amount} delivery · {window} · rider ghar pahunchata hai',
    mwr: '{amount} डिलीवरी · {window} · राइडर घर पहुंचावै',
  },
  'Customers in Makrana will not be able to place new orders while your store is closed. You must still fulfill {count} active orders.':
    {
      hi: 'दुकान बंद रहने पर मकराना में ग्राहक नए ऑर्डर नहीं दे पाएंगे। फिर भी आपको {count} सक्रिय ऑर्डर पूरे करने होंगे।',
      'hi-Latn':
        'Dukaan band rehne par Makrana me customer naye order nahi de paayenge. Fir bhi aapko {count} active orders poore karne honge.',
      mwr: 'दुरोन बंद रेवै तो मकराना में ग्राहक नवा ऑर्डर कोनी दे सकसी। फेर भी थानै {count} चालू ऑर्डर पूरा करणा पड़सी।',
    },
  'Makrana is currently at {count} orders/day (target: 500/day). Are you sure you want to force-enable Dark Store mode early?':
    {
      hi: 'मकराना अभी {count} ऑर्डर/दिन पर है (लक्ष्य: 500/दिन)। क्या आप Dark Store मोड जल्दी ज़बरदस्ती चालू करना चाहते हैं?',
      'hi-Latn':
        'Makrana abhi {count} orders/day par hai (target: 500/day). Kya aap Dark Store mode jaldi force-enable karna chahte hain?',
      mwr: 'मकराना अबै {count} ऑर्डर/दिन पर है (लक्ष्य: 500/दिन)। कांई थे Dark Store मोड जल्दी जबरदस्ती चालू करणो चाहो हो?',
    },
  'aaj · {count} drops': {
    hi: 'आज · {count} ड्रॉप',
    'hi-Latn': 'aaj · {count} drops',
    mwr: 'आज · {count} ड्रॉप',
  },
  'this week': { hi: 'इस हफ़्ते', 'hi-Latn': 'is hafte', mwr: 'इण हफ्तै' },
  '{eta} Min': { hi: '{eta} मिनट', 'hi-Latn': '{eta} min', mwr: '{eta} मिनट' },
  '{eta} Min · {closing}': {
    hi: '{eta} मिनट · {closing}',
    'hi-Latn': '{eta} min · {closing}',
    mwr: '{eta} मिनट · {closing}',
  },
  '{days} d since last': {
    hi: 'पिछली बार से {days} दिन',
    'hi-Latn': 'Pichhli baar se {days} din',
    mwr: 'पाछली बार सूं {days} दिन',
  },
  '"{q}" returned no results': {
    hi: '"{q}" का कोई नतीजा नहीं',
    'hi-Latn': '"{q}" ke koi result nahi',
    mwr: '"{q}" रो कोई नतीजो कोनी',
  },
  '{category} · {count} quote already': {
    hi: '{category} · {count} कोटेशन मिले',
    'hi-Latn': '{category} · {count} quote mile',
    mwr: '{category} · {count} कोटेशन मिल्या',
  },
  'Accept quote {x0}': {
    hi: 'कोटेशन स्वीकार करें {x0}',
    'hi-Latn': 'Quote accept karein {x0}',
    mwr: 'कोटेशन मंजूर करो {x0}',
  },
  'Add one more {x0}': {
    hi: 'एक और {x0} जोड़ें',
    'hi-Latn': 'Ek aur {x0} jodein',
    mwr: 'एक अर {x0} जोड़ो',
  },
  'Add to Basket {x0}': {
    hi: 'बास्केट में जोड़ें {x0}',
    'hi-Latn': 'Basket me jodein {x0}',
    mwr: 'बास्केट में जोड़ो {x0}',
  },
  'Add {x0}': { hi: '{x0} जोड़ें', 'hi-Latn': '{x0} jodein', mwr: '{x0} जोड़ो' },
  'Add {x0} to basket': {
    hi: '{x0} बास्केट में जोड़ें',
    'hi-Latn': '{x0} basket me jodein',
    mwr: '{x0} बास्केट में जोड़ो',
  },
  'Add {x0} to cart': {
    hi: '{x0} कार्ट में जोड़ें',
    'hi-Latn': '{x0} cart me jodein',
    mwr: '{x0} कार्ट में जोड़ो',
  },
  'Approve return for {x0}': {
    hi: '{x0} का रिटर्न स्वीकृत करें',
    'hi-Latn': '{x0} ka return approve karein',
    mwr: '{x0} री वापसी मंजूर करो',
  },
  'Approve {x0}': { hi: '{x0} स्वीकृत करें', 'hi-Latn': '{x0} approve karein', mwr: '{x0} मंजूर करो' },
  'Banner slot {x0}': { hi: 'बैनर स्लॉट {x0}', 'hi-Latn': 'Banner slot {x0}', mwr: 'बैनर स्लॉट {x0}' },
  'Basket: {x0}': { hi: 'बास्केट: {x0}', 'hi-Latn': 'Basket: {x0}', mwr: 'बास्केट: {x0}' },
  'Browse {x0}': { hi: '{x0} देखें', 'hi-Latn': '{x0} dekhein', mwr: '{x0} देखो' },
  'Category {x0}': { hi: 'श्रेणी {x0}', 'hi-Latn': 'Category {x0}', mwr: 'श्रेणी {x0}' },
  'Could not save duty status': {
    hi: 'ड्यूटी स्थिति सेव नहीं हो सकी',
    'hi-Latn': 'Duty status save nahi ho saki',
    mwr: 'ड्यूटी री हालत सूंवाया कोनी हुयी',
  },
  'Credit wallet refund for {x0}': {
    hi: '{x0} का रिफंड वॉलेट में डालें',
    'hi-Latn': '{x0} ka refund wallet me daalein',
    mwr: '{x0} रो रिफंड वॉलेट में घालो',
  },
  'Decrease stock for {x0}': {
    hi: '{x0} का स्टॉक घटाएँ',
    'hi-Latn': '{x0} ka stock ghataayein',
    mwr: '{x0} रो स्टॉक घटाओ',
  },
  'Decrease {x0}': { hi: '{x0} घटाएँ', 'hi-Latn': '{x0} ghataayein', mwr: '{x0} घटाओ' },
  'Edit settings for {x0}': {
    hi: '{x0} की सेटिंग्स बदलें',
    'hi-Latn': '{x0} ki settings badlein',
    mwr: '{x0} री सेटिंग बदलो',
  },
  'Emergency type {x0}': {
    hi: 'इमरजेंसी का प्रकार {x0}',
    'hi-Latn': 'Emergency type {x0}',
    mwr: 'इमरजेंसी रो प्रकार {x0}',
  },
  'Execute Razorpay refund for {x0}': {
    hi: '{x0} के लिए Razorpay रिफंड चलाएँ',
    'hi-Latn': '{x0} ke liye Razorpay refund chalayein',
    mwr: '{x0} तांई Razorpay रिफंड चलावो',
  },
  /* The same action without the gateway's name: the button reads "Refund", the
   * gateway is the platform's business, not the operator's label. */
  'Execute refund for {x0}': {
    hi: '{x0} के लिए रिफंड चलाएँ',
    'hi-Latn': '{x0} ke liye refund chalayein',
    mwr: '{x0} तांई रिफंड चलावो',
  },
  'Filter store {x0}': {
    hi: 'दुकान फ़िल्टर करें {x0}',
    'hi-Latn': 'Store filter karein {x0}',
    mwr: 'दुरोन फ़िल्टर करो {x0}',
  },
  'Filter {x0}': { hi: '{x0} फ़िल्टर करें', 'hi-Latn': '{x0} filter karein', mwr: '{x0} फ़िल्टर करो' },
  'Follow Zaff-It on {x0}': {
    hi: '{x0} पर Zaff-It फॉलो करें',
    'hi-Latn': '{x0} par Zaff-It follow karein',
    mwr: '{x0} पर Zaff-It फॉलो करो',
  },
  'Get help for {x0}': {
    hi: '{x0} के लिए मदद लें',
    'hi-Latn': '{x0} ke liye help lein',
    mwr: '{x0} तांई मदद लो',
  },
  'Increase stock for {x0}': {
    hi: '{x0} का स्टॉक बढ़ाएँ',
    'hi-Latn': '{x0} ka stock badhaayein',
    mwr: '{x0} रो स्टॉक बढ़ावो',
  },
  'Increase {x0}': { hi: '{x0} बढ़ाएँ', 'hi-Latn': '{x0} badhaayein', mwr: '{x0} बढ़ावो' },
  'KYC {x0}': { hi: 'KYC {x0}', 'hi-Latn': 'KYC {x0}', mwr: 'KYC {x0}' },
  'Load more results, {x0} remaining': {
    hi: 'और नतीजे देखें, {x0} बाकी',
    'hi-Latn': 'Aur results dekhein, {x0} baaki',
    mwr: 'अजे नतीजा देखो, {x0} बाकी',
  },
  'No rider was assigned. The order will be cancelled and the full amount refunded to your wallet.':
    {
      hi: 'कोई राइडर तय नहीं हुआ। ऑर्डर रद्द हो जाएगा और पूरी रकम आपके वॉलेट में लौटा दी जाएगी।',
      'hi-Latn':
        'Koi rider assign nahi hua. Order cancel ho jaayega aur poori rakam aapke wallet me wapas aa jaayegi.',
      mwr: 'कोई राइडर मिलियो कोनी। ऑर्डर रद्द हो जासी अर पूरी रकम थारे वॉलेट में लौट आसी।',
    },
  'Open {x0}': { hi: '{x0} खोलें', 'hi-Latn': '{x0} kholein', mwr: '{x0} खोलो' },
  'Open {x0}, {x1}, {x2}': {
    hi: '{x0} खोलें, {x1}, {x2}',
    'hi-Latn': '{x0} kholein, {x1}, {x2}',
    mwr: '{x0} खोलो, {x1}, {x2}',
  },
  'Order again from {x0}': {
    hi: '{x0} से फिर ऑर्डर करें',
    'hi-Latn': '{x0} se phir order karein',
    mwr: '{x0} सूं फिर ऑर्डर करो',
  },
  'Pack size {x0}': { hi: 'पैक साइज़ {x0}', 'hi-Latn': 'Pack size {x0}', mwr: 'पैक साइज़ {x0}' },
  'Pay for campaign {x0}': {
    hi: 'कैंपेन {x0} का भुगतान करें',
    'hi-Latn': 'Campaign {x0} ka payment karein',
    mwr: 'कैंपेन {x0} रो भुगतान करो',
  },
  'Quick run: {x0}': { hi: 'तुरंत रन: {x0}', 'hi-Latn': 'Quick run: {x0}', mwr: 'झटपट रन: {x0}' },
  'Quote on {x0}': { hi: '{x0} पर कोटेशन', 'hi-Latn': '{x0} par quote', mwr: '{x0} पर कोटेशन' },
  'Reduce {x0}': { hi: '{x0} घटाएँ', 'hi-Latn': '{x0} kam karein', mwr: '{x0} घटाओ' },
  'Reject return for {x0}': {
    hi: '{x0} का रिटर्न अस्वीकार करें',
    'hi-Latn': '{x0} ka return reject karein',
    mwr: '{x0} री वापसी नामंजूर करो',
  },
  'Reject {x0}': { hi: '{x0} अस्वीकार करें', 'hi-Latn': '{x0} reject karein', mwr: '{x0} नामंजूर करो' },
  'Rejection reason: {x0}': {
    hi: 'अस्वीकृति का कारण: {x0}',
    'hi-Latn': 'Rejection reason: {x0}',
    mwr: 'नामंजूरी रो कारण: {x0}',
  },
  'Remove {x0}': { hi: '{x0} हटाएँ', 'hi-Latn': '{x0} hataayein', mwr: '{x0} हटाओ' },
  'Reorder {x0}': {
    hi: '{x0} फिर ऑर्डर करें',
    'hi-Latn': '{x0} reorder karein',
    mwr: '{x0} फिर ऑर्डर करो',
  },
  'Request return for {x0}': {
    hi: '{x0} के लिए रिटर्न माँगें',
    'hi-Latn': '{x0} ke liye return maangein',
    mwr: '{x0} तांई वापसी मांगो',
  },
  'Return {x0} for {x1}': {
    hi: '{x1} के लिए {x0} वापस करें',
    'hi-Latn': '{x1} ke liye {x0} return karein',
    mwr: '{x1} तांई {x0} वापस करो',
  },
  'Search {x0}': { hi: '{x0} खोजें', 'hi-Latn': '{x0} khojein', mwr: '{x0} खोजो' },
  'See all {x0}': { hi: 'सभी {x0} देखें', 'hi-Latn': 'Saare {x0} dekhein', mwr: 'सगळा {x0} देखो' },
  'Select {x0}': { hi: '{x0} चुनें', 'hi-Latn': '{x0} chunein', mwr: '{x0} चुणो' },
  'Select {x0} address': {
    hi: '{x0} पता चुनें',
    'hi-Latn': '{x0} address chunein',
    mwr: '{x0} पतो चुणो',
  },
  'Select {x0} format': {
    hi: '{x0} फ़ॉर्मैट चुनें',
    'hi-Latn': '{x0} format chunein',
    mwr: '{x0} फ़ॉर्मैट चुणो',
  },
  'Service {x0}': { hi: 'सेवा {x0}', 'hi-Latn': 'Service {x0}', mwr: 'सेवा {x0}' },
  'Sign in with {x0}': {
    hi: '{x0} से साइन इन करें',
    'hi-Latn': '{x0} se sign in karein',
    mwr: '{x0} सूं साइन इन करो',
  },
  'Sort {x0}': { hi: '{x0} क्रम में लगाएँ', 'hi-Latn': '{x0} se sort karein', mwr: '{x0} क्रम में लगावो' },
  'Sponsored banner: {x0}': {
    hi: 'प्रायोजित बैनर: {x0}',
    'hi-Latn': 'Sponsored banner: {x0}',
    mwr: 'प्रायोजित बैनर: {x0}',
  },
  'Sponsored: {x0}': { hi: 'प्रायोजित: {x0}', 'hi-Latn': 'Sponsored: {x0}', mwr: 'प्रायोजित: {x0}' },
  'Sponsored: {x0}. {x1}': {
    hi: 'प्रायोजित: {x0}. {x1}',
    'hi-Latn': 'Sponsored: {x0}. {x1}',
    mwr: 'प्रायोजित: {x0}. {x1}',
  },
  'Switch to {x0}': { hi: '{x0} पर जाएँ', 'hi-Latn': '{x0} par jaayein', mwr: '{x0} पर जावो' },
  'View basket {x0}': {
    hi: 'बास्केट देखें {x0}',
    'hi-Latn': 'Basket dekhein {x0}',
    mwr: 'बास्केट देखो {x0}',
  },
  'View invoice for {x0}': {
    hi: '{x0} का बिल देखें',
    'hi-Latn': '{x0} ka bill dekhein',
    mwr: '{x0} रो बिल देखो',
  },
  'Wishlist {x0}': {
    hi: '{x0} विशलिस्ट में डालें',
    'hi-Latn': '{x0} wishlist me daalein',
    mwr: '{x0} विशलिस्ट में घालो',
  },
  'You may appear offline to backup dispatch. Restart the app and try again.': {
    hi: 'बैकअप डिस्पैच को आप ऑफ़लाइन दिख सकते हैं। ऐप फिर चालू करके कोशिश करें।',
    'hi-Latn': 'Backup dispatch ko aap offline dikh sakte hain. App restart karke try karein.',
    mwr: 'बैकअप डिस्पैच नै थे ऑफ़लाइन दिको हो। ऐप फिर चालू कर नै कोशिश करो।',
  },
  '{x0} digit {x1}': { hi: '{x0} अंक {x1}', 'hi-Latn': '{x0} digit {x1}', mwr: '{x0} अंक {x1}' },
  '{x0} registered · {x1} stores': {
    hi: '{x0} रजिस्टर्ड · {x1} दुकानें',
    'hi-Latn': '{x0} registered · {x1} dukaanein',
    mwr: '{x0} रजिस्टर · {x1} दुरोणां',
  },
  '{x0} service zones · Makrana & expansion': {
    hi: '{x0} सर्विस ज़ोन · मकराना और विस्तार',
    'hi-Latn': '{x0} service zones · Makrana aur expansion',
    mwr: '{x0} सेवा ज़ोन · मकराना अर फैलाव',
  },
  '{x0} star': { hi: '{x0} स्टार', 'hi-Latn': '{x0} star', mwr: '{x0} स्टार' },
  '{x0}% OFF': { hi: '{x0}% छूट', 'hi-Latn': '{x0}% off', mwr: '{x0}% छूट' },
  '{x0}. {x1}. {x2}. Code {x3}.{x4}': {
    hi: '{x0}। {x1}। {x2}। कोड {x3}।{x4}',
    'hi-Latn': '{x0}. {x1}. {x2}. Code {x3}.{x4}',
    mwr: '{x0}। {x1}। {x2}। कोड {x3}।{x4}',
  },
  '{x0}: {x1}. Tap to change.': {
    hi: '{x0}: {x1}। बदलने के लिए टैप करें।',
    'hi-Latn': '{x0}: {x1}. Badalne ke liye tap karein.',
    mwr: '{x0}: {x1}। बदलण तांई टैप करो।',
  },
  'Free cancel': { hi: 'मुफ़्त रद्द करें', 'hi-Latn': 'Free cancel', mwr: 'फ्री रद्द करो' },
  // ── Rider tracking card (157) ─────────────────────────────────────────────
  'Rider assigned': {
    hi: 'राइडर असाइन हुआ',
    'hi-Latn': 'Rider assign ho gaya',
    mwr: 'राइडर असाइन होगो',
  },
  'Rider is on the way': {
    hi: 'राइडर रास्ते में है',
    'hi-Latn': 'Rider raaste me hai',
    mwr: 'राइडर रस्ता में है',
  },
  '{name} is on the way': {
    hi: '{name} रास्ते में है',
    'hi-Latn': '{name} raaste me hai',
    mwr: '{name} रस्ता में है',
  },
  'Waiting for the first location': {
    hi: 'पहली लोकेशन का इंतज़ार',
    'hi-Latn': 'Pehli location ka intezaar',
    mwr: 'पैली लोकेशन री बाट',
  },
  'Location paused a while ago': {
    hi: 'लोकेशन कुछ देर पहले रुकी',
    'hi-Latn': 'Location kuch der pehle ruki',
    mwr: 'लोकेशन किणी देर पैली रुकी',
  },
  'Updated {seconds}s ago': {
    hi: '{seconds} सेकंड पहले अपडेट',
    'hi-Latn': '{seconds}s pehle update',
    mwr: '{seconds} सेकंड पैली अपडेट',
  },
  Arriving: { hi: 'पहुँच रहे हैं', 'hi-Latn': 'Pahunch rahe hain', mwr: 'पूग रिया' },
  '~{minutes} min': { hi: '~{minutes} मिनट', 'hi-Latn': '~{minutes} min', mwr: '~{minutes} मिनट' },
  '{km} km': { hi: '{km} किमी', 'hi-Latn': '{km} km', mwr: '{km} किमी' },
  'Best sellers today': {
    hi: 'आज के बेस्ट सेलर',
    'hi-Latn': 'Aaj ke best sellers',
    mwr: 'आज रा बेस्ट सेलर',
  },
  'Free pickup + delivery': {
    hi: 'मुफ़्त पिकअप + डिलीवरी',
    'hi-Latn': 'Muft pickup + delivery',
    mwr: 'मुफ़्त पिकअप + डिलीवरी',
  },
  'No active order to track right now.': {
    hi: 'अभी ट्रैक करने के लिए कोई चालू ऑर्डर नहीं है।',
    'hi-Latn': 'Abhi track karne ke liye koi chalu order nahi hai.',
    mwr: 'हाले ट्रैक करबा खातर कोई चालू ऑर्डर कोनी।',
  },
  'No minimum': {
    hi: 'कोई न्यूनतम सीमा नहीं',
    'hi-Latn': 'Koi minimum limit nahi',
    mwr: 'कोई कम सूं कम हद कोनी',
  },
  'Piece-wise billing': {
    hi: 'हर कपड़े के हिसाब से बिल',
    'hi-Latn': 'Piece ke hisaab se billing',
    mwr: 'हर कपड़ा रा हिसाब सूं बिल',
  },
  'Track Live': {
    hi: 'लाइव ट्रैक करें',
    'hi-Latn': 'Live track karein',
    mwr: 'लाइव ट्रैक करो',
  },
  'Track Live {x0}': {
    hi: '{x0} को लाइव ट्रैक करें',
    'hi-Latn': '{x0} ko live track karein',
    mwr: '{x0} नै लाइव ट्रैक करो',
  },
};
