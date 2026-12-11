import type { AppLanguage, UiTranslation } from '../types';
import { UI_TEXT_EXTRA } from './extra';
import { UI_TEXT_CUSTOMER } from './customer';
import { UI_TEXT_OPS } from './ops';
import { UI_TEXT_APP_CUSTOMER } from './app-customer';
import { UI_TEXT_APP_FLOWS } from './app-flows';
import { UI_TEXT_APP_OPS } from './app-ops';
import { UI_TEXT_APP_HERO } from './app-home-hero';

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

const CATALOG: Record<string, UiTranslation> = {
  ...UI_TEXT,
  ...UI_TEXT_EXTRA,
  ...UI_TEXT_CUSTOMER,
  ...UI_TEXT_OPS,
  ...UI_TEXT_APP_CUSTOMER,
  ...UI_TEXT_APP_FLOWS,
  ...UI_TEXT_APP_OPS,
  ...UI_TEXT_APP_HERO,
};

const normalise = (value: string): string => value.replace(/\s+/g, ' ').trim();

/**
 * Sentence templates.
 *
 * A screen that glues a number to words ("42 min prep · min ₹49", "3 item(s) • …")
 * never matches the catalog, because the rendered string is different every time.
 * These are the same sentences with the changing parts named, so the words around
 * the number are still translated and the number stays the number.
 */
const TEMPLATES: Record<string, UiTranslation> = {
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
};

/** Fill a translated template; unknown templates fall back to the English words. */
export function translateTemplate(
  source: string,
  language: AppLanguage,
  vars: Record<string, string | number>,
): string {
  const fill = (value: string) =>
    value.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
  // English is the source language: fill the template and stop. Falling through
  // to the Hinglish column rendered "30 min" on an English screen.
  if (language === 'en') return fill(source);
  const entry = TEMPLATES[normalise(source)];
  const value = !entry
    ? null
    : language === 'hi'
      ? entry.hi
      : language === 'mwr'
        ? (entry.mwr ?? entry.hi)
        : entry['hi-Latn'];
  return fill(value ?? source);
}

/** Translate a UI source string; unknown strings stay in English. */
export function translateText(text: string, language: AppLanguage): string {
  if (language === 'en') return text;
  const key = normalise(text);
  const entry = CATALOG[key];
  if (!entry) return text;
  const value =
    language === 'hi' ? entry.hi : language === 'mwr' ? (entry.mwr ?? entry.hi) : entry['hi-Latn'];
  return value ?? text;
}
