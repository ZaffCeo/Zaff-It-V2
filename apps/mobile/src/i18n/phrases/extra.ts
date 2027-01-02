import type { UiTranslation } from '../types';

/** Second batch of source-text translations, merged over the base catalog. */
export const UI_TEXT_EXTRA: Record<string, UiTranslation> = {
  // ── Home ─────────────────────────────────────────────────────────────────
  // ── Boot ─────────────────────────────────────────────────────────────────
  /* The screen-reader label on the ground LocaleGate paints while a locale's
     chunk is still arriving (i18n/index.ts). Same English source the route
     fallback uses, translated once here. */
  Starting: { hi: 'शुरू हो रहा है', 'hi-Latn': 'Shuru ho raha hai', mwr: 'शुरू हो रै है' },
  'Shop By Category': {
    hi: 'श्रेणी से खरीदें',
    'hi-Latn': 'Category se kharidein',
    mwr: 'श्रेणी सूं खरीदियो',
  },
  'Explore All': { hi: 'सभी देखें', 'hi-Latn': 'Sab dekhein', mwr: 'सगळा देखो' },
  'Shop fresh fruits': {
    hi: 'ताज़े फल खरीदें',
    'hi-Latn': 'Fresh fruits kharidein',
    mwr: 'ताज़े फल खरीदियो',
  },
  'Fruits straight from our godown — mandi rates, fresh stock daily, packed and dispatched in 15 minutes.':
    {
      hi: 'फल सीधे हमारे गोदाम से — मंडी रेट, रोज़ ताज़ा स्टॉक, 15 मिनट में पैक और डिस्पैच।',
      'hi-Latn':
        'Fruits seedha hamare godown se — mandi rate, roz fresh stock, 15 min me pack aur dispatch.',
      mwr: 'फल सीधे म्हारा गोदाम सूं — मंडी रेट, रोज़ ताज़ा स्टॉक, 15 मिनट में पैक अर डिस्पैच।',
    },
  'View catalogue': { hi: 'कैटलॉग देखें', 'hi-Latn': 'Catalogue dekhein', mwr: 'कैटलॉग देखो' },
  'Trending now': { hi: 'अभी ट्रेंडिंग', 'hi-Latn': 'Abhi trending', mwr: 'इबै ट्रेंडिंग' },
  'Our own fruits godown': {
    hi: 'हमारा अपना फल गोदाम',
    'hi-Latn': 'Hamara apna fruits godown',
    mwr: 'म्हारो अपना फल गोदाम',
  },
  'This location is outside our delivery zone right now. We will start service here soon.': {
    hi: 'यह जगह अभी हमारे डिलीवरी ज़ोन से बाहर है। हम जल्द यहाँ सेवा शुरू करेंगे।',
    'hi-Latn':
      'Ye jagah abhi hamare delivery zone se bahar hai. Hum jald yahan service shuru karenge.',
    mwr: 'यह जगह इबै म्हारा डिलीवरी ज़ोन सूं बाहर है। म्हां जल्द इठै सूंवा शुरू करोगे।',
  },
  'A wedding, a party, or something not in the catalogue?': {
    hi: 'शादी, पार्टी या कुछ ऐसा जो कैटलॉग में नहीं है?',
    'hi-Latn': 'Shaadi, party ya kuch jo catalogue me nahi hai?',
    mwr: 'शादी, पार्टी या कुछ ऐसा जो कैटलॉग में कोनी है?',
  },
  'Bulk water bottles, marble cutting tools or a special kirana item — we will source it directly from the market.':
    {
      hi: 'बल्क पानी की बोतलें, मार्बल कटिंग टूल्स या कोई खास किराना आइटम — हम सीधे मार्केट से लाकर देंगे।',
      'hi-Latn':
        'Bulk paani ki botal, marble kaatne ke auzaar ya koi khaas kirana item — hum seedha mandi se manga lenge.',
      mwr: 'बल्क पानी री बोतलें, मार्बल कटिंग टूल्स या कोई खास किराना आइटम — म्हां सीधे मार्राट सूं लाकर दियों।',
    },
  'Request A Product Now': {
    hi: 'अभी प्रोडक्ट रिक्वेस्ट करें',
    'hi-Latn': 'Abhi product request karein',
    mwr: 'इबै प्रोडक्ट रिक्वेस्ट करो',
  },
  'Photo or WhatsApp list': {
    hi: 'फोटो या WhatsApp सूची',
    'hi-Latn': 'Photo ya WhatsApp list',
    mwr: 'फोटो या WhatsApp सूची',
  },
  'One item per line or comma — we match it against the catalogue and add it to your cart.': {
    hi: 'हर लाइन या कॉमा पर एक आइटम — हम कैटलॉग से मिलाकर कार्ट में डाल देंगे।',
    'hi-Latn': 'Har line ya comma par ek item — hum catalogue se match karke cart me daal denge.',
    mwr: 'हर लाइन या कॉमा पर एक आइटम — म्हां कैटलॉग सूं मिलाकर रोर्ट में डाल दियों।',
  },
  'Take a photo of your list or choose one from the gallery': {
    hi: 'अपनी सूची की फोटो लें या गैलरी से चुनें',
    'hi-Latn': 'List ki photo lein ya gallery se chunein',
    mwr: 'अपनी सूची री फोटो लें या गैलरी सूं चुनें',
  },
  'OCR reads handwritten lists in Hindi, English or Hinglish': {
    hi: 'OCR हिंदी, अंग्रेज़ी या हिंग्लिश की हाथ से लिखी सूची पढ़ लेता है',
    'hi-Latn': 'OCR Hindi, English ya Hinglish ki handwritten list padh leta hai',
    mwr: 'OCR हिंदी, अंग्रेज़ी या हिंग्लिश री हाथ सूं लिखी सूची पढ़ लेता है',
  },
  Camera: { hi: 'कैमरा', 'hi-Latn': 'Camera', mwr: 'कैमरा' },
  Gallery: { hi: 'गैलरी', 'hi-Latn': 'Gallery', mwr: 'गैलरी' },
  'Flat ₹50 OFF on orders above ₹199': {
    hi: '₹199 से ऊपर के ऑर्डर पर ₹50 छूट',
    'hi-Latn': '₹199 se upar ke order par ₹50 off',
    mwr: '₹199 सूं ऊपर रा ऑर्डर पर ₹50 छूट',
  },
  'Ask Zaffy': { hi: 'Zaffy से पूछें', 'hi-Latn': 'Zaffy se poochhein', mwr: 'Zaffy सूं पूछें' },

  // ── Search ───────────────────────────────────────────────────────────────
  'Popular searches': { hi: 'लोकप्रिय खोजें', 'hi-Latn': 'Log kya dhoondte hain', mwr: 'लोकप्रिय खोज' },
  'Search milk, atta...': {
    hi: 'फल, सब्ज़ियाँ खोजें…',
    'hi-Latn': 'Fruits, vegetables search karein…',
    mwr: 'फल, सब्ज़ी खोजो…',
  },
  'Find nearby shops...': {
    hi: 'आस-पास की दुकानें खोजें…',
    'hi-Latn': 'Aas-paas ki dukanein dhoondein…',
    mwr: 'आस-पास री दुरोनें खोजें…',
  },
  'Search grocery & essentials...': {
    hi: 'किराना और ज़रूरी सामान खोजें…',
    'hi-Latn': 'Kirana aur essentials search karein…',
    mwr: 'किराना अर ज़रूरी सामान खोजें…',
  },
  'Find services near you...': {
    hi: 'अपने आस-पास की सेवाएँ खोजें…',
    'hi-Latn': 'Aas-paas ki services dhoondein…',
    mwr: 'अपने आस-पास री सूंवाएँ खोजें…',
  },
  'No matching results. Try another spelling.': {
    hi: 'कोई नतीजा नहीं मिला। दूसरी स्पेलिंग आज़माएँ।',
    'hi-Latn': 'Koi result nahi mila. Dusri spelling try karein.',
    mwr: 'कोई नतीजा कोनी मिला। दूसरी स्पेलिंग आज़माएँ।',
  },
  Products: { hi: 'प्रोडक्ट्स', 'hi-Latn': 'Products', mwr: 'प्रोडक्ट' },
  Shops: { hi: 'दुकानें', 'hi-Latn': 'Dukaanein', mwr: 'दुरोनें' },
  'Searching...': { hi: 'खोज रहे हैं…', 'hi-Latn': 'Search ho raha hai…', mwr: 'खोज रहे है…' },
  Suggestions: { hi: 'सुझाव', 'hi-Latn': 'Sujhav', mwr: 'सुझाव' },
  Local: { hi: 'स्थानीय', 'hi-Latn': 'Aas-paas', mwr: 'आस-पास' },
  Selected: { hi: 'चुना गया', 'hi-Latn': 'Chuna hua', mwr: 'चुणो हुयो' },
  Sponsored: { hi: 'प्रायोजित', 'hi-Latn': 'Sponsored', mwr: 'प्रायोजित' },
  Pyaaz: { hi: 'प्याज़', 'hi-Latn': 'Pyaaz', mwr: 'प्याज' },
  Tamatar: { hi: 'टमाटर', 'hi-Latn': 'Tamatar', mwr: 'टमाटर' },
  Doodh: { hi: 'दूध', 'hi-Latn': 'Doodh', mwr: 'दूध' },
  Chawal: { hi: 'चावल', 'hi-Latn': 'Chawal', mwr: 'चावल' },

  // ── Address book ─────────────────────────────────────────────────────────
  'Add Delivery Address': {
    hi: 'डिलीवरी पता जोड़ें',
    'hi-Latn': 'Delivery address add karein',
    mwr: 'डिलीवरी पतो जोड़ो',
  },
  'Address Details': { hi: 'पते का विवरण', 'hi-Latn': 'Address details', mwr: 'पते रो विवरण' },
  'No saved addresses yet': {
    hi: 'अभी कोई पता सेव नहीं है',
    'hi-Latn': 'Abhi koi address save nahi hai',
    mwr: 'इबै कोई पता सूंव कोनी है',
  },
  'Add your home or shop address in Makrana to start ordering.': {
    hi: 'ऑर्डर शुरू करने के लिए मकराना में अपना घर या दुकान का पता जोड़ें।',
    'hi-Latn': 'Order shuru karne ke liye Makrana me apna ghar ya dukan ka address add karein.',
    mwr: 'ऑर्डर शुरू करने रा खातर मकराना में अपना घर या दुरोन रो पता जोड़ें।',
  },
  'Add Address': { hi: 'पता जोड़ें', 'hi-Latn': 'Address add karein', mwr: 'पतो जोड़ो' },
  'Add New Makrana Address': {
    hi: 'नया मकराना पता जोड़ें',
    'hi-Latn': 'Naya Makrana address add karein',
    mwr: 'नयो मकराना पतो जोड़ो',
  },
  'Recipient Name': {
    hi: 'प्राप्तकर्ता का नाम',
    'hi-Latn': 'Recipient name',
    mwr: 'प्राप्तांईर्ता रो नाम',
  },
  'House / Shop No., Street, Mohalla *': {
    hi: 'मकान / दुकान नंबर, गली, मोहल्ला *',
    'hi-Latn': 'House / shop no., street, mohalla *',
    mwr: 'मरोन / दुरोन नंबर, गली, मोहल्ला *',
  },
  City: { hi: 'शहर', 'hi-Latn': 'Sheher', mwr: 'शेहर' },
  Pincode: { hi: 'पिनकोड', 'hi-Latn': 'Pincode', mwr: 'पिनकोड' },
  'Save & Use Address': {
    hi: 'सेव करें और यह पता चुनें',
    'hi-Latn': 'Save karein aur ye address use karein',
    mwr: 'सूंव करो अर यह पता चुनें',
  },
  'OTP is still needed to close this delivery.': {
    hi: 'डिलीवरी पूरी करने के लिए OTP फिर भी लगेगा।',
    'hi-Latn': 'Delivery poori karne ke liye OTP phir bhi lagega.',
    mwr: 'डिलीवरी पूरी करण खातर OTP फेर भी लागेलो।',
  },
  'How should we hand it over?': {
    hi: 'ऑर्डर कैसे दे दें?',
    'hi-Latn': 'Order kaise de dein?',
    mwr: 'ऑर्डर कियां दे द्यां?',
  },
  'Hand it to me': {
    hi: 'मुझे ही दे दें',
    'hi-Latn': 'Mujhe hi de dein',
    mwr: 'मने ही द्यो',
  },
  'Leave at the gate': {
    hi: 'गेट पर रख दें',
    'hi-Latn': 'Gate par rakh dein',
    mwr: 'गेट पर राखो',
  },
  'Call on arrival': {
    hi: 'पहुँचकर कॉल करें',
    'hi-Latn': 'Pahunch kar call karein',
    mwr: 'पहुंच नै कॉल करो',
  },
  'Call on arrival at main gate': {
    hi: 'पहुँचने पर मेन गेट पर कॉल करें',
    'hi-Latn': 'Pahunche par main gate par call karein',
    mwr: 'पहुँचने पर मेन गेट पर कॉल करो',
  },
  Serviceable: { hi: 'सेवा उपलब्ध', 'hi-Latn': 'Yahan delivery hoti hai', mwr: 'सूंवा उपलब्ध' },
  'Outside Zone': { hi: 'ज़ोन से बाहर', 'hi-Latn': 'Zone se bahar', mwr: 'ज़ोन सूं बाहर' },
  'Selected for Delivery': {
    hi: 'डिलीवरी के लिए चुना गया',
    'hi-Latn': 'Delivery ke liye chuna gaya',
    mwr: 'डिलीवरी रा खातर चुना गया',
  },
  'Deliver Here': {
    hi: 'यहाँ डिलीवरी करें',
    'hi-Latn': 'Yahan deliver karein',
    mwr: 'इठै डिलीवरी करो',
  },
  'Makrana Serviceable': {
    hi: 'मकराना में सेवा उपलब्ध',
    'hi-Latn': 'Makrana me serviceable',
    mwr: 'मकराना में सूंवा उपलब्ध',
  },
  'Please select a delivery address before placing your order.': {
    hi: 'ऑर्डर करने से पहले डिलीवरी पता चुनें।',
    'hi-Latn': 'Order karne se pehle delivery address chunein.',
    mwr: 'ऑर्डर करने सूं पहले डिलीवरी पता चुनें।',
  },
  'Select Delivery Address': {
    hi: 'डिलीवरी पता चुनें',
    'hi-Latn': 'Delivery address chunein',
    mwr: 'डिलीवरी पतो चुणो',
  },
  'Tap to choose your Makrana home or shop address': {
    hi: 'अपना मकराना का घर या दुकान का पता चुनने के लिए टैप करें',
    'hi-Latn': 'Apna Makrana ghar ya dukan ka address chunne ke liye tap karein',
    mwr: 'अपना मकराना रो घर या दुरोन रो पता चुनने रा खातर टैप करो',
  },
  Change: { hi: 'बदलें', 'hi-Latn': 'Badlein', mwr: 'बदलो' },
  Add: { hi: 'जोड़ें', 'hi-Latn': 'Add', mwr: 'जोड़ो' },
  Done: { hi: 'हो गया', 'hi-Latn': 'Ho gaya', mwr: 'हो गयो' },
  Remove: { hi: 'हटाएँ', 'hi-Latn': 'Hataayein', mwr: 'हटाओ' },

  // ── Cart & payment ───────────────────────────────────────────────────────
  'Payment window closed. Order saved — retry payment from Orders.': {
    hi: 'पेमेंट विंडो बंद हो गई। ऑर्डर सेव है — Orders से भुगतान फिर करें।',
    'hi-Latn': 'Payment window band ho gaya. Order save hai — Orders se payment retry karein.',
    mwr: 'पेमेंट विंडो बंद हो गई। ऑर्डर सूंव है — Orders सूं भुगतान फिर करो।',
  },
  'Could not open the payment window. Order saved — retry from Orders.': {
    hi: 'पेमेंट विंडो नहीं खुल सकी। ऑर्डर सेव है — Orders से फिर कोशिश करें।',
    'hi-Latn': 'Payment window nahi khul saka. Order save hai — Orders se retry karein.',
    mwr: 'पेमेंट विंडो कोनी खुल सरी। ऑर्डर सूंव है — Orders सूं फिर कोशिश करो।',
  },
  'This store': { hi: 'यह दुकान', 'hi-Latn': 'Ye dukan', mwr: 'यह दुरोन' },
  'Promo & Coupon Code': {
    hi: 'प्रोमो और कूपन कोड',
    'hi-Latn': 'Promo aur coupon code',
    mwr: 'प्रोमो अर कूपन कोड',
  },
  'Total MRP Savings': { hi: 'कुल बचत', 'hi-Latn': 'Total savings', mwr: 'कुल बचत' },
  'Did you forget? 🛒': { hi: 'कुछ भूल गए?', 'hi-Latn': 'Kuch bhool gaye?', mwr: 'कांई भूलग्या?' },
  'From this store — add to cart in one tap': {
    hi: 'इसी दुकान से — एक टैप में कार्ट में जोड़ें',
    'hi-Latn': 'Isi dukan se — ek tap me cart me add karein',
    mwr: 'इसी दुरोन सूं — एक टैप में रोर्ट में जोड़ें',
  },

  // ── Rider SOS ────────────────────────────────────────────────────────────
  'Emergency SOS': { hi: 'इमरजेंसी SOS', 'hi-Latn': 'Emergency SOS', mwr: 'इमरजेंसी SOS' },
  'What is the emergency?': {
    hi: 'क्या इमरजेंसी है?',
    'hi-Latn': 'Kya emergency hai?',
    mwr: 'रोई इमरजेंसी है?',
  },
  'Call the emergency helpline 112': {
    hi: 'इमरजेंसी हेल्पलाइन 112 पर कॉल करें',
    'hi-Latn': 'Emergency helpline 112 par call karein',
    mwr: 'इमरजेंसी हेल्पलाइन 112 पर कॉल करो',
  },
  'Chot / Accident': { hi: 'चोट / दुर्घटना', 'hi-Latn': 'Chot / accident', mwr: 'चोट / दुर्घटना' },
  'Gaadi kharab': { hi: 'गाड़ी खराब', 'hi-Latn': 'Gaadi kharab', mwr: 'गाड़ी खराब' },
  'Tabiyat kharab': { hi: 'तबीयत खराब', 'hi-Latn': 'Tabiyat kharab', mwr: 'तबीयत खराब' },
  'Suraksha khatra': { hi: 'सुरक्षा खतरा', 'hi-Latn': 'Suraksha ko khatra', mwr: 'सुरक्षा खतरो' },
  'Sending SOS…': {
    hi: 'SOS भेजा जा रहा है…',
    'hi-Latn': 'SOS bheja ja raha hai…',
    mwr: 'SOS भेजीजै रयो है…',
  },
  'Send SOS': { hi: 'SOS भेजें', 'hi-Latn': 'SOS bhejein', mwr: 'SOS भेजो' },
  Unavailable: { hi: 'उपलब्ध नहीं', 'hi-Latn': 'Available nahi', mwr: 'उपलब्ध कोनी' },

  // ── Account ──────────────────────────────────────────────────────────────
  'Full name': { hi: 'पूरा नाम', 'hi-Latn': 'Poora naam', mwr: 'पूरो नाम' },
  'Payment failed': {
    hi: 'भुगतान नहीं हो सका',
    'hi-Latn': 'Payment fail ho gaya',
    mwr: 'भुगतान कोनी हो सरो',
  },
  'Go to Home': { hi: 'होम पर जाएँ', 'hi-Latn': 'Home par jayein', mwr: 'होम पर जाओ' },
  'Rejection reason': {
    hi: 'अस्वीकृति का कारण',
    'hi-Latn': 'Reject karne ki wajah',
    mwr: 'अस्वीकृति रो रोरण',
  },
  'Update your name': {
    hi: 'अपना नाम अपडेट करें',
    'hi-Latn': 'Apna naam update karein',
    mwr: 'अपना नाम अपडेट करो',
  },
  'Set your name': {
    hi: 'अपना नाम सेट करें',
    'hi-Latn': 'Apna naam set karein',
    mwr: 'अपना नाम सूंट करो',
  },
  'Open admin console': {
    hi: 'एडमिन कंसोल खोलें',
    'hi-Latn': 'Admin console kholein',
    mwr: 'एडमिन कंसोल खोलो',
  },
  'Store setup pending — add your details in the Store tab.': {
    hi: 'स्टोर सेटअप बाकी है — Store टैब में जाकर विवरण भरें।',
    'hi-Latn': 'Store setup pending — Store tab me jaakar details bharo.',
    mwr: 'स्टोर सूंटअप बारी है — Store टैब में जाकर विवरण भरें।',
  },
  'Delivery Partner / Rider': {
    hi: 'डिलीवरी पार्टनर / राइडर',
    'hi-Latn': 'Delivery partner / rider',
    mwr: 'डिलीवरी पार्टनर / राइडर',
  },
  'Handle trip dispatches, per-drop incentives and COD vault reconciliation.': {
    hi: 'ट्रिप डिस्पैच, प्रति-ड्रॉप इंसेंटिव और COD वॉल्ट मिलान संभालें।',
    'hi-Latn': 'Trip dispatch, per-drop incentives aur COD vault reconcile handle karein.',
    mwr: 'ट्रिप डिस्पैच, प्रति-ड्रॉप इंसूंंटिव अर COD वॉल्ट मिलान संभालें।',
  },
  'Do you run a shop or a service?': {
    hi: 'आप दुकान चलाते हैं या सेवा देते हैं?',
    'hi-Latn': 'Aap dukan chalate hain ya service dete hain?',
    mwr: 'थां दुरोन चलाते है या सूंवा देते है?',
  },
  'Invoices, cancellations, help desk': {
    hi: 'बिल, रद्द और सहायता',
    'hi-Latn': 'Invoices, cancellations aur help',
    mwr: 'बिल, रद्द अर सहायता',
  },
  'Order updates & offers': {
    hi: 'ऑर्डर अपडेट और ऑफ़र',
    'hi-Latn': 'Order updates aur offers',
    mwr: 'ऑर्डर अपडेट अर ऑफ़र',
  },
  'Zaffy AI Help': { hi: 'Zaffy सहायता', 'hi-Latn': 'Zaffy help', mwr: 'Zaffy मदद' },
  '24×7 Makrana assistant': {
    hi: '24×7 मकराना सहायक',
    'hi-Latn': '24×7 Makrana ka sahayak',
    mwr: '24×7 मकराना रो सहायक',
  },
  'Address Book': { hi: 'पता पुस्तिका', 'hi-Latn': 'Address book', mwr: 'पता पुस्तिरो' },
  'Delivery addresses & pins': {
    hi: 'डिलीवरी पते और पिन',
    'hi-Latn': 'Delivery addresses aur pins',
    mwr: 'डिलीवरी पते अर पिन',
  },
  'Privacy Policy': { hi: 'गोपनीयता नीति', 'hi-Latn': 'Privacy Policy', mwr: 'गोपनीयता नीति' },
  'Terms of Service': { hi: 'सेवा की शर्तें', 'hi-Latn': 'Seva ke niyam', mwr: 'सूंवा री शर्तें' },
  'Data Safety': { hi: 'डेटा सुरक्षा', 'hi-Latn': 'Data safety', mwr: 'डेटा सुरक्षा' },
  'Z-Wallet': { hi: 'Z-वॉलेट', 'hi-Latn': 'Z-Wallet', mwr: 'Z-वॉलेट' },
  'Zaff-It Pro': { hi: 'Zaff-It Pro', 'hi-Latn': 'Zaff-It Pro', mwr: 'Zaff-It Pro' },
  Merchant: { hi: 'व्यापारी', 'hi-Latn': 'Dukandar', mwr: 'धंधा' },
  Rider: { hi: 'राइडर', 'hi-Latn': 'Rider', mwr: 'राइडर' },

  // ── Admin & merchant ─────────────────────────────────────────────────────
  'All clear — no pending approvals': {
    hi: 'सब साफ़ है — कोई पेंडिंग स्वीकृति नहीं',
    'hi-Latn': 'Sab clear hai — koi pending approval nahi',
    mwr: 'सब साफ़ है — कोई पेंडिंग स्वीकृति कोनी',
  },
  'No merchants registered yet.': {
    hi: 'अभी कोई व्यापारी रजिस्टर नहीं हुआ।',
    'hi-Latn': 'Abhi koi merchant register nahi hua.',
    mwr: 'इबै कोई व्यापारी रजिस्टर कोनी हुयो।',
  },
  'No stores': { hi: 'कोई दुकान नहीं', 'hi-Latn': 'Koi store nahi', mwr: 'कोई दुरोन कोनी' },
  'Loading merchants…': {
    hi: 'व्यापारी लोड हो रहे हैं…',
    'hi-Latn': 'Merchants load ho rahe hain…',
    mwr: 'व्यापारी लोड हो रहे है…',
  },
  'Catalog Review': { hi: 'कैटलॉग समीक्षा', 'hi-Latn': 'Catalogue review', mwr: 'कैटलॉग री जाँच' },
  'Queue clear — no products pending review.': {
    hi: 'क्यू साफ़ है — कोई प्रोडक्ट समीक्षा के लिए पेंडिंग नहीं।',
    'hi-Latn': 'Queue clear — koi product review ke liye pending nahi.',
    mwr: 'क्यू साफ़ है — कोई प्रोडक्ट समीक्षा रा खातर पेंडिंग कोनी।',
  },
  'Could not load the review queue. Pull to retry.': {
    hi: 'समीक्षा क्यू लोड नहीं हुई। फिर कोशिश करने के लिए खींचें।',
    'hi-Latn': 'Review queue load nahi hui. Retry ke liye pull karein.',
    mwr: 'समीक्षा क्यू लोड कोनी हुई। फिर कोशिश करने रा खातर खींचें।',
  },
  'Action failed': {
    hi: 'कार्रवाई नहीं हो सकी',
    'hi-Latn': 'Action fail hua',
    mwr: 'रोर्रवाई कोनी हो सरी',
  },
  Verify: { hi: 'सत्यापित करें', 'hi-Latn': 'Janch karein', mwr: 'सत्यापित करो' },

  // ── Remaining labels, statuses and notices ──────────────────────────────
  Reject: { hi: 'अस्वीकार करें', 'hi-Latn': 'Namaanzoor karein', mwr: 'अस्वीरोर करो' },
  Approve: { hi: 'स्वीकृत करें', 'hi-Latn': 'Manzoor karein', mwr: 'स्वीकृत करो' },
  Explore: { hi: 'देखें', 'hi-Latn': 'Khojein', mwr: 'देखो' },
  'Invite & Earn': {
    hi: 'रेफ़र करें और कमाएँ',
    'hi-Latn': 'Invite karein aur kamaayein',
    mwr: 'रेफ़र करो अर कमाएँ',
  },
  'Orders & Support': {
    hi: 'ऑर्डर और सहायता',
    'hi-Latn': 'Orders aur support',
    mwr: 'ऑर्डर अर सहायता',
  },
  Laundry: { hi: 'लॉन्ड्री', 'hi-Latn': 'Laundry', mwr: 'लॉन्ड्री' },
  Offer: { hi: 'ऑफ़र', 'hi-Latn': 'Offer', mwr: 'ऑफर' },
  Online: { hi: 'ऑनलाइन', 'hi-Latn': 'Online', mwr: 'ऑनलाइन' },
  'Just now': { hi: 'अभी', 'hi-Latn': 'Abhi', mwr: 'इबै' },
  Earnings: { hi: 'कमाई', 'hi-Latn': 'Kamai', mwr: 'कमाई' },
  'Check location again': {
    hi: 'लोकेशन फिर जाँचें',
    'hi-Latn': 'Location dobara check karein',
    mwr: 'लोराशन फिर जाँचें',
  },
  'No internet connection': {
    hi: 'इंटरनेट कनेक्शन नहीं है',
    'hi-Latn': 'Internet connection nahi hai',
    mwr: 'इंटरनेट कनेक्शन कोनी है',
  },
  'Full service across Makrana': {
    hi: 'पूरे मकराना में सेवा',
    'hi-Latn': 'Poore Makrana me service',
    mwr: 'पूरे मकराना में सूंवा',
  },
  '25–30 min': { hi: '25–30 मिनट', 'hi-Latn': '25–30 min', mwr: '25–30 मिनट' },
  'Tap here to call the 112 helpline first': {
    hi: 'पहले 112 हेल्पलाइन पर कॉल करने के लिए यहाँ टैप करें',
    'hi-Latn': 'Pehle 112 helpline par call karne ke liye yahan tap karein',
    mwr: 'पहले 112 हेल्पलाइन पर कॉल करने रा खातर इठै टैप करो',
  },
  'Alerts the control room immediately and moves your active order to a backup rider': {
    hi: 'कंट्रोल रूम को तुरंत सूचना देता है और आपका सक्रिय ऑर्डर बैकअप राइडर को भेज देता है।',
    'hi-Latn':
      'Control room ko turant alert karta hai aur aapka active order backup rider ko de deta hai.',
    mwr: 'कंट्रोल रूम को तुरंत सूचना देता है अर थारो सक्रिय ऑर्डर बैकअप राइडर को भेज देता है।',
  },
  'Voice typing is not available in this browser — try Chrome.': {
    hi: 'इस ब्राउज़र में वॉइस टाइपिंग उपलब्ध नहीं है — Chrome आज़माएँ।',
    'hi-Latn': 'Is browser me voice typing available nahi hai — Chrome try karein.',
    mwr: 'इस ब्राउज़र में वॉइस टाइपिंग उपलब्ध कोनी है — Chrome आज़माएँ।',
  },
  'A line-wise GST breakup arrives in Phase 2 — GST is currently included in prices.': {
    hi: 'लाइन-वाइज़ GST ब्रेकअप फेज़ 2 में आएगा — अभी GST कीमतों में शामिल है।',
    'hi-Latn': 'Line-wise GST breakup Phase 2 me aayega — abhi GST prices me included hai.',
    mwr: 'लाइन-वाइज़ GST ब्रेकअप फेज़ 2 में आएगा — इबै GST रीमतों में शामिल है।',
  },
  'Payment is captured after the job is marked complete — the booking is confirmed first': {
    hi: 'काम पूरा होने के बाद भुगतान लिया जाता है — बुकिंग पहले कन्फर्म होती है।',
    'hi-Latn': 'Kaam poora hone ke baad payment liya jata hai — booking pehle confirm hoti hai.',
    mwr: 'रोम पूरा होने रा बाद भुगतान लिया जाता है — बुकिंग पहले कन्फर्म होती है।',
  },
  'Wash + Press included · free pickup': {
    hi: 'वॉश + प्रेस शामिल · मुफ़्त पिकअप',
    'hi-Latn': 'Wash + press included · free pickup',
    mwr: 'वॉश + प्रेस शामिल · मुफ़्त पिकअप',
  },
  '₹40 jodi · ₹20 single · ₹10 press': {
    hi: '₹40 जोड़ी · ₹20 सिंगल · ₹10 प्रेस',
    'hi-Latn': '₹40 jodi · ₹20 single · ₹10 press',
    mwr: '₹40 जोड़ी · ₹20 सिंगल · ₹10 प्रेस',
  },
  'Damaged / broken': { hi: 'खराब / टूटा', 'hi-Latn': 'Kharab / toota', mwr: 'खराब / टूटा' },
  'Wrong item': { hi: 'गलत आइटम', 'hi-Latn': 'Galat item', mwr: 'गलत आइटम' },
  'Item missing': { hi: 'आइटम गायब', 'hi-Latn': 'Saaman nahi mila', mwr: 'आइटम गायब' },
  'Poor quality': { hi: 'खराब क्वालिटी', 'hi-Latn': 'Ghatiya quality', mwr: 'खराब क्वालिटी' },
  'Not as described': {
    hi: 'जैसा दिखाया गया था वैसा नहीं',
    'hi-Latn': 'Jaisa dikhaya tha waisa nahi',
    mwr: 'जैसा दिखाया गया था वैसा कोनी',
  },
  'Very late': { hi: 'बहुत देर से', 'hi-Latn': 'Bahut late', mwr: 'घणो देर सूं' },

  // ── Login screen ────────────────────────────────────────────────────────
  'Welcome Back!': {
    hi: 'वापसी पर स्वागत है!',
    'hi-Latn': 'Welcome back!',
    mwr: 'वापसी पर स्वागत है!',
  },
  'Welcome to ZAFF-IT': {
    hi: 'ZAFF-IT में आपका स्वागत है',
    'hi-Latn': 'ZAFF-IT me aapka swagat hai',
    mwr: 'ZAFF-IT में थारो स्वागत है',
  },
  'Sign in to continue shopping in Makrana & Borawar': {
    hi: 'मकराना और बोरावड़ में खरीदारी जारी रखने के लिए साइन इन करें',
    'hi-Latn': 'Makrana aur Borawar me shopping jaari rakhne ke liye sign in karein',
    mwr: 'मकराना अर बोरावड़ में खरीदारी जारी रखने रा खातर साइन इन करो',
  },
  'Login to continue shopping in Makrana & Borawar': {
    hi: 'मकराना और बोरावड़ में खरीदारी जारी रखने के लिए लॉगिन करें',
    'hi-Latn': 'Makrana aur Borawar me shopping continue karne ke liye login karein',
    mwr: 'मकराना अर बोरावड़ में खरीदारी जारी रखने रा खातर लॉगिन करो',
  },
  'Continue with OTP': {
    hi: 'OTP से जारी रखें',
    'hi-Latn': 'OTP se continue karein',
    mwr: 'OTP सूं जारी रखें',
  },
  'Get a secure OTP on your mobile': {
    hi: 'मोबाइल पर सुरक्षित OTP पाएँ',
    'hi-Latn': 'Mobile par secure OTP paayein',
    mwr: 'मोबाइल पर सुरक्षित OTP पाओ',
  },
  Recommended: { hi: 'सुझाया गया', 'hi-Latn': 'Sujhav diya', mwr: 'सुझायो' },
  'Continue with Passkey': {
    hi: 'Passkey से जारी रखें',
    'hi-Latn': 'Passkey se continue karein',
    mwr: 'Passkey सूं जारी रखें',
  },
  'Fingerprint, Face Unlock or PIN': {
    hi: 'फ़िंगरप्रिंट, फ़ेस अनलॉक या PIN',
    'hi-Latn': 'Fingerprint, Face Unlock ya PIN',
    mwr: 'फ़िंगरप्रिंट, फ़ेस अनलॉक या PIN',
  },
  'Passkey is not set up on this device yet. Use OTP to sign in.': {
    hi: 'इस डिवाइस पर अभी Passkey सेट नहीं है। साइन इन के लिए OTP का इस्तेमाल करें।',
    'hi-Latn': 'Is device par abhi Passkey set nahi hai. Sign in ke liye OTP use karein.',
    mwr: 'इस डिवाइस पर इबै Passkey सूंट कोनी है। साइन इन रा खातर OTP रो इस्तेमाल करो।',
  },
  'Your data is safe with ZaffmIND Technology': {
    hi: 'आपका डेटा ZaffmIND Technology के साथ सुरक्षित है',
    'hi-Latn': 'Aapka data ZaffmIND Technology ke saath safe hai',
    mwr: 'थारो डेटा ZaffmIND Technology रा साथे सुरक्षित है',
  },
  '— Powered by ZaffID': {
    hi: '— ZaffID द्वारा संचालित',
    'hi-Latn': '— ZaffID se chalta hai',
    mwr: '— ZaffID द्वारा संचालित',
  },
  'Makrana • Rajasthan • India': {
    hi: 'मकराना • राजस्थान • भारत',
    'hi-Latn': 'Makrana • Rajasthan • India',
    mwr: 'मकराना • राजस्थान • भारत',
  },
  'Innovate & Dominate': {
    hi: 'इनोवेट एंड डोमिनेट',
    'hi-Latn': 'Innovate & Dominate',
    mwr: 'इनोवेट एंड डोमिनेट',
  },
  Back: { hi: 'वापस', 'hi-Latn': 'Back', mwr: 'वापस' },
  'ZAFF-IT FOOD': {
    hi: 'ZAFF-IT फूड',
    'hi-Latn': 'ZAFF-IT Food',
    mwr: 'ZAFF-IT खाणो',
  },
  'ZAFF-IT PARTNER': {
    hi: 'ZAFF-IT पार्टनर',
    'hi-Latn': 'ZAFF-IT Partner',
    mwr: 'ZAFF-IT साझेदार',
  },
};
