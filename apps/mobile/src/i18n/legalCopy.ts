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
  legalLastUpdated: 'Last updated 29 December 2026',
  legalContactFootnote:
    'Zaff-It is operated by ZaffmIND Technology, Marble Mandi Road, Makrana, Rajasthan 341505. Grievance & Privacy Desk: care@zafftechnology.in (48h acknowledgement, 30-day resolution SLA) or Ask Zaffy AI Help.',

  legalPrivacyPromise: 'Your data stays yours — never sold, rented, or used for ad tracking.',
  legalPriv1Head: 'What we collect',
  legalPriv1Body:
    'Your phone number or email (OTP sign-in), optional name, delivery addresses you save, order history, and photos you explicitly upload (Parchi lists, prescriptions, ReUse/Property photos, or Seller/Rider KYC documents). Foreground location is used only with your permission during delivery checks or active rider shifts.',
  legalPriv2Head: 'Why we collect it',
  legalPriv2Body:
    'To deliver your orders, verify partner KYC, run in-app support, and fix software crashes (using minimal first-party event logs and crash diagnostics when enabled). There is no third-party advertising SDK inside this app, and we never sell user data.',
  legalPriv3Head: 'Who can see it',
  legalPriv3Body:
    'You, and the fulfilling neighborhood shop (items and drop address only). Assigned delivery partners view the drop destination and order handover flow. ReUse/Property posts show only the item and city locality you choose to publish.',
  legalPriv4Head: 'How long we keep it',
  legalPriv4Body:
    'Deleting your account clears your saved addresses, credentials, and profile details immediately and closes any owned seller store. Where Indian tax or accounting law requires retaining historical orders, ReUse deals, or COD settlement records, direct identity fields are replaced with "Deleted User".',
  legalPriv5Head: 'Your rights',
  legalPriv5Body:
    'Under the DPDP Act 2023 you can inspect your profile, edit saved details, export/request support, or delete your account directly in-app across Customer, Seller, and Rider apps, or via our online Account Deletion page.',

  legalTermsPromise:
    'Clear marketplace rules for buyers, neighborhood stores, service providers, and delivery partners.',
  legalTerms1Head: 'What Zaff-It is',
  legalTerms1Body:
    'Zaff-It is a hyperlocal marketplace operated by ZaffmIND Technology. Local merchants list their own products and are responsible for pricing, stock accuracy, applicable licenses, and order fulfilment. ZAFF-IT is not an emergency medical provider; prescription medicines require valid prescription verification.',
  legalTerms2Head: 'Pricing and payment',
  legalTerms2Body:
    'Prices are set by each store and displayed prior to payment. Delivery and handling fees are itemised before checkout confirmation. UPI and Cash on Delivery (where eligible) are supported.',
  legalTerms3Head: 'Cancellation and refunds',
  legalTerms3Body:
    'Free cancellation is available until the shop accepts your order. For missing, damaged, or wrong items, report from your order screen within 24 hours. Verified refunds are processed to your original payment method or wallet within 48 hours.',
  legalTerms4Head: 'Z-Coins Loyalty Rules',
  legalTerms4Body:
    'Z-Coins are marketplace loyalty rewards (10 Z-Coins = ₹1), redeemable up to 10% of product value excluding fees. Earned/bonus coins expire after 90 days; refunded coins expire after 180 days. Coins have no cash withdrawal value.',
  legalTerms5Head: 'Acceptable & Community Use',
  legalTerms5Body:
    'Do not place fake orders, abuse partners or riders, list prohibited/counterfeit goods, or post harassing content. You can report or block abusive users/listings directly in ReUse, Property, Services, and Reviews.',

  legalDataSafetyTitle: 'Data Safety & Account Deletion',
  legalDataPromise: 'Encrypted in transit · zero ad SDKs · in-app deletion across all variants.',
  legalData1Head: 'Data encryption',
  legalData1Body:
    'All traffic uses HTTPS/TLS. Auth sign-in details stay in encrypted secure device storage. Card and UPI credentials are handled inside our certified payment gateway partner flow and never touch Zaff-It storage.',
  legalData2Head: 'Permission boundaries',
  legalData2Body:
    'Camera, gallery, and foreground location are requested only after clear in-app disclosure when you tap scan, photo attach, delivery availability, or rider shift tracking. No contacts or SMS inbox are read, and no background location runs on Customer/Seller apps.',
  legalData3Head: 'Service processors',
  legalData3Body:
    'Contracted service providers handle account authentication and storage, UPI and card clearing, media delivery, and optional crash diagnostics under strict confidentiality. Updated disclosures are published at https://zaff-it-v2.ripplebitceo.workers.dev/privacy-policy.',
  legalData4Head: 'Security & Isolation Controls',
  legalData4Body:
    'Strict database access policies ensure each account reads only its own records. Partner payouts, admin moderation, and KYC reviews are audit-logged.',
  legalData5Head: 'Deleting your data',
  legalData5Body:
    'Confirming Delete Account signs you out, clears local data, deletes addresses, closes owned stores, and either removes your account or permanently anonymizes tax-mandated transaction references. Also available online at https://zaff-it-v2.ripplebitceo.workers.dev/account-deletion.',
  legalData6Head: 'Product & Label Information',
  legalData6Body:
    'Selected pack nutrition/metadata references Open Food Facts (ODbL, images CC BY-SA) alongside merchant catalog submissions. Report any label discrepancy to care@zafftechnology.in.',
};

/* ══════════════════════════════════════════════════════════════════════════
   HINDI (Devanagari)
   ══════════════════════════════════════════════════════════════════════════ */
const hi: LegalCopy = {
  legalLastUpdated: 'अंतिम अद्यतन 29 दिसंबर 2026',
  legalContactFootnote:
    'Zaff-It को ZaffmIND Technology, मार्बल मंडी रोड, मकराना 341505 चलाती है। शिकायत व गोपनीयता डेस्क: care@zafftechnology.in (48 घंटे में पावती, 30 दिन में समाधान) या Zaffy AI Help।',

  legalPrivacyPromise:
    'आपका डेटा आपका ही रहता है — कभी बेचा, किराए पर नहीं दिया जाता और न ही विज्ञापन ट्रैकिंग होती है।',
  legalPriv1Head: 'हम क्या इकट्ठा करते हैं',
  legalPriv1Body:
    'आपका फ़ोन या ईमेल (OTP लॉगिन), वैकल्पिक नाम, सेव पते, ऑर्डर इतिहास, और केवल वे फ़ोटो जो आप खुद अपलोड करते हैं (पर्ची, पर्चा, ReUse/प्रॉपर्टी फ़ोटो या Seller/Rider दस्तावेज़)। फोरग्राउंड लोकेशन आपकी अनुमति के बाद केवल डिलीवरी जांच या सक्रिय राइडर शिफ्ट में ली जाती है।',
  legalPriv2Head: 'हम इसे क्यों इकट्ठा करते हैं',
  legalPriv2Body:
    'ऑर्डर पहुँचाने, पार्टनर सत्यापन, इन-ऐप सहायता और क्रैश/ऐप बग ठीक करने (सीमित फ़र्स्ट-पार्टी इवेंट और क्रैश लॉग द्वारा) के लिए। इस ऐप में कोई थर्ड-पार्टी विज्ञापन SDK नहीं है और हम डेटा कभी नहीं बेचते।',
  legalPriv3Head: 'इसे कौन देख सकता है',
  legalPriv3Body:
    'आप, और आपका ऑर्डर पूरा करने वाली दुकान (सिर्फ़ सामान और पता)। डिलीवरी पार्टनर ड्रॉप स्थान और हैंडओवर प्रक्रिया देखते हैं। ReUse/प्रॉपर्टी पोस्ट में केवल आपका चुना हुआ विवरण और शहर दिखता है।',
  legalPriv4Head: 'हम इसे कितने समय रखते हैं',
  legalPriv4Body:
    'अकाउंट डिलीट करने पर पते, लॉगिन पहचान और प्रोफ़ाइल तुरंत साफ़ हो जाती है तथा स्वामित्व वाली दुकानें बंद हो जाती हैं। कर/GST कानून के लिए ज़रूरी पुराने ऑर्डर या हिसाब में सीधी पहचान हटाकर "Deleted User" रखा जाता है।',
  legalPriv5Head: 'आपके अधिकार',
  legalPriv5Body:
    'DPDP अधिनियम 2023 के तहत आप Customer, Seller और Rider ऐप में अपनी जानकारी देख, बदल या तुरंत डिलीट कर सकते हैं, अथवा ऑनलाइन Account Deletion पेज का उपयोग कर सकते हैं।',

  legalTermsPromise: 'खरीदार, दुकानदार, सेवा प्रदाता और राइडर के लिए स्पष्ट व निष्पक्ष नियम।',
  legalTerms1Head: 'Zaff-It क्या है',
  legalTerms1Body:
    'Zaff-It, ZaffmIND Technology द्वारा संचालित हाइपरलोकल मार्केटप्लेस है। स्थानीय दुकानें अपनी कीमत, स्टॉक और लाइसेंस के लिए स्वयं ज़िम्मेदार हैं। ZAFF-IT आपातकालीन चिकित्सा सेवा नहीं है; प्रिस्क्रिप्शन दवाओं के लिए वैध पर्चा आवश्यक है।',
  legalTerms2Head: 'कीमत और भुगतान',
  legalTerms2Body:
    'कीमतें दुकान तय करती है और भुगतान से पहले दिखती हैं। डिलीवरी व हैंडलिंग शुल्क चेकआउट पर अलग दिखते हैं। UPI और पात्र ऑर्डर पर कैश ऑन डिलीवरी उपलब्ध है।',
  legalTerms3Head: 'रद्दीकरण और रिफ़ंड',
  legalTerms3Body:
    'दुकान के स्वीकार करने से पहले मुफ़्त रद्द करें। सामान गायब, खराब या गलत हो तो 24 घंटे में ऑर्डर स्क्रीन से शिकायत करें — सत्यापित रिफ़ंड 48 घंटे में मूल माध्यम या वॉलेट में मिलता है।',
  legalTerms4Head: 'Z-Coins नियम',
  legalTerms4Body:
    'Z-Coins लॉयल्टी इनाम हैं (10 कॉइन = ₹1), शुल्क छोड़कर उत्पाद मूल्य के 10% तक मान्य। अर्जित/बोनस कॉइन 90 दिन और रिफ़ंड कॉइन 180 दिन में समाप्त होते हैं; इन्हें नकद में नहीं निकाला जा सकता।',
  legalTerms5Head: 'स्वीकार्य और सामुदायिक उपयोग',
  legalTerms5Body:
    'फ़र्ज़ी ऑर्डर, राइडर दुर्व्यवहार, नकली/प्रतिबंधित सामान या अपमानजनक पोस्ट मना हैं। ReUse, प्रॉपर्टी, सेवाओं और समीक्षाओं में किसी भी उपयोगकर्ता या पोस्ट को रिपोर्ट व ब्लॉक किया जा सकता है।',

  legalDataSafetyTitle: 'डेटा सुरक्षा व खाता हटाना',
  legalDataPromise: 'ट्रांज़िट में एन्क्रिप्टेड · कोई विज्ञापन SDK नहीं · हर ऐप में खाता हटाने की सुविधा।',
  legalData1Head: 'डेटा एन्क्रिप्शन',
  legalData1Body:
    'सारा ट्रैफ़िक HTTPS/TLS से जाता है। लॉगिन विवरण सुरक्षित डिवाइस स्टोरेज में रहते हैं। कार्ड व UPI जानकारी सीधे प्रमाणित भुगतान पार्टनर के सुरक्षित फ़्लो में जाती है और हमारे स्टोरेज पर नहीं आती।',
  legalData2Head: 'अनुमति सीमाएँ',
  legalData2Body:
    'कैमरा, गैलरी और फोरग्राउंड लोकेशन केवल आपकी स्पष्ट सहमति के बाद माँगते हैं जब आप स्कैन, फ़ोटो अटैच, डिलीवरी जांच या शिफ्ट ट्रैकिंग चुनते हैं। कॉन्टैक्ट्स या SMS कभी नहीं पढ़े जाते।',
  legalData3Head: 'सेवा प्रोसेसर',
  legalData3Body:
    'अनुबंधित सेवा प्रदाता खाता सत्यापन/डेटाबेस, UPI व कार्ड भुगतान, मीडिया डिलीवरी और वैकल्पिक क्रैश लॉगिंग सख्त गोपनीयता में संभालते हैं। पूरी सूची https://zaff-it-v2.ripplebitceo.workers.dev/privacy-policy पर उपलब्ध है।',
  legalData4Head: 'सुरक्षा नियंत्रण',
  legalData4Body:
    'डेटाबेस नीतियाँ सुनिश्चित करती हैं कि हर खाता केवल अपना डेटा पढ़े। एडमिन मॉडरेशन और भुगतान क्रियाएँ ऑडिट-लॉग होती हैं।',
  legalData5Head: 'अपना डेटा हटाना',
  legalData5Body:
    'Delete Account दबाने पर आप साइन आउट होते हैं, पते व प्रोफ़ाइल हटती है और आवश्यक टैक्स रिकॉर्ड स्थाई रूप से गुमनाम हो जाते हैं। यह सुविधा https://zaff-it-v2.ripplebitceo.workers.dev/account-deletion पर भी उपलब्ध है।',
  legalData6Head: 'उत्पाद और लेबल जानकारी',
  legalData6Body:
    'कुछ पैक विवरण व तस्वीरें Open Food Facts (ODbL, चित्र CC BY-SA) तथा दुकानदारों से आती हैं। किसी भी त्रुटि के लिए care@zafftechnology.in पर लिखें।',
};

/* ══════════════════════════════════════════════════════════════════════════
   HINGLISH (Latin script)
   ══════════════════════════════════════════════════════════════════════════ */
const hiLatn: LegalCopy = {
  legalLastUpdated: 'Aakhri update 29 December 2026',
  legalContactFootnote:
    'Zaff-It ko ZaffmIND Technology, Marble Mandi Road, Makrana 341505 chalati hai. Grievance & Privacy Desk: care@zafftechnology.in (48h paavti, 30 din me samadhan) ya Zaffy AI Help.',

  legalPrivacyPromise:
    'Aapka data aapka hi rehta hai — kabhi becha ya ad tracking me use nahi hota.',
  legalPriv1Head: 'Hum kya collect karte hain',
  legalPriv1Body:
    'Aapka phone ya email (OTP login), optional naam, saved addresses, order history aur sirf wo photos jo aap khud attach karte ho (parchi, prescription, ReUse/Property ya KYC docs). Foreground location sirf aapki permission ke baad delivery check ya active rider shift me li jaati hai.',
  legalPriv2Head: 'Kyun collect karte hain',
  legalPriv2Body:
    'Orders deliver karne, partner KYC verify karne, support chalane aur app bugs/crashes theek karne ke liye. Is app me koi third-party ads SDK nahi hai aur hum data kabhi nahi bechte.',
  legalPriv3Head: 'Kaun dekh sakta hai',
  legalPriv3Body:
    'Aap, aur aapka order poora karne wali dukaan (sirf items aur drop address). Assigned rider delivery location aur handover flow dekhta hai. ReUse/Property posts me sirf aapki chuni gayi details dikhti hain.',
  legalPriv4Head: 'Kitne time rakhte hain',
  legalPriv4Body:
    'Account delete karne par saved addresses, credentials aur profile turant clear hoti hai aur linked stores band hote hain. Indian tax/accounting kanoon ke liye zaroori purane orders me aapki pehchan hata kar "Deleted User" rakha jaata hai.',
  legalPriv5Head: 'Aapke adhikaar',
  legalPriv5Body:
    'DPDP Act 2023 ke tahat aap Customer, Seller aur Rider apps ke andar apna data dekh, sudhaar ya delete kar sakte ho, ya online Account Deletion page use kar sakte ho.',

  legalTermsPromise: 'Buyer, dukaandaar, service partner aur rider ke liye saaf aur barabar niyam.',
  legalTerms1Head: 'Zaff-It kya hai',
  legalTerms1Body:
    'Zaff-It, ZaffmIND Technology ka hyperlocal marketplace hai. Local dukaanein apni rates, stock aur license ke liye zimmedaar hain. ZAFF-IT medical emergency service nahi hai; prescription dawaiyon ke liye valid doctor parcha zaroori hai.',
  legalTerms2Head: 'Price aur payment',
  legalTerms2Body:
    'Rates dukaan tay karti hai aur checkout se pehle dikhti hain. Delivery aur handling fee clear itemise hoti hai. UPI aur eligible orders par COD available hai.',
  legalTerms3Head: 'Cancel aur refund',
  legalTerms3Body:
    'Dukaan ke accept karne se pehle free cancel karein. Saamaan missing, kharab ya galat ho to 24 ghante me order screen se report karein — verified refund 48 ghante me original payment ya wallet me aata hai.',
  legalTerms4Head: 'Z-Coins ke niyam',
  legalTerms4Body:
    'Z-Coins loyalty rewards hain (10 coins = ₹1), fees chhodkar order value ke 10% tak valid. Earned/bonus coins 90 din me aur refund coins 180 din me expire hote hain; cash withdraw nahi hote.',
  legalTerms5Head: 'Sahi aur surakshit upyog',
  legalTerms5Body:
    'Fake orders, partner abuse, counterfeit/prohibited items ya galat post mana hain. ReUse, Property, Services aur Reviews me kisi bhi galat listing ya user ko report aur block kar sakte ho.',

  legalDataSafetyTitle: 'Data suraksha aur account hatana',
  legalDataPromise: 'Encrypted in transit · zero ads SDK · sabhi apps me in-app deletion.',
  legalData1Head: 'Data suraksha aur encryption',
  legalData1Body:
    'Saari requests HTTPS/TLS se jaati hain. Login jaankari device ki surakshit storage me rehti hai. Card aur UPI details seedhe certified payment partner ke secure flow me jaati hain.',
  legalData2Head: 'Permissions ki seema',
  legalData2Body:
    'Camera, gallery aur foreground location sirf aapki confirm ke baad maangi jaati hai jab aap scan, photo attach, zone check ya rider shift chalu karte ho. Contacts ya SMS kabhi nahi padhe jaate.',
  legalData3Head: 'Seva sahayogi',
  legalData3Body:
    'Contracted service partners account verification aur database, UPI/card payments, media delivery aur optional crash logs strict privacy me handle karte hain. Details https://zaff-it-v2.ripplebitceo.workers.dev/privacy-policy par hain.',
  legalData4Head: 'Security controls',
  legalData4Body:
    'Database access niyam ensure karte hain ki har user sirf apna data dekhe. Payouts, moderation aur KYC actions audit-logged rehte hain.',
  legalData5Head: 'Apna data delete karna',
  legalData5Body:
    'Delete Account dabane par aap sign out hote ho, addresses hat jaate hain, stores band hote hain aur zaroori tax ledger records anonymize hote hain. Online guide: https://zaff-it-v2.ripplebitceo.workers.dev/account-deletion.',
  legalData6Head: 'Product aur pack jaankari',
  legalData6Body:
    'Kuch pack info Open Food Facts (ODbL, images CC BY-SA) aur merchant submissions se aati hai. Galat label dikhe toh care@zafftechnology.in par likhein.',
};

/* ══════════════════════════════════════════════════════════════════════════
   MARWARI
   ══════════════════════════════════════════════════════════════════════════ */
const mwr: LegalCopy = {
  legalLastUpdated: 'अंतिम अद्यतन 29 दिसंबर 2026',
  legalContactFootnote:
    'Zaff-It नै ZaffmIND Technology, मार्बल मंडी रोड, मकराना 341505 चलावै। शिकायत अर निजता डेस्क: care@zafftechnology.in (48 घंटा में पावती, 30 दिन में समाधान) या Zaffy AI Help।',

  legalPrivacyPromise: 'थारो डेटा थारो ही रहवै — कदै बेच्यो, किराये पे नीं दियो अर विज्ञापन ट्रैकिंग कोनी।',
  legalPriv1Head: 'हम कांई जमा कराँ',
  legalPriv1Body:
    'थारो फ़ोन या ईमेल (OTP लॉगिन), वैकल्पिक नाम, सेव कर्या पता, ऑर्डर हिस्ट्री अर सिरफ वे फ़ोटो जिणने थां खुद अपलोड करो (पर्ची, दवाई पर्चो, ReUse/प्रॉपर्टी या KYC दस्तावेज़)। फोरग्राउंड लोकेशन थारी मंजूरी सूं डिलीवरी जांच या राइडर शिफ्ट में काम आवै।',
  legalPriv2Head: 'कांई खातर जमा कराँ',
  legalPriv2Body:
    'ऑर्डर पौंचावण, पार्टनर जांच, सहायता अर ऐप बग/क्रैश सुधारण खातर। ऐप में कोई विज्ञापन SDK कोनी अर हम डेटा कदै नीं बेचाँ।',
  legalPriv3Head: 'इणनै कुण देख सकै',
  legalPriv3Body:
    'थां, अर थारो ऑर्डर पूरो करण वाली दुकान (सिरफ सामान अर पतो)। राइडर ड्रॉप पतो अर हैंडओवर देखै। ReUse/प्रॉपर्टी में सिरफ थारो चुणियोड़ो विवरण दिखै।',
  legalPriv4Head: 'कितरो समां राखाँ',
  legalPriv4Body:
    'खातो हटावण पे पता, लॉगिन पहचान अर प्रोफ़ाइल झटपट हट जावै अर जुड़ी दुकानां बंद हो जावै। कर कानून खातर पुराणा ऑर्डर या हिसाब में सीधी पहचान हटाकर "Deleted User" राख्यो जावै।',
  legalPriv5Head: 'थारा अधिकार',
  legalPriv5Body:
    'DPDP नियम 2023 रै तहत थां Customer, Seller अर Rider ऐप सूं ई डेटा देख, सुधार या हटा सको, या ऑनलाइन Account Deletion पेज काम ले सको।',

  legalTermsPromise: 'खरीदार, दुकानदार, कारीगर अर राइडर खातर साफ अर बरोबर नियम।',
  legalTerms1Head: 'Zaff-It कांई है',
  legalTerms1Body:
    'Zaff-It, ZaffmIND Technology रो मार्केटप्लेस है। स्थानीय दुकानां आपरी रेट, स्टॉक अर लाइसेंस री जिम्मेदार है। ZAFF-IT इमरजेंसी मेडिकल सेवा कोनी; पर्चे आली दवाई खातर डॉक्टर रो पर्चो जरूरी है।',
  legalTerms2Head: 'कीमत अर भुगतान',
  legalTerms2Body:
    'कीमतां दुकान तय करै अर पेमेंट सूं पैली दिखै। डिलीवरी अर हैंडलिंग फीस चेकआउट पे अलग दिखै। UPI अर योग्य ऑर्डर पे COD उपलब्ध है।',
  legalTerms3Head: 'रद्द अर रिफंड',
  legalTerms3Body:
    'दुकान के स्वीकार करण सूं पैली मुफत रद्द करो। सामान कम, खराब या गलत आवै तो 24 घंटा में ऑर्डर स्क्रीन सूं शिकायत करो — पक्को रिफंड 48 घंटा में मिलै।',
  legalTerms4Head: 'Z-Coins नियम',
  legalTerms4Body:
    'Z-Coins लॉयल्टी इनाम हैं (10 कॉइन = ₹1), फीस छोड़कर सामान मूल्य रै 10% तांई मान्य। कमायोड़ा/बोनस कॉइन 90 दिन अर रिफंड कॉइन 180 दिन में खतम होवै; कैश कोनी निकलै।',
  legalTerms5Head: 'स्वीकार्य अर सामुदायिक नियम',
  legalTerms5Body:
    'फर्जी ऑर्डर, राइडर सूं बदतमीजी, नकली/मना सामान या खराब पोस्ट मना है। ReUse, प्रॉपर्टी, सेवावां अर समीक्षावां में गलत यूज़र नै रिपोर्ट अर ब्लॉक कर्यो जा सकै।',

  legalDataSafetyTitle: 'डेटा सुरक्षा अर खातो हटावणो',
  legalDataPromise: 'एन्क्रिप्टेड ट्रांसफर · कोई विज्ञापन SDK कोनी · हर ऐप में खातो हटावण री सुविधा।',
  legalData1Head: 'एन्क्रिप्शन',
  legalData1Body:
    'सगळो डेटा HTTPS/TLS सूं जावै। लॉगिन जानकारी सुरक्षित डिवाइस स्टोरेज में रहवै। कार्ड अर UPI जानकारी सीधी प्रमाणित भुगतान पार्टनर रै सुरक्षित फ्लो में जावै।',
  legalData2Head: 'अनुमति सीमा',
  legalData2Body:
    'कैमरा, गैलरी अर फोरग्राउंड लोकेशन सिरफ थारी मंजूरी सूं पूछी जावै जद थां स्कैन, फ़ोटो, जोन जांच या शिफ्ट चलावो। कॉन्टैक्ट या SMS कदै नीं पढ़्या जावै।',
  legalData3Head: 'सेवा प्रोसेसर',
  legalData3Body:
    'अनुबंधित सेवा प्रदाता खातो जांच/डेटाबेस, UPI/कार्ड पेमेंट, मीडिया डिलीवरी अर वैकल्पिक क्रैश लॉग गोपनीयता सूं संभालै। पूरी सूची https://zaff-it-v2.ripplebitceo.workers.dev/privacy-policy पे है।',
  legalData4Head: 'सुरक्षा नियंत्रण',
  legalData4Body:
    'डेटाबेस नियम पक्को करै कि हर खातो सिरफ आपरो डेटा देखै। पेआउट, मॉडरेशन अर KYC जांच ऑडिट-लॉग होवै।',
  legalData5Head: 'आपरो डेटा हटावणो',
  legalData5Body:
    'Delete Account पे थां साइन आउट होवो, पता व प्रोफ़ाइल हटै अर टैक्स रिकॉर्ड गुमनाम हो जावै। ऑनलाइन मार्गदर्शिका: https://zaff-it-v2.ripplebitceo.workers.dev/account-deletion।',
  legalData6Head: 'उत्पाद अर पैक जाणकारी',
  legalData6Body:
    'कई पैक जानकारी Open Food Facts (ODbL, चित्र CC BY-SA) अर दुकानदारां सूं आवै। कोई गलती होवै तो care@zafftechnology.in पर लिखो।',
};

/** All four languages, keyed by locale. */
export const LEGAL_COPY = { en, hi, 'hi-Latn': hiLatn, mwr } as const;
