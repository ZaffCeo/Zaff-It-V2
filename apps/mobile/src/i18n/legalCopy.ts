/**
 * Legal & Safety copy — Privacy, Terms, Data Safety, in four languages.
 *
 * ## Why this is a separate module and not six hundred lines inside `en.ts`
 *
 * `locales/en.ts` is the app's UI dictionary: short labels, buttons, headings.
 * Legal copy is a different kind of text — long, prose, reviewed, and read by
 * almost nobody but cited by everyone. Keeping it out of the UI dictionary means
 * a copy-editor can be handed one file per language instead of scrolling through
 * 650 keys to find the retention paragraph.
 *
 * It still merges into the same `TranslationDictionary`, so the runtime has one
 * lookup path and `tsc` still guarantees every key exists in every language.
 *
 * ## The rule for every sentence in here
 *
 * **A claim must be checkable in the codebase, today.**
 *
 * The previous policy said things the app does; the new one says the same things
 * more precisely plus what the app deliberately does *not* do. That second half
 * turned out to be the useful part — "we do not sell data" is only credible next
 * to "there is no ad SDK in this app", which is a fact you can check in
 * `package.json`.
 *
 * What must never appear here: a compliance claim the code cannot back. There is
 * no grievance officer appointed, so we do not claim one. There is no external
 * audit, so we do not claim one. `__tests__/legal-docs.test.ts` guards the
 * structural rules (all keys present in all languages, no forbidden promises).
 *
 * ## Tone
 *
 * Plain, second person, short sentences. A customer in Makrana reads this on a
 * 5-inch screen in daylight. Long subordinate clauses are a form of dark
 * pattern: they make text look thorough while making it impossible to find the
 * answer.
 */

/** Keys added by the legal module. Merged into each locale + the dictionary type. */
export const LEGAL_KEYS_LIST = [
  'legalLastUpdated',
  'legalContactFootnote',

  // ── Privacy ───────────────────────────────────────────────────────────────
  'legalPrivacyPromise',
  'legalPriv1Head',
  'legalPriv1Body',
  'legalPriv2Head',
  'legalPriv2Body',
  'legalPriv3Head',
  'legalPriv3Body',
  'legalPriv4Head',
  'legalPriv4Body',
  'legalPriv5Head',
  'legalPriv5Body',

  // ── Terms ─────────────────────────────────────────────────────────────────
  'legalTermsPromise',
  'legalTerms1Head',
  'legalTerms1Body',
  'legalTerms2Head',
  'legalTerms2Body',
  'legalTerms3Head',
  'legalTerms3Body',
  'legalTerms4Head',
  'legalTerms4Body',
  'legalTerms5Head',
  'legalTerms5Body',

  // ── Data Safety ───────────────────────────────────────────────────────────
  'legalDataSafetyTitle',
  'legalDataPromise',
  'legalData1Head',
  'legalData1Body',
  'legalData2Head',
  'legalData2Body',
  'legalData3Head',
  'legalData3Body',
  'legalData4Head',
  'legalData4Body',
  'legalData5Head',
  'legalData5Body',
  'legalData6Head',
  'legalData6Body',
] as const;

export type LegalCopyKey = (typeof LEGAL_KEYS_LIST)[number];
export type LegalCopy = Record<LegalCopyKey, string>;

/* ══════════════════════════════════════════════════════════════════════════
   ENGLISH
   ══════════════════════════════════════════════════════════════════════════ */
const en: LegalCopy = {
  legalLastUpdated: 'Aakhri update 26 November 2026',
  legalContactFootnote:
    'Zaff-It is operated by ZaffmIND Technology. Questions about this document? Ask in Zaffy AI Help or email care@zafftechnology.in — you will get a human reply.',

  legalPrivacyPromise: 'Your data stays yours — it is never sold, rented or profiled.',
  legalPriv1Head: 'What we collect',
  legalPriv1Body:
    'Your phone number (to sign you in), your name if you give one, delivery addresses you save, and the orders you place. That is the whole list. We do not read your contacts, your gallery, your location history or anything else on your phone.',
  legalPriv2Head: 'Why we collect it',
  legalPriv2Body:
    'To deliver your order, to show your order history, and to let you recover your account. Nothing else. We do not use your data to build an advertising profile, and we do not sell it to anyone — there is no analytics vendor and no advertising SDK inside this app.',
  legalPriv3Head: 'Who can see it',
  legalPriv3Body:
    'You, and the one store fulfilling your order (the items and the delivery address only — never your phone number in full). Our delivery rider sees the address and a masked number that only works for that delivery. Nobody else at Zaff-It can read your order history.',
  legalPriv4Head: 'How long we keep it',
  legalPriv4Body:
    'Order records are kept for as long as tax law requires. Your profile, addresses and wallet are deleted the moment you delete your account — not archived, not anonymised and kept, deleted. Deletion is immediate and there is no recovery window.',
  legalPriv5Head: 'Your rights',
  legalPriv5Body:
    'Under the DPDP Act 2023 you can see your data, correct it, or delete it. All three are buttons in this app, not an email form: your details are on this screen, your addresses are in Address Book, and Delete Account is at the bottom of this screen.',

  legalTermsPromise:
    'A fair-rules summary for buyers, sellers and riders — written to be read, not to be skipped.',
  legalTerms1Head: 'What Zaff-It is',
  legalTerms1Body:
    'Zaff-It is a hyperlocal marketplace. Shops in Makrana list their own products and are responsible for quality, pricing and fulfilment. We connect you to them, take the order, and get it to your door.',
  legalTerms2Head: 'Pricing and payment',
  legalTerms2Body:
    'Prices are set by each store and shown before you pay. Delivery fees and any platform fee are itemised at checkout — nothing is added afterwards. Cash on delivery is available; for cash orders the rider verifies the amount at the door.',
  legalTerms3Head: 'Cancellation and refunds',
  legalTerms3Body:
    'You can cancel free until a store accepts your order; after that, contact support. If an item is missing, damaged or wrong, raise it from the order screen within 24 hours and we refund to your wallet or your original payment method. Refunds are processed within 48 hours.',
  legalTerms4Head: 'Z-Coins ke niyam',
  legalTerms4Body:
    'Z-Coins are a loyalty reward, not money. They redeem at 10 coins = ₹1, up to 10% of an order excluding fees. They cannot be transferred, withdrawn or exchanged for cash, and they expire as shown on the Wallet screen.',
  legalTerms5Head: 'Kya karna theek hai, kya nahi',
  legalTerms5Body:
    'Do not place fake orders, abuse a rider, or list prohibited items as a seller. Accounts that do are suspended. We will tell you why, and you can appeal by replying to that message.',

  legalDataSafetyTitle: 'Data Safety & Account Deletion',
  legalDataPromise: 'Private by default · encrypted in transit · deleted when you ask.',
  legalData1Head: 'Data encryption',
  legalData1Body:
    'Everything you send travels over HTTPS. Your sign-in is remembered on this device only, in this device’s protected storage — never in ordinary app storage — and it renews itself automatically. Card details never reach our servers at all; our payment gateway takes them in its own secure flow.',
  legalData2Head: 'What is never collected',
  legalData2Body:
    'No contacts, no photos, no SMS, no call logs, no background location. The app asks for location only while you are placing an order, to find your delivery zone, and you can type an address instead.',
  legalData3Head: 'Who processes it',
  legalData3Body:
    'A cloud hosting provider stores your account data and handles sign-in, and a payment gateway processes payments. Both work for us under contract as processors — they cannot use your data for their own purposes, and the current list of these providers is given in the Privacy Policy on our website.',
  legalData4Head: 'Security kaise rakhi jaati hai',
  legalData4Body:
    'Your account can only ever read its own data. That rule is enforced at the storage layer, not by hiding buttons in the app — so it holds even if the app is modified. Admin actions are logged, and nobody at Zaff-It can browse customer records.',
  legalData5Head: 'Deleting your data',
  legalData5Body:
    'Delete Account removes your profile, addresses, wallet balance and ZaffID, and revokes your sessions immediately. A confirmation is shown before anything is deleted, and the action cannot be undone — which is the point.',
  legalData6Head: 'Where our product information comes from',
  legalData6Body:
    'Pack details, barcodes and some product photographs come from Open Food Facts — an open, community-maintained food database — used under the Open Database Licence, with its images under CC BY-SA. Where a detail does not match the pack in your hand, we correct or replace it: write to care@zafftechnology.in and it is fixed.',
};

/* ══════════════════════════════════════════════════════════════════════════
   HINDI (Devanagari)
   ══════════════════════════════════════════════════════════════════════════ */
const hi: LegalCopy = {
  legalLastUpdated: 'अंतिम अद्यतन 26 नवंबर 2026',
  legalContactFootnote:
    'Zaff-It को ZaffmIND Technology चलाती है। इस दस्तावेज़ पर सवाल है? Zaffy AI Help में पूछें या care@zafftechnology.in पर लिखें — जवाब एक इंसान देगा।',

  legalPrivacyPromise:
    'आपका डेटा आपका ही रहता है — कभी बेचा, किराए पर नहीं दिया, प्रोफ़ाइल नहीं बनाया जाता।',
  legalPriv1Head: 'हम क्या इकट्ठा करते हैं',
  legalPriv1Body:
    'आपका फ़ोन नंबर (साइन इन के लिए), आपका नाम अगर आप देते हैं, आपके सेव किए पते, और आपके ऑर्डर। बस इतना ही। हम आपके कॉन्टैक्ट, गैलरी, लोकेशन हिस्ट्री या फ़ोन की कोई और चीज़ नहीं पढ़ते।',
  legalPriv2Head: 'हम इसे क्यों इकट्ठा करते हैं',
  legalPriv2Body:
    'आपका ऑर्डर पहुँचाने, ऑर्डर हिस्ट्री दिखाने और आपका अकाउंट वापस पाने के लिए। और कुछ नहीं। हम इससे विज्ञापन प्रोफ़ाइल नहीं बनाते और इसे किसी को नहीं बेचते — इस ऐप में कोई एनालिटिक्स वेंडर और कोई विज्ञापन SDK नहीं है।',
  legalPriv3Head: 'इसे कौन देख सकता है',
  legalPriv3Body:
    'आप, और वह एक दुकान जो आपका ऑर्डर पूरा करती है (सिर्फ़ सामान और पता — आपका पूरा फ़ोन नंबर कभी नहीं)। हमारा राइडर पता और एक छिपा नंबर देखता है जो सिर्फ़ उसी डिलीवरी के लिए चलता है। Zaff-It में कोई और आपकी ऑर्डर हिस्ट्री नहीं पढ़ सकता।',
  legalPriv4Head: 'हम इसे कितने समय रखते हैं',
  legalPriv4Body:
    'ऑर्डर रिकॉर्ड जितने समय कर कानून कहता है, रखे जाते हैं। आपकी प्रोफ़ाइल, पते और वॉलेट उसी पल हट जाते हैं जब आप अकाउंट डिलीट करते हैं — आर्काइव नहीं, छुपाकर नहीं रखे जाते, हट जाते हैं। डिलीट तुरंत होता है और वापस नहीं आता।',
  legalPriv5Head: 'आपके अधिकार',
  legalPriv5Body:
    'DPDP अधिनियम 2023 के तहत आप अपना डेटा देख सकते हैं, सुधार सकते हैं, या हटा सकते हैं। तीनों इस ऐप में बटन हैं, ईमेल फ़ॉर्म नहीं: आपकी जानकारी इसी स्क्रीन पर है, पते Address Book में हैं, और Delete Account इस स्क्रीन के नीचे है।',

  legalTermsPromise: 'खरीदार, दुकानदार और राइडर के लिए साफ़ नियम — पढ़ने के लिए लिखे गए, छोड़ने के लिए नहीं।',
  legalTerms1Head: 'Zaff-It क्या है',
  legalTerms1Body:
    'Zaff-It एक हाइपरलोकल मार्केटप्लेस है। मकराना की दुकानें अपना सामान खुद लिस्ट करती हैं और गुणवत्ता, कीमत और पूर्ति के लिए ज़िम्मेदार हैं। हम आपको उनसे जोड़ते हैं, ऑर्डर लेते हैं और आपके दरवाज़े तक पहुँचाते हैं।',
  legalTerms2Head: 'कीमत और भुगतान',
  legalTerms2Body:
    'कीमतें हर दुकान तय करती है और भुगतान से पहले दिखाई जाती हैं। डिलीवरी फ़ीस और कोई भी प्लेटफ़ॉर्म फ़ीस चेकआउट पर अलग-अलग दिखती है — बाद में कुछ नहीं जोड़ा जाता। कैश ऑन डिलीवरी उपलब्ध है; कैश ऑर्डर में राइडर दरवाज़े पर रकम जाँचता है।',
  legalTerms3Head: 'रद्दीकरण और रिफ़ंड',
  legalTerms3Body:
    'जब तक दुकान ऑर्डर स्वीकार नहीं करती, आप मुफ़्त रद्द कर सकते हैं; उसके बाद सपोर्ट से बात करें। सामान गायब, खराब या गलत हो तो 24 घंटे के भीतर ऑर्डर स्क्रीन से शिकायत करें — हम आपके वॉलेट या मूल भुगतान माध्यम में रिफ़ंड करते हैं। रिफ़ंड 48 घंटे में पूरा होता है।',
  legalTerms4Head: 'Z-Coins',
  legalTerms4Body:
    'Z-Coins एक लॉयल्टी इनाम हैं, पैसा नहीं। 10 कॉइन = ₹1, ऑर्डर के 10% तक (फ़ीस छोड़कर)। इन्हें ट्रांसफ़र, निकाला या कैश में बदला नहीं जा सकता, और वॉलेट स्क्रीन पर दिखाई गई तारीख़ पर समाप्त हो जाते हैं।',
  legalTerms5Head: 'स्वीकार्य उपयोग',
  legalTerms5Body:
    'फ़र्ज़ी ऑर्डर न करें, राइडर से दुर्व्यवहार न करें, और दुकानदार के रूप में मना सामान लिस्ट न करें। ऐसा करने वाले अकाउंट निलंबित होते हैं। हम कारण बताएँगे, और आप उसी संदेश का जवाब देकर अपील कर सकते हैं।',

  legalDataSafetyTitle: 'डेटा सुरक्षा',
  legalDataPromise: 'डिफ़ॉल्ट रूप से निजी · ट्रांज़िट में एन्क्रिप्टेड · माँगने पर मिटा दिया जाता है।',
  legalData1Head: 'एन्क्रिप्शन',
  legalData1Body:
    'आप जो भी भेजते हैं वह HTTPS से जाता है। आपका साइन-इन सिर्फ़ इस डिवाइस पर, इस डिवाइस की सुरक्षित स्टोरेज में याद रहता है — सामान्य ऐप स्टोरेज में नहीं — और अपने आप रिन्यू होता है। कार्ड की जानकारी हमारे सर्वर तक कभी नहीं पहुँचती; हमारा पेमेंट गेटवे उसे अपने सुरक्षित फ़्लो में लेता है।',
  legalData2Head: 'क्या कभी नहीं इकट्ठा किया जाता',
  legalData2Body:
    'कोई कॉन्टैक्ट नहीं, फ़ोटो नहीं, SMS नहीं, कॉल लॉग नहीं, बैकग्राउंड लोकेशन नहीं। ऐप लोकेशन सिर्फ़ ऑर्डर करते समय माँगता है, आपका डिलीवरी ज़ोन खोजने के लिए, और आप पता टाइप भी कर सकते हैं।',
  legalData3Head: 'डेटा कौन प्रोसेस करता है',
  legalData3Body:
    'एक क्लाउड होस्टिंग प्रोवाइडर आपका खाता डेटा रखता है और साइन-इन संभालता है, और एक पेमेंट गेटवे भुगतान प्रोसेस करता है। दोनों अनुबंध के तहत हमारे लिए प्रोसेसर की तरह काम करते हैं — वे आपके डेटा का अपना इस्तेमाल नहीं कर सकते, और इन प्रोवाइडर की मौजूदा सूची हमारी वेबसाइट की प्राइवेसी पॉलिसी में दी गई है।',
  legalData4Head: 'सुरक्षा नियंत्रण',
  legalData4Body:
    'आपका अकाउंट सिर्फ़ अपना डेटा पढ़ सकता है — यह डेटाबेस खुद लागू करता है, ऐप में बटन छिपाकर नहीं। एडमिन क्रियाएँ लॉग होती हैं, और Zaff-It में कोई भी ग्राहक रिकॉर्ड नहीं देख सकता।',
  legalData5Head: 'अपना डेटा हटाना',
  legalData5Body:
    'Delete Account आपकी प्रोफ़ाइल, पते, वॉलेट बैलेंस और ZaffID हटा देता है, और आपके सेशन तुरंत रद्द कर देता है। कुछ भी हटने से पहले पुष्टि दिखाई जाती है, और यह क्रिया वापस नहीं हो सकती — यही उद्देश्य है।',
  legalData6Head: 'हमारी उत्पाद जानकारी कहाँ से आती है',
  legalData6Body:
    'पैक की जानकारी, बारकोड और कुछ उत्पाद फ़ोटो Open Food Facts से आते हैं — एक खुला, समुदाय द्वारा संभाला गया खाने का डेटाबेस — जिसका उपयोग Open Database Licence के तहत और तस्वीरें CC BY-SA के तहत होता है। जो जानकारी आपके हाथ में रखे पैक से मेल न खाए, हम उसे ठीक या बदल देते हैं: care@zafftechnology.in पर लिखिए, सुधार हो जाएगा।',
};

/* ══════════════════════════════════════════════════════════════════════════
   HINGLISH (Latin script)
   ══════════════════════════════════════════════════════════════════════════ */
const hiLatn: LegalCopy = {
  legalLastUpdated: 'Last updated 26 November 2026',
  legalContactFootnote:
    'Zaff-It ko ZaffmIND Technology chalati hai. Is document pe sawaal hai? Zaffy AI Help me poochho ya care@zafftechnology.in par likho — jawab ek insaan dega.',

  legalPrivacyPromise: 'Aapka data aapka hi rehta hai — kabhi becha ya kiraye pe nahi diya jaata.',
  legalPriv1Head: 'Hum kya collect karte hain',
  legalPriv1Body:
    'Aapka phone number (sign in ke liye), aapka naam agar aap dete ho, aapke saved addresses, aur aapke orders. Bas itna hi. Hum aapke contacts, gallery, location history ya phone ki koi aur cheez nahi padhte.',
  legalPriv2Head: 'Kyun collect karte hain',
  legalPriv2Body:
    'Aapka order pahunchane, order history dikhane, aur account recover karne ke liye. Aur kuch nahi. Hum isse advertising profile nahi banate aur kisi ko nahi bechte — is app me koi analytics vendor aur koi ads SDK nahi hai.',
  legalPriv3Head: 'Kaun dekh sakta hai',
  legalPriv3Body:
    'Aap, aur wo ek dukaan jo aapka order poora karti hai (sirf saamaan aur address — aapka poora phone number kabhi nahi). Hamara rider address aur ek masked number dekhta hai jo sirf usi delivery ke liye chalta hai. Zaff-It me koi aur aapki order history nahi padh sakta.',
  legalPriv4Head: 'Kitne time rakhte hain',
  legalPriv4Body:
    'Order records jitna tax law kehta hai, rakhe jaate hain. Aapki profile, addresses aur wallet usi pal hat jaate hain jab aap account delete karte ho — archive nahi, chhupakar nahi, hat jaate hain. Delete turant hota hai aur wapas nahi aata.',
  legalPriv5Head: 'Aapke adhikaar',
  legalPriv5Body:
    'DPDP Act 2023 ke tahat aap apna data dekh sakte ho, sudhaar sakte ho, ya hata sakte ho. Teenon is app me button hain, email form nahi: aapki detail isi screen pe, addresses Address Book me, aur Delete Account is screen ke neeche.',

  legalTermsPromise:
    'Buyer, dukaandaar aur rider ke liye saaf niyam — padhne ke liye likhe, chhodne ke liye nahi.',
  legalTerms1Head: 'Zaff-It kya hai',
  legalTerms1Body:
    'Zaff-It ek hyperlocal marketplace hai. Makrana ki dukaanein apna saamaan khud list karti hain aur quality, price aur fulfilment ke liye zimmedaar hain. Hum aapko unse jodte hain, order lete hain aur aapke darwaze tak pahunchate hain.',
  legalTerms2Head: 'Price aur payment',
  legalTerms2Body:
    'Prices har dukaan tay karti hai aur payment se pehle dikhte hain. Delivery fee aur koi bhi platform fee checkout pe alag-alag dikhti hai — baad me kuch nahi judta. Cash on delivery available hai; cash order me rider darwaze pe rakam check karta hai.',
  legalTerms3Head: 'Cancel aur refund',
  legalTerms3Body:
    'Jab tak dukaan order accept nahi karti, aap free cancel kar sakte ho; uske baad support se baat karo. Saamaan missing, kharab ya galat ho to 24 ghante ke andar order screen se complain karo — hum aapke wallet ya original payment method me refund karte hain. Refund 48 ghante me pura hota hai.',
  legalTerms4Head: 'Z-Coins',
  legalTerms4Body:
    'Z-Coins ek loyalty reward hain, paisa nahi. 10 coin = ₹1, order ke 10% tak (fees chhodkar). Inhe transfer, withdraw ya cash me badla nahi ja sakta, aur Wallet screen pe dikhi date pe expire ho jaate hain.',
  legalTerms5Head: 'Acceptable use',
  legalTerms5Body:
    'Fake order mat karo, rider se durvyavhaar mat karo, aur dukaandaar ke roop me mana saamaan list mat karo. Aisa karne wale accounts suspend hote hain. Hum kaaran batayenge, aur aap usi message ka jawab dekar appeal kar sakte ho.',

  legalDataSafetyTitle: 'Data Safety',
  legalDataPromise: 'Default se private · transit me encrypted · maangne pe delete.',
  legalData1Head: 'Encryption',
  legalData1Body:
    'Aap jo bhi bhejte ho wo HTTPS se jaata hai. Aapka sign-in sirf is device par, is device ki surakshit storage me yaad rehta hai — normal app storage me nahi — aur apne aap renew hota hai. Card ki detail hamare server tak kabhi nahi pahunchti; hamara payment gateway use apne secure flow me leta hai.',
  legalData2Head: 'Kya kabhi collect nahi hota',
  legalData2Body:
    'Koi contacts nahi, photos nahi, SMS nahi, call logs nahi, background location nahi. App location sirf order karte waqt maangta hai, aapka delivery zone dhoondhne ke liye, aur aap address type bhi kar sakte ho.',
  legalData3Head: 'Data kaun process karta hai',
  legalData3Body:
    'Ek cloud hosting provider aapka account data rakhta hai aur sign-in sambhalta hai, aur ek payment gateway payment process karta hai. Dono contract ke tahat hamare liye processor hain — wo aapke data ka apna use nahi kar sakte, aur in providers ki maujooda list hamari website ki Privacy Policy me di gayi hai.',
  legalData4Head: 'Security controls',
  legalData4Body:
    'Aapka account sirf apna data padh sakta hai. Ye niyam storage layer par lagu hota hai, app me button chhupa kar nahi — isliye app badalne par bhi lagu rehta hai. Admin actions log hote hain, aur Zaff-It me koi bhi customer record nahi dekh sakta.',
  legalData5Head: 'Apna data delete karna',
  legalData5Body:
    'Delete Account aapki profile, addresses, wallet balance aur ZaffID hata deta hai, aur aapke sessions turant revoke kar deta hai. Kuch bhi delete hone se pehle confirmation dikhti hai, aur ye action wapas nahi ho sakta — yahi maqsad hai.',
  legalData6Head: 'Hamari product jaankari kahan se aati hai',
  legalData6Body:
    'Pack ki jaankari, barcode aur kuch product photos Open Food Facts se aati hain — ek khula, community se chalta khane ka database — Open Database Licence ke tahat, aur photos CC BY-SA ke tahat. Jo jaankari aapke haath me rakhe pack se match na kare, hum use theek ya badal dete hain: care@zafftechnology.in par likhiye, sudhaar ho jaayega.',
};

/* ══════════════════════════════════════════════════════════════════════════
   MARWARI
   ══════════════════════════════════════════════════════════════════════════ */
const mwr: LegalCopy = {
  legalLastUpdated: 'अंतिम अद्यतन 26 नवंबर 2026',
  legalContactFootnote:
    'Zaff-It नै ZaffmIND Technology चलावै। इण दस्तावेज पे सवाल है? Zaffy AI Help में पूछो या care@zafftechnology.in पर लिखो — जवाब एक माणस देसी।',

  legalPrivacyPromise: 'थारो डेटा थारो ही रहवै — कदै बेच्यो, किराये पे नीं दियो, प्रोफाइल नीं बणावै।',
  legalPriv1Head: 'हम कांई जमा कराँ',
  legalPriv1Body:
    'थारो फोन नंबर (साइन इन खातर), थारो नाम जे देवो तो, थारा सेव कर्या पता, अर थारा ऑर्डर। बस इतरो ही। हम थारा कॉन्टैक्ट, गैलरी, लोकेशन हिस्ट्री या फोन री कोई और चीज नीं पढ़ाँ।',
  legalPriv2Head: 'कांई खातर जमा कराँ',
  legalPriv2Body:
    'थारो ऑर्डर पौंचावण, ऑर्डर हिस्ट्री दिखावण अर अकाउंट वापस पावण खातर। और कांई नीं। हम इणसूं विज्ञापन प्रोफाइल नीं बणावाँ अर किसी नै नीं बेचाँ — इण ऐप में कोई एनालिटिक्स वेंडर अर कोई विज्ञापन SDK कोनी।',
  legalPriv3Head: 'इणनै कुण देख सकै',
  legalPriv3Body:
    'थां, अर वो एक दुकान जिण थारो ऑर्डर पूरो करै (सिरफ सामान अर पतो — थारो पूरो फोन नंबर कदै नीं)। हमारो राइडर पतो अर एक छिपो नंबर देखै जो सिरफ उणी डिलीवरी खातर चालै। Zaff-It में कोई और थारी ऑर्डर हिस्ट्री नीं पढ़ सकै।',
  legalPriv4Head: 'कितरो समां राखाँ',
  legalPriv4Body:
    'ऑर्डर रिकॉर्ड जितरो समां कर कानून कैवै, राख्या जावै। थारी प्रोफाइल, पता अर वॉलेट उणी पल हट जावै जद थां अकाउंट डिलीट करो — आर्काइव नीं, छुपाकर नीं, हट जावै। डिलीट तुरंत होवै अर वापस नीं आवै।',
  legalPriv5Head: 'थारा अधिकार',
  legalPriv5Body:
    'DPDP अधिनियम 2023 रै तहत थां थारो डेटा देख सको, सुधार सको, या हटा सको। तीनों इण ऐप में बटन हैं, ईमेल फॉर्म कोनी: थारी जाणकारी इणी स्क्रीन पे है, पता Address Book में हैं, अर Delete Account इण स्क्रीन रै नीचे है।',

  legalTermsPromise: 'खरीदार, दुकानदार अर राइडर खातर साफ नियम — पढ़ण खातर लिख्या, छोड़ण खातर नीं।',
  legalTerms1Head: 'Zaff-It कांई है',
  legalTerms1Body:
    'Zaff-It एक हाइपरलोकल मार्केटप्लेस है। मकराना री दुकानां आपरो सामान खुद लिस्ट करै अर गुणवत्ता, कीमत अर पूर्ति री जिम्मेदार है। हम थांने उणसूं जोड़ाँ, ऑर्डर लेवाँ अर थारे दरवाजे तांई पौंचावाँ।',
  legalTerms2Head: 'कीमत अर भुगतान',
  legalTerms2Body:
    'कीमतां हर दुकान तय करै अर भुगतान सूं पैली दिखै। डिलीवरी फीस अर कोई प्लेटफॉर्म फीस चेकआउट पे अलग-अलग दिखै — बाद में कांई नीं जुड़ै। कैश ऑन डिलीवरी उपलब्ध है; कैश ऑर्डर में राइडर दरवाजे पे रकम जांचै।',
  legalTerms3Head: 'रद्द अर रिफंड',
  legalTerms3Body:
    'जद तांई दुकान ऑर्डर स्वीकार नीं करै, थां मुफत रद्द कर सको; उणसूं बाद सपोर्ट सूं बात करो। सामान गायब, खराब या गलत हो तो 24 घंटा में ऑर्डर स्क्रीन सूं शिकायत करो — हम थारे वॉलेट या मूल भुगतान माध्यम में रिफंड कराँ। रिफंड 48 घंटा में पूरो होवै।',
  legalTerms4Head: 'Z-Coins',
  legalTerms4Body:
    'Z-Coins एक लॉयल्टी इनाम हैं, पैसो कोनी। 10 कॉइन = ₹1, ऑर्डर रै 10% तांई (फीस छोड़कर)। इणने ट्रांसफर, काढ़ो या कैश में बदलो नीं जा सकै, अर वॉलेट स्क्रीन पे दिखाई तारीख पे खतम हो जावै।',
  legalTerms5Head: 'स्वीकार्य उपयोग',
  legalTerms5Body:
    'फर्जी ऑर्डर मत करो, राइडर सूं दुर्व्यवहार मत करो, अर दुकानदार रै रूप में मना सामान लिस्ट मत करो। ऐसो करण वाला अकाउंट निलंबित होवै। हम कारण बतावाँ, अर थां उणी संदेश रो जवाब देकर अपील कर सको।',

  legalDataSafetyTitle: 'डेटा सुरक्षा',
  legalDataPromise: 'डिफॉल्ट सूं निजी · ट्रांजिट में एन्क्रिप्टेड · मांगण पे मिटा दियो जावै।',
  legalData1Head: 'एन्क्रिप्शन',
  legalData1Body:
    'थां जो भी भेजो वो HTTPS सूं जावै। थारो साइन-इन सिर्फ इस डिवाइस पर, इस डिवाइस री सुरक्षित स्टोरेज में याद रहवै — सामान्य ऐप स्टोरेज में कोनी — अर आपरै आप रिन्यू होवै। कार्ड री जाणकारी म्हारे सर्वर तांई कदै नीं पौंचै; म्हारो पेमेंट गेटवे उणने आपरे सुरक्षित फ्लो में लेवै।',
  legalData2Head: 'कांई कदै जमा नीं होवै',
  legalData2Body:
    'कोई कॉन्टैक्ट कोनी, फोटो कोनी, SMS कोनी, कॉल लॉग कोनी, बैकग्राउंड लोकेशन कोनी। ऐप लोकेशन सिरफ ऑर्डर करता वक्त मांगै, थारो डिलीवरी जोन खोजण खातर, अर थां पतो टाइप भी कर सको।',
  legalData3Head: 'डेटा कुण प्रोसेस करै',
  legalData3Body:
    'एक क्लाउड होस्टिंग प्रोवाइडर थारो खाता डेटा राखै अर साइन-इन सांभालै, अर एक पेमेंट गेटवे भुगतान प्रोसेस करै। दोनों अनुबंध रै तहत म्हारे लिए प्रोसेसर हैं — वे थारे डेटा रो आपरो इस्तेमाल कोनी कर सकै, अर इन प्रोवाइडर री मौजूदा लिस्ट म्हारी वेबसाइट री प्राइवेसी पॉलिसी में दी गई है।',
  legalData4Head: 'सुरक्षा नियंत्रण',
  legalData4Body:
    'थारो अकाउंट सिरफ आपरो डेटा पढ़ सकै — यो डेटाबेस खुद लागू करै, ऐप में बटन छिपाकर नीं। एडमिन क्रिया लॉग होवै, अर Zaff-It में कोई भी ग्राहक रिकॉर्ड नीं देख सकै।',
  legalData5Head: 'आपरो डेटा हटावणो',
  legalData5Body:
    'Delete Account थारी प्रोफाइल, पता, वॉलेट बैलेंस अर ZaffID हटा देसी, अर थारा सेशन तुरंत रद्द कर देसी। कांई भी हटण सूं पैली पुष्टि दिखै, अर यो क्रिया वापस नीं हो सकै — यही मकसद है।',
  legalData6Head: 'हमारी उत्पाद जाणकारी कठे सूं आवे है',
  legalData6Body:
    'पैक री जाणकारी, बारकोड अर कांई उत्पाद फोटो Open Food Facts सूं आवे है — इक खुल्लो, समुदाय सूं चाल्लो खाणे रो डेटाबेस — जिको उपयोग Open Database Licence रे तहत अर तस्वीरां CC BY-SA रे तहत होवे है। जिको जाणकारी थांरे हाथ में धरियो पैक सूं मेल न खावे, हम उणे ठीक या बदल देईं: care@zafftechnology.in पर लिखो, सुधार हो जासी.',
};

/** All four languages, keyed by locale. */
export const LEGAL_COPY = { en, hi, 'hi-Latn': hiLatn, mwr } as const;
