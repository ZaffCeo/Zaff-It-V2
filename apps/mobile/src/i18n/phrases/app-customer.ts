import type { UiTranslation } from '../types';

/**
 * Whole-app copy coverage — batch 1 (customer app: wallet, account, orders).
 *
 * The app renders English source text through `LocalizedText`, which looks the
 * exact string up in the phrase catalog. These are the strings that had no entry,
 * so they stayed English no matter which language the customer picked. Keys are
 * the *rendered* string (JSX entities decoded), because that is what the lookup
 * receives at runtime.
 *
 * Kept out of this batch on purpose: fragments that only make sense inside a
 * sentence ("· mode:", "Redeem ("), which need the screen to interpolate a whole
 * sentence instead; and proper nouns that must not move between languages
 * (Makrana, Zaff Pro, ZaffmIND Technology).
 */
export const UI_TEXT_APP_CUSTOMER: Record<string, UiTranslation> = {
  // ── Wallet, coins & VIP ────────────────────────────────────────────────────
  '1,000 coins, valid 90 days — claim once': {
    hi: '1,000 कॉइन, 90 दिन तक मान्य — एक बार क्लेम करें',
    'hi-Latn': '1,000 coins, 90 din valid — ek baar claim karein',
    mwr: '1,000 कॉइन, 90 दिन तांई चाले — एक बार क्लेम करो',
  },
  '10 Z-Coins = ₹1 · up to 10% per order': {
    hi: '10 Z-कॉइन = ₹1 · प्रति ऑर्डर 10% तक',
    'hi-Latn': '10 Z-Coins = ₹1 · per order 10% tak',
    mwr: '10 Z-कॉइन = ₹1 · ऑर्डर पर 10% तांई',
  },
  'Instant Checkout Cash': {
    hi: 'चेकआउट पर तुरंत कैश',
    'hi-Latn': 'Checkout par turant cash',
    mwr: 'चेकआउट पर झटपट कैश',
  },
  'TOTAL Z-COINS STASH': {
    hi: 'कुल Z-कॉइन',
    'hi-Latn': 'Total Z-Coins',
    mwr: 'कुल Z-कॉइन',
  },
  'Loading your coins…': {
    hi: 'आपके कॉइन लोड हो रहे हैं…',
    'hi-Latn': 'Aapke coins load ho rahe hain…',
    mwr: 'थारा कॉइन लोड हो रहा है…',
  },
  'coins expiring within 14 days': {
    hi: '14 दिनों में खत्म होने वाले कॉइन',
    'hi-Latn': '14 din me expiring coins',
    mwr: '14 दिन में खतम होवण आला कॉइन',
  },
  'Redeem (': {
    hi: 'रिडीम (',
    'hi-Latn': 'Redeem (',
    mwr: 'रिडीम (',
  },
  'Tier 🎉': {
    hi: 'टियर 🎉',
    'hi-Latn': 'Tier 🎉',
    mwr: 'टियर 🎉',
  },
  'TIER UNLOCKED': {
    hi: 'टियर अनलॉक',
    'hi-Latn': 'Tier unlock',
    mwr: 'टियर अनलॉक',
  },
  'ZAFF-IT WALLET': {
    hi: 'ZAFF-IT वॉलेट',
    'hi-Latn': 'ZAFF-IT wallet',
    mwr: 'ZAFF-IT वॉलेट',
  },
  'Cards need a banking partner, so this is not in the 31 Dec launch. Z-Coins, wallet balance and COD all work today.':
    {
      hi: 'कार्ड के लिए बैंकिंग पार्टनर चाहिए, इसलिए यह 31 दिसंबर के लॉन्च में नहीं है। Z-कॉइन, वॉलेट बैलेंस और COD आज काम करते हैं।',
      'hi-Latn':
        'Cards ke liye banking partner chahiye, isliye ye 31 Dec launch me nahi hai. Z-Coins, wallet balance aur COD aaj kaam karte hain.',
      mwr: 'कार्ड तांई बैंकिंग पार्टनर चाहीजे, म्हारे कारण यो 31 दिसंबर रे लॉन्च में कोनी। Z-कॉइन, वॉलेट बैलेंस अर COD आज काम करै।',
    },
  'Join VIP': {
    hi: 'VIP जॉइन करें',
    'hi-Latn': 'VIP join karein',
    mwr: 'VIP जॉइन करो',
  },
  'MAKRANA EXPRESS': {
    hi: 'मकराना एक्सप्रेस',
    'hi-Latn': 'Makrana Express',
    mwr: 'मकराना एक्सप्रेस',
  },
  'COMING SOON': {
    hi: 'जल्द आ रहा है',
    'hi-Latn': 'Jald aa raha hai',
    mwr: 'जल्दी आवैला है',
  },
  'Valid till': {
    hi: 'मान्य तिथि',
    'hi-Latn': 'Valid till',
    mwr: 'मान्य तारीख',
  },
  '1-tap dispatch — Request-It pe prefilled': {
    hi: 'एक टैप में डिस्पैच — Request-It में पहले से भरा',
    'hi-Latn': '1-tap dispatch — Request-It me pehle se bhara',
    mwr: 'एक टैप में डिस्पैच — Request-It में पैलां से भरियोड़ो',
  },
  'Not part of the 31 Dec launch — a draw needs published rules and a licence before money is involved, and neither is signed yet. Your VIP benefits above are live today and need nothing extra.':
    {
      hi: '31 दिसंबर के लॉन्च का हिस्सा नहीं — पैसे जुड़ने से पहले ड्रॉ के लिए प्रकाशित नियम और लाइसेंस चाहिए, और दोनों अभी साइन नहीं हुए हैं। ऊपर दिए VIP फायदे आज ही लाइव हैं, कुछ अतिरिक्त नहीं चाहिए।',
      'hi-Latn':
        '31 Dec launch ka hissa nahi — paisa judne se pehle draw ke liye published rules aur licence chahiye, aur dono abhi sign nahi hue. Upar ke VIP fayde aaj hi live hain, kuch extra nahi chahiye.',
      mwr: '31 दिसंबर रे लॉन्च रो हिस्सो कोनी — पैसा जुड़ण सूं पैली ड्रॉ तांई छापियोड़ा नियम अर लाइसेंस चाहीजे, अर दोनों अजे साइन कोनी हुया। ऊपर आला VIP फायदा आज ई लाइव है, कांई खास कोनी चाहीजे।',
    },
  MEMBERSHIP: {
    hi: 'सदस्यता',
    'hi-Latn': 'Membership',
    mwr: 'सदस्यता',
  },
  'MONEY & REWARDS': {
    hi: 'पैसा और रिवॉर्ड',
    'hi-Latn': 'Paisa aur rewards',
    mwr: 'पैसा अर रिवॉर्ड',
  },
  'Zaff Pro': {
    hi: 'Zaff Pro',
    'hi-Latn': 'Zaff Pro',
    mwr: 'Zaff Pro',
  },
  'Buy Zaff Pro membership': {
    hi: 'Zaff Pro सदस्यता खरीदें',
    'hi-Latn': 'Zaff Pro membership kharidein',
    mwr: 'Zaff Pro सदस्यता खरीदो',
  },
  'Once Zaff Pro is active, free delivery and zero handling fees apply automatically at checkout.':
    {
      hi: 'Zaff Pro चालू होते ही चेकआउट पर फ्री डिलीवरी और शून्य हैंडलिंग फीस अपने आप लागू हो जाती है।',
      'hi-Latn':
        'Zaff Pro chalu hote hi checkout par free delivery aur zero handling fees apne aap lag jaati hain.',
      mwr: 'Zaff Pro चालू होतां ई चेकआउट पर फ्री डिलीवरी अर शून्य हैंडलिंग फीस आपो-आप लागू हों जावै।',
    },
  'Referral code': {
    hi: 'रेफरल कोड',
    'hi-Latn': 'Referral code',
    mwr: 'रेफरल कोड',
  },
  'GROW WITH FRIENDS': {
    hi: 'दोस्तों के साथ बढ़ें',
    'hi-Latn': 'Doston ke saath badhein',
    mwr: 'भाई-बंधु साथे बढ़ो',
  },
  'Share referral code': {
    hi: 'रेफरल कोड शेयर करें',
    'hi-Latn': 'Referral code share karein',
    mwr: 'रेफरल कोड शेयर करो',
  },
  'Copy code': {
    hi: 'कोड कॉपी करें',
    'hi-Latn': 'Code copy karein',
    mwr: 'कोड कॉपी करो',
  },
  'Share via SMS': {
    hi: 'SMS से शेयर करें',
    'hi-Latn': 'SMS se share karein',
    mwr: 'SMS सूं शेयर करो',
  },
  'FOLLOW ZAFF-IT': {
    hi: 'ZAFF-IT को फॉलो करें',
    'hi-Latn': 'ZAFF-IT ko follow karein',
    mwr: 'ZAFF-IT नै फॉलो करो',
  },
  'Days Hot!': {
    hi: 'दिन की लय पर!',
    'hi-Latn': 'Din ki rhythm par!',
    mwr: 'दिन री लय पर!',
  },
  'All quiet': {
    hi: 'सब शांत है',
    'hi-Latn': 'Sab shaant hai',
    mwr: 'सगळो शांत है',
  },
  'Mark all read': {
    hi: 'सभी पढ़ा हुआ करें',
    'hi-Latn': 'Sab read mark karein',
    mwr: 'सगळा पढ़ियोड़ा करो',
  },
  'No notifications yet. Order updates will appear here.': {
    hi: 'अभी कोई सूचना नहीं। ऑर्डर अपडेट यहाँ दिखेंगे।',
    'hi-Latn': 'Abhi koi notification nahi. Order updates yahan dikhenge.',
    mwr: 'अजे कोई सूचना कोनी। ऑर्डर रा अपडेट इण दिकसी।',
  },
  'Loading passkeys…': {
    hi: 'पासकी लोड हो रही हैं…',
    'hi-Latn': 'Passkeys load ho rahi hain…',
    mwr: 'पासकी लोड हो रही है…',
  },
  'No passkeys registered yet.': {
    hi: 'अभी कोई पासकी रजिस्टर नहीं है।',
    'hi-Latn': 'Abhi koi passkey register nahi hai.',
    mwr: 'अजे कोई पासकी रजिस्टर कोनी है।',
  },
  'Remove passkey': {
    hi: 'पासकी हटाएँ',
    'hi-Latn': 'Passkey hataayein',
    mwr: 'पासकी हटाओ',
  },
  'Could not load your passbook': {
    hi: 'आपकी पासबुक लोड नहीं हो सकी',
    'hi-Latn': 'Aapki passbook load nahi ho saki',
    mwr: 'थारी पासबुक लोड कोनी हुयी',
  },
  'Retry loading your Z-Coin passbook': {
    hi: 'Z-कॉइन पासबुक फिर लोड करें',
    'hi-Latn': 'Z-Coin passbook phir load karein',
    mwr: 'Z-कॉइन पासबुक फिर लोड करो',
  },
  'Your coins are safe. Tap to try again.': {
    hi: 'आपके कॉइन सुरक्षित हैं। फिर कोशिश करने के लिए टैप करें।',
    'hi-Latn': 'Aapke coins safe hain. Phir try karne ke liye tap karein.',
    mwr: 'थारा कॉइन सुरक्षित है। फिर कोशिश करण तांई टैप करो',
  },
  'Loading your transactions': {
    hi: 'आपके लेन-देन लोड हो रहे हैं',
    'hi-Latn': 'Aapke transactions load ho rahe hain',
    mwr: 'थारा लेण-देण लोड हो रहा है',
  },
  'Add new address': {
    hi: 'नया पता जोड़ें',
    'hi-Latn': 'Naya address jodein',
    mwr: 'नयो पतो जोड़ो',
  },
  'Close add address modal': {
    hi: 'पता जोड़ने का फॉर्म बंद करें',
    'hi-Latn': 'Address add karne ka form band karein',
    mwr: 'पतो जोड़ण रो फॉर्म बंद करो',
  },
  DEFAULT: {
    hi: 'डिफ़ॉल्ट',
    'hi-Latn': 'Default',
    mwr: 'डिफ़ॉल्ट',
  },
  'Landmark:': {
    hi: 'लैंडमार्क:',
    'hi-Latn': 'Landmark:',
    mwr: 'लैंडमार्क:',
  },
  'Nearby Landmark (optional)': {
    hi: 'पास का लैंडमार्क (वैकल्पिक)',
    'hi-Latn': 'Paas ka landmark (optional)',
    mwr: 'नजीक रो लैंडमार्क (चाहो तो)',
  },
  'Delivery instructions (e.g. Ring bell twice)': {
    hi: 'डिलीवरी निर्देश (जैसे घंटी दो बार बजाना)',
    'hi-Latn': 'Delivery instructions (jaise bell do baar bajana)',
    mwr: 'डिलीवरी रा हुकुम (जियां घंटी दो बार बजावो)',
  },
  'Phone (+91...)': {
    hi: 'फ़ोन (+91...)',
    'hi-Latn': 'Phone (+91...)',
    mwr: 'फ़ोन (+91...)',
  },
  'Email address': {
    hi: 'ईमेल पता',
    'hi-Latn': 'Email address',
    mwr: 'ईमेल पतो',
  },
  'Search Area (OpenStreetMap Nominatim)': {
    hi: 'इलाका खोजें (OpenStreetMap Nominatim)',
    'hi-Latn': 'Area search karein (OpenStreetMap Nominatim)',
    mwr: 'इलाको खोजो (OpenStreetMap Nominatim)',
  },
  'Search address on OpenStreetMap': {
    hi: 'OpenStreetMap पर पता खोजें',
    'hi-Latn': 'OpenStreetMap par address khojein',
    mwr: 'OpenStreetMap पर पतो खोजो',
  },
  'Deletion is immediate (DPDP Act 2023): your name, phone and email are anonymised, saved addresses are deleted and the sign-in account is removed. This cannot be undone. Are you sure?':
    {
      hi: 'हटाना तुरंत होता है (DPDP अधिनियम 2023): आपका नाम, फ़ोन और ईमेल गुमनाम कर दिए जाते हैं, सेव किए पते हट जाते हैं और साइन-इन खाता हटा दिया जाता है। इसे वापस नहीं किया जा सकता। क्या आप पक्का चाहते हैं?',
      'hi-Latn':
        'Delete karna turant hota hai (DPDP Act 2023): aapka naam, phone aur email anonymous ho jaate hain, save kiye address hat jaate hain aur sign-in account remove ho jaata hai. Ye wapas nahi ho sakta. Pakka karna hai?',
      mwr: 'हटावणो झटपट होवै (DPDP कानून 2023): थारो नाम, फ़ोन अर ईमेल गुपत करियो जावै, सूंवाया पता हट जावै अर साइन-इन खातो हट जावै। यो फेर कोनी हो सकै। पक्को चाहो हो?',
    },
  'Confirm action': {
    hi: 'कार्रवाई की पुष्टि करें',
    'hi-Latn': 'Action confirm karein',
    mwr: 'काम री पुष्टि करो',
  },
  'Reject action': {
    hi: 'कार्रवाई अस्वीकार करें',
    'hi-Latn': 'Action reject karein',
    mwr: 'काम नामंजूर करो',
  },
  'Delete conversation': {
    hi: 'बातचीत हटाएँ',
    'hi-Latn': 'Conversation delete karein',
    mwr: 'गलबात हटाओ',
  },
  'Ask Zaffy anything…': {
    hi: 'Zaffy से कुछ भी पूछें…',
    'hi-Latn': 'Zaffy se kuch bhi pucho…',
    mwr: 'Zaffy सूं कांई ई पूछो…',
  },
  'Zaffy AI': {
    hi: 'Zaffy AI',
    'hi-Latn': 'Zaffy AI',
    mwr: 'Zaffy AI',
  },
  'Send message': {
    hi: 'संदेश भेजें',
    'hi-Latn': 'Message bhejein',
    mwr: 'संदेश भेजो',
  },
  'Retry sending your message': {
    hi: 'अपना संदेश फिर भेजें',
    'hi-Latn': 'Apna message phir bhejein',
    mwr: 'थारो संदेश फिर भेजो',
  },

  // ── Badges, counters and inspector labels ─────────────────────────────────
  '% OFF': { hi: '% छूट', 'hi-Latn': '% off', mwr: '% छूट' },
  'item(s) •': { hi: 'सामान •', 'hi-Latn': 'item •', mwr: 'सामान •' },
  '· Slot': { hi: '· स्लॉट', 'hi-Latn': '· slot', mwr: '· स्लॉट' },
  'Decrease quantity': { hi: 'मात्रा घटाएँ', 'hi-Latn': 'Quantity ghataayein', mwr: 'मात्रा घटाओ' },
  'Increase quantity': { hi: 'मात्रा बढ़ाएँ', 'hi-Latn': 'Quantity badhaayein', mwr: 'मात्रा बढ़ावो' },
  Loading: { hi: 'लोड हो रहा है', 'hi-Latn': 'Load ho raha hai', mwr: 'लोड हो रहयो है' },
  'Payment Ref:': { hi: 'भुगतान रेफ़:', 'hi-Latn': 'Payment ref:', mwr: 'भुगतान रेफ़:' },
  'Zaff-It logo': { hi: 'Zaff-It लोगो', 'hi-Latn': 'Zaff-It logo', mwr: 'Zaff-It लोगो' },
  'Zaffy mascot': { hi: 'Zaffy मैस्कॉट', 'hi-Latn': 'Zaffy mascot', mwr: 'Zaffy मैस्कॉट' },
  'Makrana palace skyline': {
    hi: 'मकराना पैलेस की इमारतें',
    'hi-Latn': 'Makrana palace skyline',
    mwr: 'मकराना पैलेस री इमारतां',
  },
  'these are': { hi: 'ये हैं', 'hi-Latn': 'ye hain', mwr: 'ये हैं' },
  '· you and your friend both earn coins': {
    hi: '· आप और आपका दोस्त दोनों कॉइन कमाएँ',
    'hi-Latn': '· aap aur aapka dost dono coin kamaayein',
    mwr: '· थे अर थारो मीत दोनों कॉइन कमावो',
  },
  '· Verified pros · Secure booking': {
    hi: '· सत्यापित प्रो · सुरक्षित बुकिंग',
    'hi-Latn': '· verified pros · secure booking',
    mwr: '· जाँच्या प्रो · सुरक्षित बुकिंग',
  },
  'Satisfy ✓': { hi: 'Satisfy ✓', 'hi-Latn': 'Satisfy ✓', mwr: 'Satisfy ✓' },
  '⭐ BEST PRICE': { hi: '⭐ बेस्ट भाव', 'hi-Latn': '⭐ Best price', mwr: '⭐ बेस्ट भाव' },
  'No minimum': {
    hi: 'कोई न्यूनतम नहीं',
    'hi-Latn': 'Koi minimum nahi',
    mwr: 'कोई घट सूं घट कोनी',
  },
  'Free pickup + delivery': {
    hi: 'मुफ़्त पिकअप + डिलीवरी',
    'hi-Latn': 'Free pickup + delivery',
    mwr: 'फ्री पिकअप + डिलीवरी',
  },
  'Piece-wise billing': {
    hi: 'पीस के हिसाब से बिल',
    'hi-Latn': 'Piece-wise billing',
    mwr: 'पीस रे हिसाब सूं बिल',
  },
  '💳 Payment:': { hi: '💳 भुगतान:', 'hi-Latn': '💳 Payment:', mwr: '💳 भुगतान:' },
  '(aapke zone se)': { hi: '(आपके ज़ोन से)', 'hi-Latn': '(aapke zone se)', mwr: '(थारे ज़ोन सूं)' },
  'kaam Satisfy hone ke baad capture hoga': {
    hi: 'काम Satisfy होने के बाद पैसा लिया जाएगा',
    'hi-Latn': 'kaam Satisfy hone ke baad capture hoga',
    mwr: 'काम Satisfy होवै तो पछै पैसा लियो जासी',
  },
  'e.g. Call on arrival, leave at gate, near Jama Masjid': {
    hi: 'जैसे पहुँचकर कॉल करें, गेट पर छोड़ दें, जामा मस्जिद के पास',
    'hi-Latn': 'Jaise pahunch kar call karein, gate par chhod dein, Jama Masjid ke paas',
    mwr: 'जियां पहुंच नै कॉल करो, गेट पर छोड़ दो, जामा मस्जिद रे नजीक',
  },
  'e.g. Station Road, Marble Mandi, Borawar': {
    hi: 'जैसे स्टेशन रोड, मार्बल मंडी, बोरावड़',
    'hi-Latn': 'Jaise Station Road, Marble Mandi, Borawar',
    mwr: 'जियां स्टेशन रोड, मार्बल मंडी, बोरावड़',
  },
  'e.g. 50 water bottles (1 L) for a wedding, or a 14-inch marble cutting blade': {
    hi: 'जैसे शादी के लिए 50 पानी की बोतलें (1 L), या 14 इंच का मार्बल कटिंग ब्लेड',
    'hi-Latn': 'Jaise shaadi ke liye 50 paani ki bottle (1 L), ya 14-inch marble cutting blade',
    mwr: 'जियां ब्याव तांई 50 पानी री बोतल (1 L), या 14 इंच रो मार्बल कटिंग ब्लेड',
  },
  'e.g. Ceiling fan not working — capacitor replacement': {
    hi: 'जैसे छत का पंखा काम नहीं कर रहा — कैपेसिटर बदलना है',
    'hi-Latn': 'Jaise ceiling fan kaam nahi kar raha — capacitor badalna hai',
    mwr: 'जियां छत रो पंखो काम कोनी कर रह्यो — कैपेसिटर बदलणो है',
  },
  'e.g. Godown, after 5 pm today': {
    hi: 'जैसे गोदाम, आज शाम 5 बजे के बाद',
    'hi-Latn': 'Jaise godown, aaj shaam 5 baje ke baad',
    mwr: 'जियां गोदाम, आज सांझ 5 बजै पछै',
  },
  'e.g. Capacitor and fitting included, this evening': {
    hi: 'जैसे कैपेसिटर और फिटिंग सहित, आज शाम',
    'hi-Latn': 'Jaise capacitor aur fitting included, aaj shaam',
    mwr: 'जियां कैपेसिटर अर फिटिंग साथे, आज सांझ',
  },
  'e.g. Include the geyser shirt, leave it at the gate…': {
    hi: 'जैसे गीज़र वाली शर्ट भी शामिल करें, गेट पर छोड़ दें…',
    'hi-Latn': 'Jaise geyser wali shirt bhi include karein, gate par chhod dein…',
    mwr: 'जियां गीज़र आली कमीज ई जोड़ो, गेट पर छोड़ दो…',
  },
  'e.g. 5 years of electrical work, in Makrana': {
    hi: 'जैसे 5 साल का इलेक्ट्रिकल काम, मकराना में',
    'hi-Latn': 'Jaise 5 saal ka electrical kaam, Makrana me',
    mwr: 'जियां 5 साल रो इलेक्ट्रिकल काम, मकराना में',
  },
  'e.g. Ramesh Kumar': { hi: 'जैसे रमेश कुमार', 'hi-Latn': 'Jaise Ramesh Kumar', mwr: 'जियां रमेश कुमार' },
  'you@example.com': { hi: 'aap@example.com', 'hi-Latn': 'aap@example.com', mwr: 'थां@example.com' },

  'Z-Coins wallet ·': { hi: 'Z-कॉइन वॉलेट ·', 'hi-Latn': 'Z-Coins wallet ·', mwr: 'Z-कॉइन वॉलेट ·' },
  'ZAFF-IT — Need It? Zaff-It': {
    hi: 'ZAFF-IT — चाहिए? Zaff-It',
    'hi-Latn': 'ZAFF-IT — Chahiye? Zaff-It',
    mwr: 'ZAFF-IT — चाहीजै? Zaff-It',
  },
  '— ₹50 compensation mil gayi thi': {
    hi: '— ₹50 मुआवज़ा मिल चुका था',
    'hi-Latn': '— ₹50 compensation mil gayi thi',
    mwr: '— ₹50 मुआवजो मिल गयो हो',
  },
  '₹69 din · ₹99 raat (10PM–6AM)': {
    hi: '₹69 दिन · ₹99 रात (10PM–6AM)',
    'hi-Latn': '₹69 din · ₹99 raat (10PM–6AM)',
    mwr: '₹69 दिन · ₹99 रात (10PM–6AM)',
  },
  '⚠️ No-show x': { hi: '⚠️ नो-शो x', 'hi-Latn': '⚠️ No-show x', mwr: '⚠️ नो-शो x' },

  // ── Zaff Hub, Partner Onboarding, Dev Preview ──────────────────────────────
  '0% COMMISSION · 2 MIN SETUP': {
    hi: '0% कमीशन · 2 मिनट सेटअप',
    'hi-Latn': '0% Commission · 2 Min Setup',
    mwr: '0% कमीशन · 2 मिनट सेटअप',
  },
  '10-digit number': {
    hi: '10 अंकों का नंबर',
    'hi-Latn': '10-digit number',
    mwr: '10 आंख्यां रो नंबर',
  },
  'ASK ZAFFY': {
    hi: 'ZAFFY से पूछें',
    'hi-Latn': 'Ask Zaffy',
    mwr: 'ZAFFY सूं पूछो',
  },
  'Bolo ya likho: 2 kg aloo, doodh...': {
    hi: 'बोलें या लिखें: 2 kg आलू, दूध...',
    'hi-Latn': 'Bolo ya likho: 2 kg aloo, doodh...',
    mwr: 'बोलो या लिखो: 2 kg आलू, दूध...',
  },
  'DEV PREVIEW': {
    hi: 'डेव प्रीव्यू',
    'hi-Latn': 'Dev Preview',
    mwr: 'डेव प्रीव्यू',
  },
  'Dost ko bhi ₹50 off · Pehle order pe': {
    hi: 'दोस्त को भी ₹50 छूट · पहले ऑर्डर पर',
    'hi-Latn': 'Dost ko bhi ₹50 off · Pehle order pe',
    mwr: 'मीत नै ई ₹50 छूट · पैला ऑर्डर माथै',
  },
  'Invite & Earn ₹50': {
    hi: 'रेफ़र करें और ₹50 कमाएँ',
    'hi-Latn': 'Invite karein aur ₹50 kamaayein',
    mwr: 'रेफ़र करो अर ₹50 कमाओ',
  },
  'Invite →': {
    hi: 'रेफ़र करें →',
    'hi-Latn': 'Invite karein →',
    mwr: 'रेफ़र करो →',
  },
  'Koi joining fee nahi · Documents baad me': {
    hi: 'कोई जॉइनिंग शुल्क नहीं · दस्तावेज़ बाद में',
    'hi-Latn': 'Koi joining fee nahi · Documents baad me',
    mwr: 'कोई जॉइनिंग फीस कोनी · कागज पछै',
  },
  'Sirf 3 details daalein — team WhatsApp par baat karegi': {
    hi: 'बस 3 जानकारी भरें — टीम WhatsApp पर बात करेगी',
    'hi-Latn': 'Sirf 3 details daalein — team WhatsApp par baat karegi',
    mwr: 'बस 3 जानकारी भरो — टीम WhatsApp माथै बात करसी',
  },
  'Submit Karein →': {
    hi: 'सबमिट करें →',
    'hi-Latn': 'Submit karein →',
    mwr: 'जमा करो →',
  },
  'WhatsApp / Mobile Number': {
    hi: 'WhatsApp / मोबाइल नंबर',
    'hi-Latn': 'WhatsApp / Mobile Number',
    mwr: 'WhatsApp / मोबाइल नंबर',
  },
  'Zaff Hub': {
    hi: 'Zaff हब',
    'hi-Latn': 'Zaff Hub',
    mwr: 'Zaff हब',
  },
  'Zaff-It Partner Banein': {
    hi: 'Zaff-It पार्टनर बनें',
    'hi-Latn': 'Zaff-It Partner banein',
    mwr: 'Zaff-It पार्टनर बणो',
  },
  'Galat spelling bhi chal jayegi.': {
    hi: 'गलत स्पेलिंग भी चल जाएगी।',
    'hi-Latn': 'Galat spelling bhi chal jayegi.',
    mwr: 'गलत स्पेलिंग भी चाल जासी।',
  },
  'Zaff VIP — Local priority support, waived handling fees & direct request desk': {
    hi: 'Zaff VIP — लोकल प्रायोरिटी सपोर्ट, ज़ीरो हैंडलिंग फ़ीस और सीधा रिक्वेस्ट डेस्क',
    'hi-Latn': 'Zaff VIP — Local priority support, zero handling fee aur seedha request desk',
    mwr: 'Zaff VIP — खास लोकल मदद, बिना हैंडलिंग फ़ीस अर सीधो रिक्वेस्ट डेस्क',
  },
  'name@domain.com': {
    hi: 'name@domain.com',
    'hi-Latn': 'name@domain.com',
    mwr: 'name@domain.com',
  },
};
