import type { UiTranslation } from '../types';

/**
 * Whole-app copy coverage — batch 3 (merchant, rider and admin consoles).
 *
 * A shopkeeper or rider who sets the app to Hindi should not be handed an English
 * console: these are the labels, headings and sentences those screens render.
 * Still open after this batch are the *fragments* those screens build by gluing
 * words to a number in JSX ("Base Fee (paise ·", "· Active"), which cannot be
 * translated as strings — each one needs the sentence assembled before it is
 * rendered. `npm run i18n:coverage` lists them.
 */
export const UI_TEXT_APP_OPS: Record<string, UiTranslation> = {
  // ── Shared ops vocabulary ─────────────────────────────────────────────────
  DISTANCE: { hi: 'दूरी', 'hi-Latn': 'Distance', mwr: 'दूरी' },
  'ETA WINDOW': { hi: 'पहुँचने का समय', 'hi-Latn': 'ETA window', mwr: 'पहुंचण रो समय' },
  'EARNINGS TODAY': { hi: 'आज की कमाई', 'hi-Latn': 'Aaj ki earning', mwr: 'आज री कमाई' },
  'EST. PAYOUT': { hi: 'अनुमानित भुगतान', 'hi-Latn': 'Est. payout', mwr: 'अनुमानित भुगतान' },
  'NO ORDERS YET': {
    hi: 'अभी कोई ऑर्डर नहीं',
    'hi-Latn': 'Abhi koi order nahi',
    mwr: 'अजे कोई ऑर्डर कोनी',
  },
  'ACTIVE PREP SLA TIMER': {
    hi: 'तैयारी का सक्रिय SLA टाइमर',
    'hi-Latn': 'Active prep SLA timer',
    mwr: 'तैयारी रो चालू SLA टाइमर',
  },
  'ADMIN CONTROL TOWER': {
    hi: 'एडमिन कंट्रोल टावर',
    'hi-Latn': 'Admin control tower',
    mwr: 'एडमिन कंट्रोल टावर',
  },
  'RIDER DUTY STATUS': {
    hi: 'राइडर ड्यूटी स्थिति',
    'hi-Latn': 'Rider duty status',
    mwr: 'राइडर ड्यूटी री हालत',
  },
  'RIDER SHIFT & KYC GATE': {
    hi: 'राइडर शिफ्ट और KYC गेट',
    'hi-Latn': 'Rider shift aur KYC gate',
    mwr: 'राइडर शिफ्ट अर KYC गेट',
  },
  'CUSTOMER HANDOVER': {
    hi: 'ग्राहक को सौंपना',
    'hi-Latn': 'Customer handover',
    mwr: 'ग्राहक नै सौंपणो',
  },
  'CASH ON DELIVERY (COD)': {
    hi: 'डिलीवरी पर नकद (COD)',
    'hi-Latn': 'Cash on delivery (COD)',
    mwr: 'डिलीवरी पर नकद (COD)',
  },
  'COD DEPOSIT DUE': {
    hi: 'COD जमा बाकी',
    'hi-Latn': 'COD deposit baaki',
    mwr: 'COD जमा बाकी',
  },
  'PREPAID VIA UPI · DO NOT COLLECT CASH': {
    hi: 'UPI से पहले भुगतान · नकद न लें',
    'hi-Latn': 'UPI se prepaid · cash na lein',
    mwr: 'UPI सूं पैलां भुगतान · नकद मत लो',
  },
  '4-digit customer handover OTP': {
    hi: 'ग्राहक को सौंपने का 4 अंकों का OTP',
    'hi-Latn': 'Customer handover ka 4-digit OTP',
    mwr: 'ग्राहक नै सौंपण रो 4 अंकां रो OTP',
  },
  'LAUNCH FREE': { hi: 'लॉन्च तक मुफ़्त', 'hi-Latn': 'Launch tak free', mwr: 'लॉन्च तांई फ्री' },
  'SYNC ERROR': { hi: 'सिंक त्रुटि', 'hi-Latn': 'Sync error', mwr: 'सिंक में गड़बड़' },
  Updated: { hi: 'अपडेट हुआ', 'hi-Latn': 'Update hua', mwr: 'अपडेट हुयो' },
  Returns: { hi: 'रिटर्न', 'hi-Latn': 'Returns', mwr: 'वापसी' },
  'Returns queue': { hi: 'रिटर्न कतार', 'hi-Latn': 'Returns queue', mwr: 'वापसी री कतार' },
  'Order #': { hi: 'ऑर्डर #', 'hi-Latn': 'Order #', mwr: 'ऑर्डर #' },
  'Ticket #': { hi: 'टिकट #', 'hi-Latn': 'Ticket #', mwr: 'टिकट #' },
  'Who pays': { hi: 'भुगतान कौन करेगा', 'hi-Latn': 'Payment kaun karega', mwr: 'भुगतान कुण करसी' },
  'My Stores': { hi: 'मेरी दुकानें', 'hi-Latn': 'Meri dukaanein', mwr: 'म्हारी दुरोणां' },
  'Geofence Zones': { hi: 'जियोफेंस ज़ोन', 'hi-Latn': 'Geofence zones', mwr: 'जियोफेंस ज़ोन' },
  'Active Merchants': { hi: 'सक्रिय व्यापारी', 'hi-Latn': 'Active merchants', mwr: 'चालू धंधे' },
  'Active Riders': { hi: 'सक्रिय राइडर', 'hi-Latn': 'Active riders', mwr: 'चालू राइडर' },
  'Refresh approvals': {
    hi: 'स्वीकृतियाँ रीफ़्रेश करें',
    'hi-Latn': 'Approvals refresh karein',
    mwr: 'मंजूरी फिर लोड करो',
  },
  'Verifications queue': {
    hi: 'सत्यापन कतार',
    'hi-Latn': 'Verifications queue',
    mwr: 'जाँच री कतार',
  },
  'Cancel rejection': {
    hi: 'अस्वीकृति रद्द करें',
    'hi-Latn': 'Rejection cancel karein',
    mwr: 'नामंजूरी रद्द करो',
  },
  'Confirm rejection': {
    hi: 'अस्वीकृति पक्की करें',
    'hi-Latn': 'Rejection confirm karein',
    mwr: 'नामंजूरी पक्की करो',
  },
  'Close reject form': {
    hi: 'अस्वीकृति फॉर्म बंद करें',
    'hi-Latn': 'Reject form band karein',
    mwr: 'नामंजूरी रो फॉर्म बंद करो',
  },
  'Reason (e.g. do not reject without photo evidence)': {
    hi: 'कारण (जैसे फोटो सबूत के बिना अस्वीकार न करें)',
    'hi-Latn': 'Reason (jaise photo evidence ke bina reject na karein)',
    mwr: 'कारण (जियां फोटो सबूत बिना नामंजूर मत करो)',
  },
  'e.g. Driving licence photo was unclear — please resend': {
    hi: 'जैसे ड्राइविंग लाइसेंस की फोटो साफ़ नहीं थी — फिर भेजें',
    'hi-Latn': 'Jaise driving licence photo clear nahi thi — phir bhejein',
    mwr: 'जियां ड्राइविंग लाइसेंस री फोटो साफ़ कोनी थी — फिर भेजो',
  },
  'ZaffCoin Control Center': {
    hi: 'ZaffCoin कंट्रोल सेंटर',
    'hi-Latn': 'ZaffCoin control center',
    mwr: 'ZaffCoin कंट्रोल सेंटर',
  },
  'New campaign': { hi: 'नया कैंपेन', 'hi-Latn': 'Naya campaign', mwr: 'नयो कैंपेन' },
  'Create draft': { hi: 'ड्राफ़्ट बनाएँ', 'hi-Latn': 'Draft banayein', mwr: 'ड्राफ़्ट बणावो' },
  'Create campaign draft': {
    hi: 'कैंपेन ड्राफ़्ट बनाएँ',
    'hi-Latn': 'Campaign draft banayein',
    mwr: 'कैंपेन ड्राफ़्ट बणावो',
  },
  'Reload campaigns': {
    hi: 'कैंपेन फिर लोड करें',
    'hi-Latn': 'Campaigns reload karein',
    mwr: 'कैंपेन फिर लोड करो',
  },
  'Could not load campaigns — tap to retry': {
    hi: 'कैंपेन लोड नहीं हो सके — फिर कोशिश करने के लिए टैप करें',
    'hi-Latn': 'Campaigns load nahi ho sake — retry ke liye tap karein',
    mwr: 'कैंपेन लोड कोनी हुया — फिर कोशिश तांई टैप करो',
  },
  'Budget (₹)': { hi: 'बजट (₹)', 'hi-Latn': 'Budget (₹)', mwr: 'बजट (₹)' },
  'Reward per order (coins)': {
    hi: 'प्रति ऑर्डर रिवॉर्ड (कॉइन)',
    'hi-Latn': 'Per order reward (coins)',
    mwr: 'ऑर्डर पर रिवॉर्ड (कॉइन)',
  },
  'Rewards are funded before they are issued. Nothing here creates coins.': {
    hi: 'रिवॉर्ड जारी होने से पहले फंड किए जाते हैं। यहाँ से कोई कॉइन नहीं बनते।',
    'hi-Latn': 'Rewards issue hone se pehle fund hote hain. Yahan se koi coin nahi bante.',
    mwr: 'रिवॉर्ड जारी होवण सूं पैलां फंड होवै। इण सूं कोई कॉइन कोनी बणै।',
  },
  'Record funding': { hi: 'फंडिंग दर्ज करें', 'hi-Latn': 'Funding record karein', mwr: 'फंडिंग दर्ज करो' },
  'Committed (₹)': { hi: 'कमिट (₹)', 'hi-Latn': 'Committed (₹)', mwr: 'कमिट (₹)' },
  'Collected (₹) — blank = same': {
    hi: 'जमा (₹) — खाली = वही',
    'hi-Latn': 'Collected (₹) — blank = same',
    mwr: 'जमा (₹) — खाली = वांई',
  },
  'Committed is what was agreed. Collected is what has arrived — the engine only spends collected.':
    {
      hi: 'कमिट वह है जो तय हुआ। जमा वह है जो आ चुका — इंजन सिर्फ़ जमा पर खर्च करता है।',
      'hi-Latn':
        'Committed wo hai jo tay hua. Collected wo hai jo aa chuka — engine sirf collected par kharch karta hai.',
      mwr: 'कमिट वो है जो तय हुयो। जमा वो है जो आ गयो — इंजन सिर्फ़ जमा पर खर्च करै।',
    },
  'Reference (invoice / UTR)': {
    hi: 'रेफ़रेंस (इनवॉइस / UTR)',
    'hi-Latn': 'Reference (invoice / UTR)',
    mwr: 'रेफ़रेंस (इनवॉइस / UTR)',
  },
  'Store id (shop paying)': {
    hi: 'स्टोर id (भुगतान करने वाली दुकान)',
    'hi-Latn': 'Store id (paying shop)',
    mwr: 'स्टोर id (पैसा देण आली दुरोन)',
  },
  'Rider cash deposits — verify & reconcile': {
    hi: 'राइडर नकद जमा — जाँचें और मिलाएँ',
    'hi-Latn': 'Rider cash deposits — verify aur reconcile karein',
    mwr: 'राइडर नकद जमा — जाँचो अर मिलावो',
  },
  'Timings, min order & open status': {
    hi: 'समय, न्यूनतम ऑर्डर और खुलने की स्थिति',
    'hi-Latn': 'Timings, min order aur open status',
    mwr: 'समय, घट सूं घट ऑर्डर अर खुलण री हालत',
  },
  'Toggle enable_dark_store feature flag': {
    hi: 'enable_dark_store फ़ीचर फ्लैग बदलें',
    'hi-Latn': 'enable_dark_store feature flag toggle karein',
    mwr: 'enable_dark_store फ़ीचर फ्लैग बदलो',
  },
  'Toggle enable_p1_verticals feature flag': {
    hi: 'enable_p1_verticals फ़ीचर फ्लैग बदलें',
    'hi-Latn': 'enable_p1_verticals feature flag toggle karein',
    mwr: 'enable_p1_verticals फ़ीचर फ्लैग बदलो',
  },
  'Exit admin console, back to customer mode': {
    hi: 'एडमिन कंसोल से बाहर, ग्राहक मोड में वापस',
    'hi-Latn': 'Admin console se bahar, customer mode me wapas',
    mwr: 'एडमिन कंसोल सूं बाहर, ग्राहक मोड में वापस',
  },
  'orders/day (target: 500/day). Are you sure you want to force-enable Dark Store mode early?': {
    hi: 'ऑर्डर/दिन (लक्ष्य: 500/दिन)। क्या आप Dark Store मोड जल्दी ज़बरदस्ती चालू करना चाहते हैं?',
    'hi-Latn':
      'orders/day (target: 500/day). Kya aap Dark Store mode jaldi force-enable karna chahte hain?',
    mwr: 'ऑर्डर/दिन (लक्ष्य: 500/दिन)। कांई थे Dark Store मोड जल्दी जबरदस्ती चालू करणो चाहो हो?',
  },
  'e.g. Tyre puncture near Mori Gate': {
    hi: 'जैसे मोरी गेट के पास टायर पंचर',
    'hi-Latn': 'Jaise Mori Gate ke paas tyre puncture',
    mwr: 'जियां मोरी गेट रे नजीक टायर पंचर',
  },
  'Call emergency helpline 112': {
    hi: 'इमरजेंसी हेल्पलाइन 112 पर कॉल करें',
    'hi-Latn': 'Emergency helpline 112 par call karein',
    mwr: 'इमरजेंसी हेल्पलाइन 112 पर कॉल करो',
  },
  'Send emergency SOS now': {
    hi: 'अभी इमरजेंसी SOS भेजें',
    'hi-Latn': 'Abhi emergency SOS bhejein',
    mwr: 'अबै इमरजेंसी SOS भेजो',
  },
  'Cancel SOS': { hi: 'SOS रद्द करें', 'hi-Latn': 'SOS cancel karein', mwr: 'SOS रद्द करो' },
  'Close SOS': { hi: 'SOS बंद करें', 'hi-Latn': 'SOS band karein', mwr: 'SOS बंद करो' },
  'Close result': { hi: 'नतीजा बंद करें', 'hi-Latn': 'Result band karein', mwr: 'नतीजो बंद करो' },
  '1. KYC Verification Status': {
    hi: '1. KYC सत्यापन स्थिति',
    'hi-Latn': '1. KYC verification status',
    mwr: '1. KYC जाँच री हालत',
  },
  '2. Live Shift Selfie Gate': {
    hi: '2. लाइव शिफ्ट सेल्फ़ी गेट',
    'hi-Latn': '2. Live shift selfie gate',
    mwr: '2. लाइव शिफ्ट सेल्फ़ी गेट',
  },

  // ── Label fragments the consoles glue to a number ──────────────────────────
  /*
   * These are rendered as their own text node next to a value ("Base Fee (paise ·"
   * then the number), so a catalog entry is the whole fix — the number never enters
   * the lookup.
   */
  'Base Fee (paise ·': { hi: 'बेस फीस (पैसे ·', 'hi-Latn': 'Base fee (paise ·', mwr: 'बेस फीस (पैसा ·' },
  'Free Above (paise ·': {
    hi: 'फ्री इससे ऊपर (पैसे ·',
    'hi-Latn': 'Free above (paise ·',
    mwr: 'फ्री इणसूं ऊपर (पैसा ·',
  },
  'Live Order Exceptions (': {
    hi: 'लाइव ऑर्डर अपवाद (',
    'hi-Latn': 'Live order exceptions (',
    mwr: 'लाइव ऑर्डर अपवाद (',
  },
  'Razorpay refund (': {
    hi: 'Razorpay रिफंड (',
    'hi-Latn': 'Razorpay refund (',
    mwr: 'Razorpay रिफंड (',
  },
  'Refund (': { hi: 'रिफंड (', 'hi-Latn': 'Refund (', mwr: 'रिफंड (' },
  'Wallet credit (': { hi: 'वॉलेट क्रेडिट (', 'hi-Latn': 'Wallet credit (', mwr: 'वॉलेट क्रेडिट (' },
  'Manage Live Orders (': {
    hi: 'लाइव ऑर्डर संभालें (',
    'hi-Latn': 'Live orders manage karein (',
    mwr: 'लाइव ऑर्डर सांभाळो (',
  },
  'Navigate via OSM / OSRM (': {
    hi: 'OSM / OSRM से रास्ता (',
    'hi-Latn': 'OSM / OSRM se route (',
    mwr: 'OSM / OSRM सूं रस्तो (',
  },
  'Pending)': { hi: 'बाकी)', 'hi-Latn': 'Pending)', mwr: 'बाकी)' },
  '· Lifetime orders:': { hi: '· कुल ऑर्डर:', 'hi-Latn': '· lifetime orders:', mwr: '· कुल ऑर्डर:' },
  '· commission': { hi: '· कमीशन', 'hi-Latn': '· commission', mwr: '· कमीशन' },
  '· mode:': { hi: '· मोड:', 'hi-Latn': '· mode:', mwr: '· मोड:' },
  '· Makrana': { hi: '· मकराना', 'hi-Latn': '· Makrana', mwr: '· मकराना' },
  '— only': { hi: '— सिर्फ़', 'hi-Latn': '— sirf', mwr: '— सिर्फ़' },
  '— settings edit': {
    hi: '— सेटिंग्स से बदलें',
    'hi-Latn': '— settings se badlein',
    mwr: '— सेटिंग सूं बदलो',
  },
  '— wajah applicant ko dikhegi': {
    hi: '— यह कारण आवेदक को दिखेगा',
    'hi-Latn': '— ye wajah applicant ko dikhegi',
    mwr: '— यो कारण अर्जीदार नै दिकसी',
  },
  'pcs ·': { hi: 'पीस ·', 'hi-Latn': 'pcs ·', mwr: 'पीस ·' },
  'active orders.': { hi: 'सक्रिय ऑर्डर।', 'hi-Latn': 'active orders.', mwr: 'चालू ऑर्डर।' },
  'm left': { hi: 'मी बाकी', 'hi-Latn': 'm baaki', mwr: 'मी बाकी' },
  'min prep · Customer ETA': {
    hi: 'मिनट तैयारी · ग्राहक ETA',
    'hi-Latn': 'min prep · customer ETA',
    mwr: 'मिनट तैयारी · ग्राहक ETA',
  },
  'hours IST': { hi: 'घंटे IST', 'hi-Latn': 'ghante IST', mwr: 'घंटा IST' },
  'base fee': { hi: 'बेस फीस', 'hi-Latn': 'base fee', mwr: 'बेस फीस' },
  'free above': { hi: 'फ्री इससे ऊपर', 'hi-Latn': 'free above', mwr: 'फ्री इणसूं ऊपर' },
  'orders today': { hi: 'आज के ऑर्डर', 'hi-Latn': 'aaj ke orders', mwr: 'आज रा ऑर्डर' },
  'orders/day': { hi: 'ऑर्डर/दिन', 'hi-Latn': 'orders/day', mwr: 'ऑर्डर/दिन' },
  'payout pending': { hi: 'भुगतान बाकी', 'hi-Latn': 'payout baaki', mwr: 'भुगतान बाकी' },
  'pending COD': { hi: 'COD बाकी', 'hi-Latn': 'COD baaki', mwr: 'COD बाकी' },
  'pending deposit': { hi: 'जमा बाकी', 'hi-Latn': 'deposit baaki', mwr: 'जमा बाकी' },
  'fee/order': { hi: 'फीस/ऑर्डर', 'hi-Latn': 'fee/order', mwr: 'फीस/ऑर्डर' },
  'earnings today': { hi: 'आज की कमाई', 'hi-Latn': 'Aaj ki earning', mwr: 'आज री कमाई' },
  'coins/reward · budget': {
    hi: 'कॉइन/रिवॉर्ड · बजट',
    'hi-Latn': 'coins/reward · budget',
    mwr: 'कॉइन/रिवॉर्ड · बजट',
  },
  'verified total': { hi: 'सत्यापित कुल', 'hi-Latn': 'verified total', mwr: 'जाँच्योड़ो कुल' },
  'Rejected:': { hi: 'अस्वीकृत:', 'hi-Latn': 'Rejected:', mwr: 'नामंजूर:' },
  'Settled:': { hi: 'सेटल:', 'hi-Latn': 'Settled:', mwr: 'सेटल:' },
  '✓ Satisfy': { hi: '✓ Satisfy', 'hi-Latn': '✓ Satisfy', mwr: '✓ Satisfy' },
  'Best sellers today': {
    hi: 'आज के बेस्ट सेलर',
    'hi-Latn': 'Aaj ke best sellers',
    mwr: 'आज रा बेस्ट सेलर',
  },
  '🏆 Best sellers (aaj)': {
    hi: '🏆 बेस्ट सेलर (आज)',
    'hi-Latn': '🏆 Best sellers (aaj)',
    mwr: '🏆 बेस्ट सेलर (आज)',
  },
  'Below 500 Orders/Day Threshold': {
    hi: '500 ऑर्डर/दिन से नीचे',
    'hi-Latn': '500 orders/day se neeche',
    mwr: '500 ऑर्डर/दिन सूं नीचै',
  },
  'pending approvals baaki hain': {
    hi: 'स्वीकृतियाँ बाकी हैं',
    'hi-Latn': 'pending approvals baaki hain',
    mwr: 'मंजूरी बाकी है',
  },
  'report hoga · active order backup pool me release hoga · SOS ticket control room me record hoga':
    {
      hi: 'रिपोर्ट होगा · सक्रिय ऑर्डर बैकअप पूल में रिलीज़ होंगे · SOS टिकट कंट्रोल रूम में दर्ज होगा',
      'hi-Latn':
        'report hoga · active order backup pool me release honge · SOS ticket control room me record hoga',
      mwr: 'रिपोर्ट होसी · चालू ऑर्डर बैकअप पूल में छूट जासी · SOS टिकट कंट्रोल रूम में दर्ज होसी',
    },
};
