import type { AppLanguage, UiTranslation } from './types';
import { UI_TEXT_EXTRA } from './uiTextExtra';
import { UI_TEXT_CUSTOMER } from './uiTextCustomer';
import { UI_TEXT_OPS } from './uiTextOps';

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
export type { UiTranslation } from './types';

export const UI_TEXT: Record<string, UiTranslation> = {
  // ── Common actions & states ────────────────────────────────────────────────
  'Try again': { hi: 'फिर कोशिश करें', 'hi-Latn': 'Phir koshish karein' },
  'Cancel': { hi: 'रद्द करें', 'hi-Latn': 'Cancel karein' },
  'Retry': { hi: 'फिर कोशिश करें', 'hi-Latn': 'Phir try karein' },
  'Clear': { hi: 'साफ़ करें', 'hi-Latn': 'Saaf karein' },
  'Select': { hi: 'चुनें', 'hi-Latn': 'Chunein' },
  'Apply': { hi: 'लागू करें', 'hi-Latn': 'Lagayein' },
  'Saving…': { hi: 'सेव हो रहा है…', 'hi-Latn': 'Save ho raha…' },
  'Verifying…': { hi: 'सत्यापित हो रहा है…', 'hi-Latn': 'Verify ho raha hai…' },
  'Loading zones…': { hi: 'ज़ोन लोड हो रहे हैं…', 'hi-Latn': 'Zones load ho rahe hain…' },
  'Approved': { hi: 'स्वीकृत', 'hi-Latn': 'Manzoor' },
  'Rejected': { hi: 'अस्वीकृत', 'hi-Latn': 'Namaanzoor' },
  'Pending': { hi: 'लंबित', 'hi-Latn': 'Baaki' },
  'Verified': { hi: 'सत्यापित', 'hi-Latn': 'Verified' },
  'Delivered': { hi: 'डिलीवर हुआ', 'hi-Latn': 'Pahunch gaya' },
  'Cancelled': { hi: 'रद्द', 'hi-Latn': 'Cancel hua' },
  'In Stock': { hi: 'स्टॉक में उपलब्ध', 'hi-Latn': 'Stock me hai' },
  'Out of Stock': { hi: 'स्टॉक में नहीं', 'hi-Latn': 'Stock khatam' },
  'Stock khatam': { hi: 'स्टॉक खत्म', 'hi-Latn': 'Stock khatam' },

  // ── Errors & empty states ─────────────────────────────────────────────────
  'Something went wrong. Please try again.': {
    hi: 'कुछ गड़बड़ हो गई। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Kuch problem aa gayi. Dobara try karein.',
  },
  'Network error. Please try again.': {
    hi: 'नेटवर्क में दिक्कत है। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Network issue hai. Dobara try karein.',
  },
  'Network issue. Please try again.': {
    hi: 'नेटवर्क में दिक्कत है। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Network issue hai. Dobara try karein.',
  },
  'Could not load. Please retry.': {
    hi: 'लोड नहीं हो सका। कृपया फिर कोशिश करें।',
    'hi-Latn': 'Load nahi hua. Dobara try karein.',
  },
  'Load failed — tap to retry': {
    hi: 'लोड नहीं हुआ — फिर कोशिश करने के लिए टैप करें',
    'hi-Latn': 'Load nahi hua — retry ke liye tap karein',
  },
  'Backend unavailable. Please check your internet connection.': {
    hi: 'सर्वर उपलब्ध नहीं है। कृपया इंटरनेट कनेक्शन जाँचें।',
    'hi-Latn': 'Server available nahi hai. Internet check karein.',
  },
  'Could not load your identity': {
    hi: 'आपकी पहचान लोड नहीं हो सकी',
    'hi-Latn': 'Aapki identity load nahi hui',
  },
  'Demo mode — live data will not load': {
    hi: 'डेमो मोड — लाइव डेटा लोड नहीं होगा',
    'hi-Latn': 'Demo mode — live data load nahi hoga',
  },
  'Demo data — live backend coming soon': {
    hi: 'डेमो डेटा — लाइव बैकएंड जल्द आ रहा है',
    'hi-Latn': 'Demo data — live backend jald aa raha hai',
  },

  // ── Home & discovery ──────────────────────────────────────────────────────
  'Your cart is empty': { hi: 'आपका कार्ट खाली है', 'hi-Latn': 'Aapka cart khali hai' },
  'We are coming to your area soon': {
    hi: 'हम जल्द आपके क्षेत्र में आ रहे हैं',
    'hi-Latn': 'Hum jald aapke area me aa rahe hain',
  },
  'From milk to marble — everything from Makrana stores in 25–30 minutes. Ask Zaffy for anything.': {
    hi: 'दूध से मार्बल तक — मकराना की दुकानों से सब कुछ 25–30 मिनट में। कुछ भी चाहिए तो Zaffy से पूछें।',
    'hi-Latn': 'Doodh se marble tak — Makrana ki dukano se sab kuch 25–30 minute me. Kuch bhi chahiye to Zaffy se poochein.',
  },
  'Check the spelling, or try one of these popular items — Zaffy also understands close matches.': {
    hi: 'स्पेलिंग जाँचें या इन लोकप्रिय आइटम में से कोई चुनें — Zaffy करीबी नाम भी समझ लेता है।',
    'hi-Latn': 'Spelling check karein ya in popular items me se chunein — Zaffy paas ke naam bhi samajh leta hai.',
  },
  'Stores near you': { hi: 'आस-पास की दुकानें', 'hi-Latn': 'Aas-paas ki dukanein' },
  'Browse categories': { hi: 'श्रेणियाँ देखें', 'hi-Latn': 'Categories dekhein' },
  'Browse stores': { hi: 'दुकानें देखें', 'hi-Latn': 'Dukanein dekhein' },
  'Recent searches': { hi: 'हाल की खोज', 'hi-Latn': 'Pichhli khojein' },
  'Delivery in 25–30 min in Makrana': {
    hi: 'मकराना में 25–30 मिनट में डिलीवरी',
    'hi-Latn': 'Makrana me 25–30 min me delivery',
  },
  'Delivering to': { hi: 'डिलीवरी पता', 'hi-Latn': 'Deliver to' },
  'FREE delivery unlocked!': {
    hi: 'मुफ़्त डिलीवरी अनलॉक हो गई!',
    'hi-Latn': 'Free delivery unlock ho gayi!',
  },
  'Main Zaffy hoon!': { hi: 'मैं Zaffy हूँ', 'hi-Latn': 'Main Zaffy hoon' },

  // ── Cart, checkout & orders ───────────────────────────────────────────────
  'Basket': { hi: 'कार्ट', 'hi-Latn': 'Cart' },
  'Items from another store': { hi: 'दूसरी दुकान का सामान', 'hi-Latn': 'Dusri dukan ka saman' },
  'Replace': { hi: 'बदलें', 'hi-Latn': 'Badlein' },
  'Cash on Delivery': { hi: 'कैश ऑन डिलीवरी', 'hi-Latn': 'Delivery par cash' },
  'Prepaid · Razorpay': { hi: 'प्रीपेड · Razorpay', 'hi-Latn': 'Prepaid · Razorpay' },
  'Opening Razorpay…': { hi: 'Razorpay खुल रहा है…', 'hi-Latn': 'Razorpay khul raha hai…' },
  'Order Placed! 🎉': { hi: 'ऑर्डर मिल गया', 'hi-Latn': 'Order place ho gaya' },
  'Invoice No': { hi: 'बिल नंबर', 'hi-Latn': 'Invoice no.' },
  'Order Date': { hi: 'ऑर्डर की तारीख', 'hi-Latn': 'Order date' },
  'Payment': { hi: 'भुगतान', 'hi-Latn': 'Payment' },
  'Subtotal': { hi: 'सामान का कुल', 'hi-Latn': 'Saaman ka total' },
  'Delivery Fee': { hi: 'डिलीवरी शुल्क', 'hi-Latn': 'Delivery fee' },
  'Handling Fee': { hi: 'हैंडलिंग शुल्क', 'hi-Latn': 'Handling fee' },
  'Promo Discount': { hi: 'छूट', 'hi-Latn': 'Discount' },
  'Free cancel': { hi: 'मुफ़्त रद्द', 'hi-Latn': 'Muft cancel' },
  'Rate Your Delivery Hero': {
    hi: 'अपने डिलीवरी पार्टनर को रेट करें',
    'hi-Latn': 'Apne delivery partner ko rate karein',
  },

  // ── Services & extras ────────────────────────────────────────────────────
  'Medicine Delivery': { hi: 'दवा डिलीवरी', 'hi-Latn': 'Medicine delivery' },
  'Laundry Pickup': { hi: 'लॉन्ड्री पिकअप', 'hi-Latn': 'Laundry pickup' },
  'Home Services': { hi: 'घर की सेवाएँ', 'hi-Latn': 'Home services' },
  'Quotes from verified professionals': {
    hi: 'सत्यापित पेशेवरों से कोटेशन',
    'hi-Latn': 'Verified professionals se quotes',
  },
  'Send quote': { hi: 'कोटेशन भेजें', 'hi-Latn': 'Quote bhejein' },
  'Cleaning': { hi: 'सफ़ाई', 'hi-Latn': 'Safai' },
  'Tuition': { hi: 'ट्यूशन', 'hi-Latn': 'Tuition' },
  'Beauty': { hi: 'ब्यूटी', 'hi-Latn': 'Beauty' },
  'Orders': { hi: 'ऑर्डर', 'hi-Latn': 'Orders' },
  'Services': { hi: 'सेवाएँ', 'hi-Latn': 'Sevayein' },
  'Wallet': { hi: 'वॉलेट', 'hi-Latn': 'Wallet' },
  'Notifications': { hi: 'सूचनाएँ', 'hi-Latn': 'Soochnayein' },

  // ── Merchant ─────────────────────────────────────────────────────────────
  'Inventory': { hi: 'इन्वेंटरी', 'hi-Latn': 'Stock' },
  'Catalog': { hi: 'कैटलॉग', 'hi-Latn': 'Catalogue' },
  'Approvals': { hi: 'स्वीकृतियाँ', 'hi-Latn': 'Manzooriyan' },
  'Merchants': { hi: 'व्यापारी', 'hi-Latn': 'Dukaanein' },
  'COD Vault': { hi: 'COD वॉल्ट', 'hi-Latn': 'COD vault' },
  'Zaff Ads': { hi: 'Zaff विज्ञापन', 'hi-Latn': 'Zaff Ads' },
  'Deactivate ZaffID': { hi: 'ZaffID निष्क्रिय करें', 'hi-Latn': 'ZaffID deactivate karein' },
  'Reactivate ZaffID': { hi: 'ZaffID फिर चालू करें', 'hi-Latn': 'ZaffID reactivate karein' },
};

const CATALOG: Record<string, UiTranslation> = {
  ...UI_TEXT,
  ...UI_TEXT_EXTRA,
  ...UI_TEXT_CUSTOMER,
  ...UI_TEXT_OPS,
};

const normalise = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Translate a UI source string; unknown strings stay in English. */
export function translateText(text: string, language: AppLanguage): string {
  if (language === 'en') return text;
  const key = normalise(text);
  const entry = CATALOG[key];
  if (!entry) return text;
  const value =
    language === 'hi' ? entry.hi : language === 'mr' ? entry.mr ?? entry.hi : entry['hi-Latn'];
  return value ?? text;
}
