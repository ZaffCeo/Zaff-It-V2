import type { UiTranslation } from '../types';

/**
 * Whole-app copy coverage — batch 2 (orders, invoices, services, auth, search).
 *
 * Same rule as batch 1: the key is the exact string the renderer receives, so a
 * customer who picked Hindi never sees an English button, an English screen-reader
 * label, or an English empty state.
 */
export const UI_TEXT_APP_FLOWS: Record<string, UiTranslation> = {
  // ── Orders & tracking ─────────────────────────────────────────────────────
  '10 min wait': {
    hi: '10 मिनट का इंतज़ार',
    'hi-Latn': '10 min ka wait',
    mwr: '10 मिनट रो इंतजार',
  },
  'Wait 10 more minutes for a rider': {
    hi: 'राइडर के लिए 10 मिनट और इंतज़ार करें',
    'hi-Latn': 'Rider ke liye 10 min aur wait karein',
    mwr: 'राइडर तांई 10 मिनट अर इंतजार करो',
  },
  'Request SameDay shift': {
    hi: 'SameDay शिफ्ट का अनुरोध करें',
    'hi-Latn': 'SameDay shift request karein',
    mwr: 'SameDay शिफ्ट री बिनती करो',
  },
  'Free cancel order with full refund': {
    hi: 'पूरे रिफंड के साथ मुफ़्त ऑर्डर रद्द करें',
    'hi-Latn': 'Pura refund ke saath free order cancel karein',
    mwr: 'पूरो रिफंड साथे फ्री ऑर्डर रद्द करो',
  },
  'Rate delivery and add tip': {
    hi: 'डिलीवरी को रेट करें और टिप दें',
    'hi-Latn': 'Delivery rate karein aur tip dein',
    mwr: 'डिलीवरी नै रेट करो अर टिप दो',
  },
  'Cancel Order': {
    hi: 'ऑर्डर रद्द करें',
    'hi-Latn': 'Order cancel karein',
    mwr: 'ऑर्डर रद्द करो',
  },
  'Could not load older orders · Tap to retry': {
    hi: 'पुराने ऑर्डर लोड नहीं हो सके · फिर कोशिश करने के लिए टैप करें',
    'hi-Latn': 'Purane orders load nahi ho sake · retry ke liye tap karein',
    mwr: 'पुराणा ऑर्डर लोड कोनी हुया · फिर कोशिश तांई टैप करो',
  },
  'Loading older orders': {
    hi: 'पुराने ऑर्डर लोड हो रहे हैं',
    'hi-Latn': 'Purane orders load ho rahe hain',
    mwr: 'पुराणा ऑर्डर लोड हो रहा है',
  },
  'Loading older orders…': {
    hi: 'पुराने ऑर्डर लोड हो रहे हैं…',
    'hi-Latn': 'Purane orders load ho rahe hain…',
    mwr: 'पुराणा ऑर्डर लोड हो रहा है…',
  },
  'Retry loading older orders': {
    hi: 'पुराने ऑर्डर फिर लोड करें',
    'hi-Latn': 'Purane orders phir load karein',
    mwr: 'पुराणा ऑर्डर फिर लोड करो',
  },
  "That's every order in your history.": {
    hi: 'आपके इतिहास के सारे ऑर्डर यही हैं।',
    'hi-Latn': 'Aapke history ke saare orders yahi hain.',
    mwr: 'थारा इतिहास रा सगळा ऑर्डर इणा ई है।',
  },
  'Return status unavailable': {
    hi: 'रिटर्न की स्थिति उपलब्ध नहीं',
    'hi-Latn': 'Return status available nahi',
    mwr: 'वापसी री हालत मौजूद कोनी',
  },
  'Request Refund': {
    hi: 'रिफंड का अनुरोध करें',
    'hi-Latn': 'Refund request karein',
    mwr: 'रिफंड री बिनती करो',
  },
  'Create support ticket': {
    hi: 'सपोर्ट टिकट बनाएँ',
    'hi-Latn': 'Support ticket banayein',
    mwr: 'सपोर्ट टिकट बणावो',
  },
  'Submit Support Ticket': {
    hi: 'सपोर्ट टिकट भेजें',
    'hi-Latn': 'Support ticket bhejein',
    mwr: 'सपोर्ट टिकट भेजो',
  },
  'Subject (e.g. Missing item in my order)': {
    hi: 'विषय (जैसे मेरे ऑर्डर में सामान गायब है)',
    'hi-Latn': 'Subject (jaise mere order me item missing hai)',
    mwr: 'विषय (जियां म्हारा ऑर्डर में सामान गायब है)',
  },
  'Describe what happened so our Makrana team can help quickly...': {
    hi: 'क्या हुआ, लिखें ताकि हमारी मकराना टीम जल्दी मदद कर सके...',
    'hi-Latn': 'Kya hua likhein, taaki hamari Makrana team jaldi help kar sake...',
    mwr: 'कांई हुयो लिखो, तांई म्हारी मकराना टीम झटपट मदद कर सकै...',
  },
  'Close support ticket modal': {
    hi: 'सपोर्ट टिकट फॉर्म बंद करें',
    'hi-Latn': 'Support ticket form band karein',
    mwr: 'सपोर्ट टिकट रो फॉर्म बंद करो',
  },
  'Add details (optional) — what went wrong?': {
    hi: 'जानकारी जोड़ें (वैकल्पिक) — क्या गड़बड़ हुई?',
    'hi-Latn': 'Details jodein (optional) — kya galat hua?',
    mwr: 'जाणकारी जोड़ो (चाहो तो) — कांई गड़बड़ हुयी?',
  },
  'Close return modal': {
    hi: 'रिटर्न फॉर्म बंद करें',
    'hi-Latn': 'Return form band karein',
    mwr: 'वापसी रो फॉर्म बंद करो',
  },
  'Submit return request': {
    hi: 'रिटर्न अनुरोध भेजें',
    'hi-Latn': 'Return request bhejein',
    mwr: 'वापसी री बिनती भेजो',
  },
  'STEP 1 OF 2': {
    hi: 'चरण 1 / 2',
    'hi-Latn': 'Step 1 / 2',
    mwr: 'कदम 1 / 2',
  },
  'STEP 2 OF 2': {
    hi: 'चरण 2 / 2',
    'hi-Latn': 'Step 2 / 2',
    mwr: 'कदम 2 / 2',
  },
  DELIVERED: {
    hi: 'डिलीवर हुआ',
    'hi-Latn': 'Delivered',
    mwr: 'पहुंच गयो',
  },
  POPULAR: {
    hi: 'लोकप्रिय',
    'hi-Latn': 'Popular',
    mwr: 'मशहूर',
  },
  '100% to Rider': {
    hi: '100% राइडर को',
    'hi-Latn': '100% rider ko',
    mwr: '100% राइडर नै',
  },
  'Z-Coins Unlocked!': {
    hi: 'Z-कॉइन अनलॉक!',
    'hi-Latn': 'Z-Coins unlock!',
    mwr: 'Z-कॉइन अनलॉक!',
  },
  'Order placed successfully': {
    hi: 'ऑर्डर सफलतापूर्वक हो गया',
    'hi-Latn': 'Order successfully ho gaya',
    mwr: 'ऑर्डर सफलता साथे हो गयो',
  },
  "A rider will be assigned shortly. Let's open live tracking.": {
    hi: 'जल्द ही एक राइडर तय होगा। लाइव ट्रैकिंग खोलें।',
    'hi-Latn': 'Jaldi ek rider assign hoga. Live tracking kholein.',
    mwr: 'जल्दी ई कोई राइडर मिल जासी। लाइव ट्रैकिंग खोलो',
  },
  'Your basket currently has items from another store. Switch to': {
    hi: 'आपकी बास्केट में अभी दूसरी दुकान का सामान है। बदलें',
    'hi-Latn': 'Aapki basket me abhi dusri dukaan ka saaman hai. Switch karein',
    mwr: 'थारी बास्केट में अजे दूजी दुरोन रो सामान है। बदलो',
  },
  'This is your store. Order from another shop — manage this one from the Business tab.': {
    hi: 'यह आपकी दुकान है। किसी दूसरी दुकान से ऑर्डर करें — इसे Business टैब से संभालें।',
    'hi-Latn':
      'Ye aapki dukaan hai. Kisi dusri dukaan se order karein — ise Business tab se manage karein.',
    mwr: 'यो थारी दुरोन है। कोई दूजी दुरोन सूं ऑर्डर करो — इणनै Business टैब सूं सांभाळो।',
  },
  'Try ZAFFMAKRANA': {
    hi: 'ZAFFMAKRANA आज़माएँ',
    'hi-Latn': 'ZAFFMAKRANA try karein',
    mwr: 'ZAFFMAKRANA आजमावो',
  },
  'Go to order tracking': {
    hi: 'ऑर्डर ट्रैकिंग पर जाएँ',
    'hi-Latn': 'Order tracking par jaayein',
    mwr: 'ऑर्डर ट्रैकिंग पर जावो',
  },
  'Track Live': {
    hi: 'लाइव ट्रैक करें',
    'hi-Latn': 'Live Track Karein',
    mwr: 'लाइव ट्रैक करो',
  },
  'No active order to track right now.': {
    hi: 'अभी ट्रैक करने के लिए कोई सक्रिय ऑर्डर नहीं है।',
    'hi-Latn': 'Abhi track karne ke liye koi active order nahi hai.',
    mwr: 'अजे ट्रैक करण सारू कोई चालू ऑर्डर कोनी है।',
  },
  'Retry payment': {
    hi: 'भुगतान फिर करें',
    'hi-Latn': 'Payment phir karein',
    mwr: 'भुगतान फिर करो',
  },
  'TEST PAYMENT': {
    hi: 'टेस्ट भुगतान',
    'hi-Latn': 'Test payment',
    mwr: 'टेस्ट भुगतान',
  },
  'Test payment mode': {
    hi: 'टेस्ट भुगतान मोड',
    'hi-Latn': 'Test payment mode',
    mwr: 'टेस्ट भुगतान मोड',
  },
  'Payments are not available yet': {
    hi: 'भुगतान अभी उपलब्ध नहीं है',
    'hi-Latn': 'Payments abhi available nahi hain',
    mwr: 'भुगतान अजे मौजूद कोनी है',
  },
  'Online payment is switched off on this build. Your order is saved — it will appear under Orders once payments are enabled.':
    {
      hi: 'इस बिल्ड में ऑनलाइन भुगतान बंद है। आपका ऑर्डर सेव है — भुगतान चालू होने पर यह Orders में दिखेगा।',
      'hi-Latn':
        'Is build me online payment band hai. Aapka order save hai — payment chalu hone par ye Orders me dikhega.',
      mwr: 'इण बिल्ड में ऑनलाइन भुगतान बंद है। थारो ऑर्डर सूंवायोड़ो है — भुगतान चालू होतां यो Orders में दिकसी।',
    },
  'Your order is saved. You can retry the payment from Orders later — your order status updates once the payment is confirmed.':
    {
      hi: 'आपका ऑर्डर सेव है। भुगतान आप बाद में Orders से फिर कर सकते हैं — भुगतान पक्का होते ही ऑर्डर की स्थिति अपडेट हो जाएगी।',
      'hi-Latn':
        'Aapka order save hai. Payment aap baad me Orders se phir kar sakte hain — payment confirm hote hi order status update ho jaayega.',
      mwr: 'थारो ऑर्डर सूंवायोड़ो है। भुगतान थे बाद में Orders सूं फिर कर सको हो — भुगतान पक्को होतां ई ऑर्डर री हालत अपडेट हों जासी।',
    },
  'Complete the payment in the secure window to confirm this order.': {
    hi: 'यह ऑर्डर पक्का करने के लिए सुरक्षित विंडो में भुगतान पूरा करें।',
    'hi-Latn': 'Ye order confirm karne ke liye secure window me payment pura karein.',
    mwr: 'इण ऑर्डर नै पक्को करण तांई सुरक्षित विंडो में भुगतान पूरो करो।',
  },
  'Apply promo code': {
    hi: 'प्रोमो कोड लगाएँ',
    'hi-Latn': 'Promo code lagayein',
    mwr: 'प्रोमो कोड लगावो',
  },
  'Remove promo code': {
    hi: 'प्रोमो कोड हटाएँ',
    'hi-Latn': 'Promo code hataayein',
    mwr: 'प्रोमो कोड हटाओ',
  },
  'Apply wallet coins': {
    hi: 'वॉलेट कॉइन लगाएँ',
    'hi-Latn': 'Wallet coins lagayein',
    mwr: 'वॉलेट कॉइन लगावो',
  },
  'Select or change delivery address': {
    hi: 'डिलीवरी पता चुनें या बदलें',
    'hi-Latn': 'Delivery address chunein ya badlein',
    mwr: 'डिलीवरी रो पतो चुणो या बदलो',
  },
  'Close basket and go home': {
    hi: 'बास्केट बंद करें और होम पर जाएँ',
    'hi-Latn': 'Basket band karein aur home jaayein',
    mwr: 'बास्केट बंद करो अर होम जावो',
  },
  'Close cart preview': {
    hi: 'कार्ट झलक बंद करें',
    'hi-Latn': 'Cart preview band karein',
    mwr: 'कार्ट री झलक बंद करो',
  },
  'Selected:': {
    hi: 'चुना गया:',
    'hi-Latn': 'Chuna:',
    mwr: 'चुणियोड़ो:',
  },
  'Search this store…': {
    hi: 'इस दुकान में खोजें…',
    'hi-Latn': 'Is dukaan me khojein…',
    mwr: 'इण दुरोन में खोजो…',
  },
  'Could not load the store': {
    hi: 'दुकान लोड नहीं हो सकी',
    'hi-Latn': 'Dukaan load nahi ho saki',
    mwr: 'दुरोन लोड कोनी हुयी',
  },
  'Clear search': {
    hi: 'खोज साफ़ करें',
    'hi-Latn': 'Search clear karein',
    mwr: 'खोज साफ़ करो',
  },
  'Clear catalogue filter': {
    hi: 'कैटलॉग फ़िल्टर हटाएँ',
    'hi-Latn': 'Catalogue filter clear karein',
    mwr: 'कैटलॉग फ़िल्टर हटाओ',
  },
  'Voice search': {
    hi: 'आवाज़ से खोजें',
    'hi-Latn': 'Bolke search karein',
    mwr: 'आवाज सूं खोजो',
  },
  'Explore categories': {
    hi: 'श्रेणियाँ देखें',
    'hi-Latn': 'Categories dekhein',
    mwr: 'श्रेणी देखो',
  },
  'Loading content': {
    hi: 'सामग्री लोड हो रही है',
    'hi-Latn': 'Content load ho raha hai',
    mwr: 'सामग्री लोड हो रही है',
  },
  'Go back': {
    hi: 'वापस जाएँ',
    'hi-Latn': 'Wapas jaayein',
    mwr: 'वापस जावो',
  },
  'SOLD OUT': {
    hi: 'बिक गया',
    'hi-Latn': 'Sold out',
    mwr: 'बिक गयो',
  },
  SPECIAL: {
    hi: 'खास',
    'hi-Latn': 'Special',
    mwr: 'खास',
  },
  SELECTED: {
    hi: 'चुना गया',
    'hi-Latn': 'Selected',
    mwr: 'चुणियोड़ो',
  },
  SPONSORED: {
    hi: 'प्रायोजित',
    'hi-Latn': 'Sponsored',
    mwr: 'प्रायोजित',
  },
  'Quality Assured': {
    hi: 'गुणवत्ता की गारंटी',
    'hi-Latn': 'Quality assured',
    mwr: 'गुणवत्ता री गारंटी',
  },
  'Share product': {
    hi: 'प्रोडक्ट शेयर करें',
    'hi-Latn': 'Product share karein',
    mwr: 'प्रोडक्ट शेयर करो',
  },
  'Buy it again': {
    hi: 'फिर से खरीदें',
    'hi-Latn': 'Phir se kharidein',
    mwr: 'फिर खरीदो',
  },
  'Based on your usual restock rhythm': {
    hi: 'आपकी आम रीस्टॉक लय के आधार पर',
    'hi-Latn': 'Aapki usual restock rhythm ke hisaab se',
    mwr: 'थारी आम रीस्टॉक लय रे हिसाब सूं',
  },
  "Request-It — ask for something we don't stock": {
    hi: 'Request-It — जो हमारे पास नहीं है, वह माँगें',
    'hi-Latn': 'Request-It — jo hamare paas nahi hai, wo maangein',
    mwr: 'Request-It — जो म्हारे कांई कोनी, वो मांगो',
  },

  // ── Invoices ──────────────────────────────────────────────────────────────
  'TAX INVOICE': {
    hi: 'टैक्स इनवॉइस',
    'hi-Latn': 'Tax invoice',
    mwr: 'टैक्स इनवॉइस',
  },
  'BILLED TO': {
    hi: 'बिल किसके नाम',
    'hi-Latn': 'Billed to',
    mwr: 'बिल किणरे नाम',
  },
  Subtotal: {
    hi: 'उप-योग',
    'hi-Latn': 'Subtotal',
    mwr: 'उप-जोड़',
  },
  'GRAND TOTAL': {
    hi: 'कुल राशि',
    'hi-Latn': 'Grand total',
    mwr: 'कुल रकम',
  },
  'Share bill PDF': {
    hi: 'बिल PDF शेयर करें',
    'hi-Latn': 'Bill PDF share karein',
    mwr: 'बिल PDF शेयर करो',
  },
  'Retry invoice share': {
    hi: 'बिल शेयर फिर करें',
    'hi-Latn': 'Bill share phir karein',
    mwr: 'बिल शेयर फिर करो',
  },
  'Dismiss invoice share error': {
    hi: 'बिल शेयर त्रुटि हटाएँ',
    'hi-Latn': 'Bill share error hataayein',
    mwr: 'बिल शेयर री गड़बड़ हटाओ',
  },
  'Close invoice modal': {
    hi: 'इनवॉइस बंद करें',
    'hi-Latn': 'Invoice band karein',
    mwr: 'इनवॉइस बंद करो',
  },
  'Support: Zaff-It app · Orders & Support.': {
    hi: 'सहायता: Zaff-It ऐप · ऑर्डर और सहायता।',
    'hi-Latn': 'Support: Zaff-It app · Orders aur Support.',
    mwr: 'मदद: Zaff-It ऐप · ऑर्डर अर मदद।',
  },

  // ── Request-It ────────────────────────────────────────────────────────────
  'Request received': {
    hi: 'अनुरोध मिल गया',
    'hi-Latn': 'Request mil gaya',
    mwr: 'बिनती मिल गयी',
  },
  REFERENCE: {
    hi: 'रेफ़रेंस',
    'hi-Latn': 'Reference',
    mwr: 'रेफ़रेंस',
  },
  'Our team will source the item and send you a price quote. You will be notified when it is ready.':
    {
      hi: 'हमारी टीम सामान लाकर आपको रेट भेजेगी। तैयार होने पर आपको सूचना मिलेगी।',
      'hi-Latn':
        'Hamari team saaman laakar aapko rate bhejegi. Ready hone par aapko notification milegi.',
      mwr: 'म्हारी टीम सामान ल्याय नै थानै भाव भेजसी। तैयार होवै तो थानै सूचना मिलसी।',
    },
  'Submit request': {
    hi: 'अनुरोध भेजें',
    'hi-Latn': 'Request bhejein',
    mwr: 'बिनती भेजो',
  },

  // ── Parchi sheet ──────────────────────────────────────────────────────────
  'Choose a list from your gallery': {
    hi: 'अपनी गैलरी से लिस्ट चुनें',
    'hi-Latn': 'Apni gallery se list chunein',
    mwr: 'थारी गैलरी सूं लिस्ट चुणो',
  },
  'Scan a list with the camera': {
    hi: 'कैमरे से लिस्ट स्कैन करें',
    'hi-Latn': 'Camera se list scan karein',
    mwr: 'कैमरा सूं लिस्ट स्कैन करो',
  },
  'Speak your list': {
    hi: 'अपनी लिस्ट बोलें',
    'hi-Latn': 'Apni list bolein',
    mwr: 'थारी लिस्ट बोलो',
  },
  'Close list': {
    hi: 'लिस्ट बंद करें',
    'hi-Latn': 'List band karein',
    mwr: 'लिस्ट बंद करो',
  },
  'Match list': {
    hi: 'लिस्ट मिलाएँ',
    'hi-Latn': 'List match karein',
    mwr: 'लिस्ट मिलावो',
  },
  'Add matched items to basket': {
    hi: 'मिले सामान बास्केट में जोड़ें',
    'hi-Latn': 'Mile items basket me jodein',
    mwr: 'मिल्या सामान बास्केट में जोड़ो',
  },

  // ── Services ──────────────────────────────────────────────────────────────
  'Mark job Satisfy': {
    hi: 'काम Satisfy के रूप में दर्ज करें',
    'hi-Latn': 'Job Satisfy mark karein',
    mwr: 'काम Satisfy में दर्ज करो',
  },
  'Report provider no show': {
    hi: 'प्रोवाइडर के न आने की शिकायत करें',
    'hi-Latn': 'Provider na aane ki report karein',
    mwr: 'प्रोवाइडर ना आवण री शिकायत करो',
  },
  'Close apply form': {
    hi: 'आवेदन फॉर्म बंद करें',
    'hi-Latn': 'Apply form band karein',
    mwr: 'अर्जी रो फॉर्म बंद करो',
  },
  'Submit provider application': {
    hi: 'प्रोवाइडर आवेदन भेजें',
    'hi-Latn': 'Provider application bhejein',
    mwr: 'प्रोवाइडर री अर्जी भेजो',
  },
  'Close post job form': {
    hi: 'काम पोस्ट करने का फॉर्म बंद करें',
    'hi-Latn': 'Post job form band karein',
    mwr: 'काम पोस्ट करण रो फॉर्म बंद करो',
  },
  'Submit service job': {
    hi: 'सर्विस जॉब भेजें',
    'hi-Latn': 'Service job submit karein',
    mwr: 'सेवा रो काम भेजो',
  },
  'Close quote form': {
    hi: 'कोटेशन फॉर्म बंद करें',
    'hi-Latn': 'Quote form band karein',
    mwr: 'कोटेशन रो फॉर्म बंद करो',
  },
  'Submit quote': {
    hi: 'कोटेशन भेजें',
    'hi-Latn': 'Quote bhejein',
    mwr: 'कोटेशन भेजो',
  },
  Delivery: {
    hi: 'डिलीवरी',
    'hi-Latn': 'Delivery',
    mwr: 'डिलीवरी',
  },
  '~30 min': {
    hi: '~30 मिनट',
    'hi-Latn': '~30 min',
    mwr: '~30 मिनट',
  },
  'Generic substitute OK — usually 30–60% cheaper': {
    hi: 'जेनेरिक विकल्प ठीक है — आमतौर पर 30–60% सस्ता',
    'hi-Latn': 'Generic substitute theek hai — usually 30–60% sasta',
    mwr: 'जेनेरिक बदलो ठीक है — आमतौर पर 30–60% सस्तो',
  },
  "These medicines need a doctor's prescription (Schedule H)": {
    hi: 'इन दवाओं के लिए डॉक्टर का पर्चा ज़रूरी है (Schedule H)',
    'hi-Latn': 'In dawaiyon ke liye doctor ka parcha zaroori hai (Schedule H)',
    mwr: 'इण दवाई तांई डॉक्टर रो पर्चो जरूरी है (Schedule H)',
  },
  'Pay cash or UPI on delivery. The pharmacy may adjust the bill if stock differs — you will be told before dispatch.':
    {
      hi: 'डिलीवरी पर कैश या UPI दें। स्टॉक बदलने पर फार्मेसी बिल बदल सकती है — डिस्पैच से पहले आपको बताया जाएगा।',
      'hi-Latn':
        'Delivery par cash ya UPI dein. Stock badalne par pharmacy bill badal sakti hai — dispatch se pehle aapko bataya jaayega.',
      mwr: 'डिलीवरी पर कैश या UPI दो। स्टॉक बदलै तो फार्मेसी बिल बदल सकै — डिस्पैच सूं पैलीं थानै बतासी।',
    },
  '₹199 per month. Jobs unlock after document and identity verification. Payment is captured when the job is marked complete; a no-show earns ₹50 compensation.':
    {
      hi: '₹199 प्रति माह। दस्तावेज़ और पहचान सत्यापन के बाद काम खुलते हैं। काम पूरा होने पर भुगतान लिया जाता है; न आने पर ₹50 मुआवज़ा मिलता है।',
      'hi-Latn':
        '₹199 per month. Documents aur identity verify hone ke baad jobs unlock hoti hain. Job complete hone par payment liya jaata hai; na aane par ₹50 compensation milta hai.',
      mwr: '₹199 महीना। कागज अर पहचाण री जाँच पछै काम खुलै। काम पूरो होवै तो पैसा लियो जावै; ना आवो तो ₹50 मुआवजो मिलै।',
    },
  'Note: if no quote arrives in 30 minutes, a ₹199 auto-assign fallback applies where available in your zone. Quotes appear only from verified providers.':
    {
      hi: 'ध्यान दें: 30 मिनट में कोई कोटेशन न आए तो आपके क्षेत्र में उपलब्धता के अनुसार ₹199 का ऑटो-असाइन विकल्प लागू होता है। कोटेशन सिर्फ़ सत्यापित प्रोवाइडर से आते हैं।',
      'hi-Latn':
        'Dhyan dein: 30 min me koi quote na aaye to aapke zone ki availability ke hisab se ₹199 ka auto-assign fallback milta hai. Quotes sirf verified providers se aate hain.',
      mwr: 'ध्यान दो: 30 मिनट में कोई कोटेशन ना आवै तो थारे जोन री उपलब्धता मुजब ₹199 रो ऑटो-असाइन विकल्प लागू होवै। कोटेशन सिर्फ़ जाँच्या प्रोवाइडर सूं आवै।',
    },

  // ── Auth ──────────────────────────────────────────────────────────────────
  'Change language': {
    hi: 'भाषा बदलें',
    'hi-Latn': 'Language badlein',
    mwr: 'भाषा बदलो',
  },
  'SMS not received?': {
    hi: 'SMS नहीं मिला?',
    'hi-Latn': 'SMS nahi mila?',
    mwr: 'SMS कोनी मिलियो?',
  },
  'SMS delivery is being switched on for launch. Until then the founder number has a test code — support can sign you in manually.':
    {
      hi: 'लॉन्च के लिए SMS भेजना चालू किया जा रहा है। तब तक फाउंडर नंबर पर एक टेस्ट कोड है — सपोर्ट आपको मैन्युअली साइन इन कर सकता है।',
      'hi-Latn':
        'Launch ke liye SMS delivery chalu ki ja rahi hai. Tab tak founder number par ek test code hai — support aapko manually sign in kar sakta hai.',
      mwr: 'लॉन्च तांई SMS भेजवणो चालू करियो जा रहयो है। तांई तक फाउंडर नंबर पर एक टेस्ट कोड है — सपोर्ट थानै हाथ सूं साइन इन कर सकै।',
    },
  'ZYNDICATE LABS LLP · Makrana, Rajasthan': {
    hi: 'ZYNDICATE LABS LLP · मकराना, राजस्थान',
    'hi-Latn': 'ZYNDICATE LABS LLP · Makrana, Rajasthan',
    mwr: 'ZYNDICATE LABS LLP · मकराना, राजस्थान',
  },
  'Innovate & Dominate': {
    hi: 'नवाचार करें, आगे बढ़ें',
    'hi-Latn': 'Innovate karo, aage badho',
    mwr: 'नवाचार करो, आगै बढ़ो',
  },
  'Makrana Pilot · ZaffmIND Technology': {
    hi: 'मकराना पायलट · ZaffmIND Technology',
    'hi-Latn': 'Makrana Pilot · ZaffmIND Technology',
    mwr: 'मकराना पायलट · ZaffmIND Technology',
  },
  'ZaffmIND Technology': {
    hi: 'ZaffmIND Technology',
    'hi-Latn': 'ZaffmIND Technology',
    mwr: 'ZaffmIND Technology',
  },
  'Need-It? Zaff-It': {
    hi: 'चाहिए? Zaff-It',
    'hi-Latn': 'Chahiye? Zaff-It',
    mwr: 'चाहीजै? Zaff-It',
  },
  'Need it? Zaff-It. Search anything...': {
    hi: 'कुछ चाहिए? Zaff-It. कुछ भी खोजें...',
    'hi-Latn': 'Kuch chahiye? Zaff-It. Kuch bhi search karein...',
    mwr: 'कांई चाहीजै? Zaff-It. कांई ई खोजो...',
  },
  'Type karo — milk, atta, doodh, sab mil jayega.': {
    hi: 'टाइप करें — दूध, आटा, सब मिल जाएगा।',
    'hi-Latn': 'Type karo — doodh, atta, sab mil jayega.',
    mwr: 'टाइप करो — दूध, आटो, सगळो मिल जासी।',
  },
  'Galat spelling bhi chal jayegi 😉': {
    hi: 'गलत स्पेलिंग भी चल जाएगी 😉',
    'hi-Latn': 'Galat spelling bhi chal jayegi 😉',
    mwr: 'गलत स्पेलिंग ई चल जासी 😉',
  },
};
