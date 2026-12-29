/**
 * Four-language copy for Play Store compliance, pre-permission disclosures,
 * partner legal/account deletion, UGC safety controls, and healthcare disclaimers.
 *
 * Kept inside `src/i18n/` so every locale ('en' | 'hi' | 'hi-Latn' | 'mwr') stays
 * strictly typed and `i18n-audit.mjs` keeps 0 hardcoded strings.
 */
import type { AppLanguage } from './types';

export interface PolicyUiCopy {
  // Login terms consent row
  loginTermsPrefix: string;
  loginTermsLink: string;
  loginTermsAnd: string;
  loginPrivacyLink: string;
  // Legal modal online link & grievance summary
  legalViewOnlineBtn: string;
  legalOpenLinkError: string;
  // Account deletion error/status messages
  deleteAccountActiveOrderError: string;
  deleteAccountFallbackError: string;
  deleteAccountDoneTitle: string;
  deleteAccountDoneBody: string;
  deleteAccountSummaryBody: string;
  deletingProgress: string;
  signOutNetworkError: string;
  // Partner (Seller / Rider) Compliance & Account Deletion strip
  partnerComplianceTitle: string;
  partnerPrivacyLink: string;
  partnerTermsLink: string;
  partnerDataSafetyLink: string;
  partnerSupportLink: string;
  partnerDeleteAccountBtn: string;
  partnerDeleteAccountHint: string;
  partnerDeleteTitle: string;
  partnerDeleteConfirmBtn: string;
  // Prominent pre-permission disclosures
  permContinueBtn: string;
  permNotNowBtn: string;
  permLocationCustomerTitle: string;
  permLocationCustomerBody: string;
  permLocationRiderTitle: string;
  permLocationRiderBody: string;
  permCameraTitle: string;
  permCameraBody: string;
  permLibraryTitle: string;
  permLibraryBody: string;
  // UGC Safety (Report + Block User + Guidelines)
  ugcReportUserBtn: string;
  ugcBlockUserBtn: string;
  ugcUnblockUserBtn: string;
  ugcBlockedBanner: string;
  ugcBlockConfirmTitle: string;
  ugcBlockConfirmBody: string;
  ugcBlockSuccessTitle: string;
  ugcBlockSuccessBody: string;
  ugcReportTitle: string;
  ugcReportReasonScam: string;
  ugcReportReasonAbuse: string;
  ugcReportReasonProhibited: string;
  ugcReportReasonWrongInfo: string;
  ugcReportSubmitted: string;
  ugcGuidelinesNote: string;
  // Medicine / Pharmacy compliance
  medDisclaimerBanner: string;
  medRxRequiredTitle: string;
  medRxRequiredNote: string;
  medCameraBtn: string;
  medGalleryBtn: string;
  // UI navigation & track
  trackLiveBtn: string;
  backToShoppingBtn: string;
  // Search & discovery clear copy
  searchPlaceholderClean: string;
}

const en: PolicyUiCopy = {
  loginTermsPrefix: 'By continuing, you agree to ZAFF-IT ',
  loginTermsLink: 'Terms of Service',
  loginTermsAnd: ' & ',
  loginPrivacyLink: 'Privacy Policy',
  legalViewOnlineBtn: 'Open Online Page',
  legalOpenLinkError: 'Could not open browser link right now.',
  deleteAccountActiveOrderError:
    'Please wait until active orders or deliveries complete before deleting your account.',
  deleteAccountFallbackError: 'Could not complete deletion right now. Please try again.',
  deleteAccountDoneTitle: 'Account deleted',
  deleteAccountDoneBody:
    'Your profile details were cleared and tax-mandated ledger records (if any) were anonymized.',
  deleteAccountSummaryBody:
    'DPDP Act 2023 notice: Saved addresses, sessions, and owned store open status are removed immediately. If you have completed orders or settlements, accounting records are anonymized ("Deleted User"). This cannot be undone.',
  deletingProgress: 'Deleting…',
  signOutNetworkError: 'Sign out failed. Check your connection and try again.',
  partnerComplianceTitle: 'Privacy, Legal & Account Deletion',
  partnerPrivacyLink: 'Privacy Policy',
  partnerTermsLink: 'Terms of Service',
  partnerDataSafetyLink: 'Data & Account Safety',
  partnerSupportLink: 'Support & Grievance Desk',
  partnerDeleteAccountBtn: 'Delete Partner Account',
  partnerDeleteAccountHint:
    'Closes linked stores if any, removes saved details, and signs you out immediately.',
  partnerDeleteTitle: 'Delete your ZAFF-IT account?',
  partnerDeleteConfirmBtn: 'Yes, Delete Account',
  permContinueBtn: 'Continue',
  permNotNowBtn: 'Not Now',
  permLocationCustomerTitle: 'Location access for delivery check',
  permLocationCustomerBody:
    'ZAFF-IT uses foreground location only while you check local availability, calculate accurate delivery ETAs, and pin your drop address. We never track background location on the customer app.',
  permLocationRiderTitle: 'Live delivery location notice',
  permLocationRiderBody:
    'ZAFF-IT Rider accesses location while the app is open and you are on an active duty shift or delivery task so customers and operations can track your route accurately.',
  permCameraTitle: 'Camera access needed',
  permCameraBody:
    'ZAFF-IT uses your camera only when you choose to take a handwritten list photo, scan a barcode, or capture a verification photo.',
  permLibraryTitle: 'Photo selection notice',
  permLibraryBody:
    'ZAFF-IT accesses only the photos you select to attach to a listing, prescription, or verification form.',
  ugcReportUserBtn: 'Report Abuse',
  ugcBlockUserBtn: 'Block User',
  ugcUnblockUserBtn: 'Unblock User',
  ugcBlockedBanner: 'You blocked this member. Their messages and listings are hidden for you.',
  ugcBlockConfirmTitle: 'Block this member?',
  ugcBlockConfirmBody:
    'You will no longer see listings or chat messages from this member on this device, and you can also report any misconduct.',
  ugcBlockSuccessTitle: 'Member blocked',
  ugcBlockSuccessBody: 'Their listings and messages are now hidden.',
  ugcReportTitle: 'Report content or safety issue',
  ugcReportReasonScam: 'Suspected scam or fraud',
  ugcReportReasonAbuse: 'Harassment or abusive language',
  ugcReportReasonProhibited: 'Prohibited or counterfeit item',
  ugcReportReasonWrongInfo: 'Misleading price or wrong details',
  ugcReportSubmitted: 'Report submitted for moderation review.',
  ugcGuidelinesNote:
    'By posting, you confirm all photos, pricing, and details follow ZAFF-IT community rules (no counterfeit, illegal, or abusive content).',
  medDisclaimerBanner:
    'Not for medical emergencies. Prescription medicines require valid doctor prescription verification by a licensed pharmacist before dispatch.',
  medRxRequiredTitle: 'Prescription required for scheduled medicines',
  medRxRequiredNote:
    'Upload a clear doctor prescription photo or PDF if any item requires a prescription. Orders needing verification cannot ship without pharmacist review.',
  medCameraBtn: 'Camera',
  medGalleryBtn: 'Gallery',
  trackLiveBtn: 'Track Live',
  backToShoppingBtn: 'Back to Shopping',
  searchPlaceholderClean: 'Search atta, fresh produce, medicines…',
};

const hi: PolicyUiCopy = {
  loginTermsPrefix: 'आगे बढ़कर आप ZAFF-IT की ',
  loginTermsLink: 'सेवा की शर्तें',
  loginTermsAnd: ' और ',
  loginPrivacyLink: 'गोपनीयता नीति',
  legalViewOnlineBtn: 'ऑनलाइन पेज खोलें',
  legalOpenLinkError: 'अभी ब्राउज़र लिंक नहीं खुल सका।',
  deleteAccountActiveOrderError:
    'खाता हटाने से पहले कृपया चल रहे ऑर्डर या डिलीवरी पूरी होने दें।',
  deleteAccountFallbackError: 'अभी खाता हटाया नहीं जा सका। कृपया फिर प्रयास करें।',
  deleteAccountDoneTitle: 'खाता हटा दिया गया',
  deleteAccountDoneBody:
    'आपकी प्रोफ़ाइल जानकारी साफ़ कर दी गई है और आवश्यक टैक्स रिकॉर्ड गुमनाम कर दिए गए हैं।',
  deleteAccountSummaryBody:
    'DPDP अधिनियम 2023 सूचना: सेव पते, सेशन और दुकान का सक्रिय स्टेटस तुरंत हट जाता है। पूर्ण ऑर्डर/हिसाब वाले रिकॉर्ड गुमनाम ("Deleted User") रूप में रहते हैं। यह क्रिया वापस नहीं हो सकती।',
  deletingProgress: 'हटाया जा रहा है…',
  signOutNetworkError: 'साइन आउट विफल रहा। नेटवर्क जांचकर फिर प्रयास करें।',
  partnerComplianceTitle: 'गोपनीयता, नियम व खाता हटाना',
  partnerPrivacyLink: 'गोपनीयता नीति',
  partnerTermsLink: 'सेवा की शर्तें',
  partnerDataSafetyLink: 'डेटा व खाता सुरक्षा',
  partnerSupportLink: 'सहायता व शिकायत डेस्क',
  partnerDeleteAccountBtn: 'पार्टनर खाता हटाएं',
  partnerDeleteAccountHint:
    'जुड़ी दुकानें बंद करता है, सेव जानकारी हटाता है और तुरंत साइन आउट करता है।',
  partnerDeleteTitle: 'अपना ZAFF-IT खाता हटाएं?',
  partnerDeleteConfirmBtn: 'हां, खाता हटाएं',
  permContinueBtn: 'जारी रखें',
  permNotNowBtn: 'अभी नहीं',
  permLocationCustomerTitle: 'डिलीवरी जांच के लिए लोकेशन अनुमति',
  permLocationCustomerBody:
    'ZAFF-IT केवल तब फोरग्राउंड लोकेशन का उपयोग करता है जब आप सेवा उपलब्धता जांचते हैं या पता पिन करते हैं। ग्राहक ऐप बैकग्राउंड लोकेशन ट्रैक नहीं करता।',
  permLocationRiderTitle: 'लाइव डिलीवरी लोकेशन सूचना',
  permLocationRiderBody:
    'ड्यूटी शिफ्ट और ऑर्डर डिलीवरी के दौरान ग्राहक व संचालन टीम को सही रास्ता दिखाने के लिए ZAFF-IT Rider लोकेशन उपयोग करता है।',
  permCameraTitle: 'कैमरा अनुमति आवश्यक है',
  permCameraBody:
    'ZAFF-IT कैमरा केवल तब उपयोग करता है जब आप पर्ची स्कैन, बारकोड या वेरिफिकेशन फ़ोटो लेते हैं।',
  permLibraryTitle: 'फ़ोटो चयन सूचना',
  permLibraryBody:
    'ZAFF-IT केवल वही फ़ोटो देखता है जिन्हें आप लिस्टिंग, पर्चे या दस्तावेज़ में जोड़ने के लिए चुनते हैं।',
  ugcReportUserBtn: 'दुरुपयोग रिपोर्ट करें',
  ugcBlockUserBtn: 'यूज़र ब्लॉक करें',
  ugcUnblockUserBtn: 'यूज़र अनब्लॉक करें',
  ugcBlockedBanner: 'आपने इस सदस्य को ब्लॉक किया है। उनकी चैट और लिस्टिंग अब छिपी रहेंगी।',
  ugcBlockConfirmTitle: 'इस सदस्य को ब्लॉक करें?',
  ugcBlockConfirmBody:
    'इस डिवाइस पर आपको इस सदस्य की कोई लिस्टिंग या चैट संदेश नहीं दिखेंगे।',
  ugcBlockSuccessTitle: 'सदस्य ब्लॉक हो गया',
  ugcBlockSuccessBody: 'उनकी लिस्टिंग और चैट अब छिपा दी गई हैं।',
  ugcReportTitle: 'सामग्री या सुरक्षा शिकायत दर्ज करें',
  ugcReportReasonScam: 'धोखाधड़ी या नकली ऑफर की आशंका',
  ugcReportReasonAbuse: 'अभद्र भाषा या उत्पीड़न',
  ugcReportReasonProhibited: 'प्रतिबंधित या नकली सामान',
  ugcReportReasonWrongInfo: 'गलत कीमत या भ्रामक जानकारी',
  ugcReportSubmitted: 'शिकायत समीक्षा के लिए भेज दी गई है।',
  ugcGuidelinesNote:
    'पोस्ट करके आप पुष्टि करते हैं कि फ़ोटो, कीमत और विवरण ZAFF-IT के सामुदायिक नियमों का पालन करते हैं।',
  medDisclaimerBanner:
    'आपातकालीन चिकित्सा सेवा के लिए नहीं। प्रिस्क्रिप्शन दवाइयाँ लाइसेंस प्राप्त फ़ार्मेसी द्वारा वैध पर्चे की जांच के बाद ही भेजी जाती हैं।',
  medRxRequiredTitle: 'शेड्यूल दवाइयों के लिए डॉक्टर पर्चा अनिवार्य है',
  medRxRequiredNote:
    'यदि किसी दवाई के लिए पर्चा ज़रूरी है तो साफ़ फ़ोटो या PDF अपलोड करें। बिना फ़ार्मासिस्ट जांच के ऐसी दवाई नहीं भेजी जाएगी।',
  medCameraBtn: 'कैमरा',
  medGalleryBtn: 'गैलरी',
  trackLiveBtn: 'लाइव ट्रैक करें',
  backToShoppingBtn: 'शॉपिंग पर लौटें',
  searchPlaceholderClean: 'आटा, ताज़ा सब्ज़ी, दवाइयाँ खोजें…',
};

const hiLatn: PolicyUiCopy = {
  loginTermsPrefix: 'Aage badhkar aap ZAFF-IT ki ',
  loginTermsLink: 'Terms of Service',
  loginTermsAnd: ' & ',
  loginPrivacyLink: 'Privacy Policy',
  legalViewOnlineBtn: 'Online Page Kholein',
  legalOpenLinkError: 'Abhi browser link nahi khul saka.',
  deleteAccountActiveOrderError:
    'Account delete karne se pehle chal rahe orders ya delivery complete hone dein.',
  deleteAccountFallbackError: 'Abhi account delete nahi ho saka. Kripya dubara try karein.',
  deleteAccountDoneTitle: 'Account delete ho gaya',
  deleteAccountDoneBody:
    'Aapki profile details clear ho gayi hain aur tax-mandated records anonymize kar diye gaye hain.',
  deleteAccountSummaryBody:
    'DPDP Act 2023 notice: Saved addresses, sessions aur store active status turant hat jaate hain. Completed orders/settlements ke accounting records anonymized ("Deleted User") rehte hain. Ye action wapas nahi ho sakta.',
  deletingProgress: 'Delete ho raha hai…',
  signOutNetworkError: 'Sign out fail hua. Network check karke dubara try karein.',
  partnerComplianceTitle: 'Privacy, Niyam aur Account Delete',
  partnerPrivacyLink: 'Privacy Policy',
  partnerTermsLink: 'Terms of Service',
  partnerDataSafetyLink: 'Data aur Account Safety',
  partnerSupportLink: 'Support & Grievance Desk',
  partnerDeleteAccountBtn: 'Partner Account Delete Karein',
  partnerDeleteAccountHint:
    'Linked dukaan close karta hai, saved details hatata hai aur turant sign out karta hai.',
  partnerDeleteTitle: 'Apna ZAFF-IT account delete karein?',
  partnerDeleteConfirmBtn: 'Haan, Account Delete Karein',
  permContinueBtn: 'Continue',
  permNotNowBtn: 'Abhi Nahi',
  permLocationCustomerTitle: 'Delivery check ke liye location permission',
  permLocationCustomerBody:
    'ZAFF-IT foreground location sirf tab use karta hai jab aap zone availability ya delivery pin check karte ho. Customer app background location track nahi karta.',
  permLocationRiderTitle: 'Live delivery location jankari',
  permLocationRiderBody:
    'Duty shift aur active delivery ke waqt customer aur ops team ko live route dikhane ke liye ZAFF-IT Rider location use karta hai.',
  permCameraTitle: 'Camera permission chahiye',
  permCameraBody:
    'ZAFF-IT camera sirf tab use karta hai jab aap parchi photo, barcode ya verification photo lete ho.',
  permLibraryTitle: 'Photo selection jankari',
  permLibraryBody:
    'ZAFF-IT sirf wahi photos access karta hai jo aap listing, prescription ya verification me attach karte ho.',
  ugcReportUserBtn: 'Abuse Report Karein',
  ugcBlockUserBtn: 'User Block Karein',
  ugcUnblockUserBtn: 'User Unblock Karein',
  ugcBlockedBanner:
    'Aapne is member ko block kar diya hai. Unki chat aur listings aapko nahi dikhengi.',
  ugcBlockConfirmTitle: 'Is member ko block karein?',
  ugcBlockConfirmBody:
    'Is device par aapko is member ki listings aur chat messages nahi dikhengi.',
  ugcBlockSuccessTitle: 'Member block ho gaya',
  ugcBlockSuccessBody: 'Unki listings aur messages ab hide kar diye gaye hain.',
  ugcReportTitle: 'Content ya safety shikayat bhejein',
  ugcReportReasonScam: 'Scam ya fraud ka shaq',
  ugcReportReasonAbuse: 'Galat bhasha ya harassment',
  ugcReportReasonProhibited: 'Mana ya nakli saamaan',
  ugcReportReasonWrongInfo: 'Galat rate ya jhoothi jankari',
  ugcReportSubmitted: 'Aapki report review ke liye bhej di gayi hai.',
  ugcGuidelinesNote:
    'Post karke aap confirm karte ho ki photos, price aur details ZAFF-IT community rules follow karti hain.',
  medDisclaimerBanner:
    'Medical emergency ke liye nahi hai. Prescription medicines licensed pharmacy ki verify ke baad hi dispatch hoti hain.',
  medRxRequiredTitle: 'Prescription dawaiyon ke liye doctor parcha zaroori hai',
  medRxRequiredNote:
    'Agar kisi dawai ke liye parcha chahiye toh saaf photo ya PDF upload karein. Bina pharmacist check ke dispatch nahi hoga.',
  medCameraBtn: 'Camera',
  medGalleryBtn: 'Gallery',
  trackLiveBtn: 'Live Track',
  backToShoppingBtn: 'Shopping Par Lautein',
  searchPlaceholderClean: 'Atta, taaza sabzi, dawaiyaan khojein…',
};

const mwr: PolicyUiCopy = {
  loginTermsPrefix: 'आगे बधकर थां ZAFF-IT री ',
  loginTermsLink: 'सेवा री शर्ता',
  loginTermsAnd: ' अर ',
  loginPrivacyLink: 'निजता नीति',
  legalViewOnlineBtn: 'ऑनलाइन पेज खोलो',
  legalOpenLinkError: 'अबार ब्राउज़र लिंक नीं खुल सक्यो।',
  deleteAccountActiveOrderError:
    'खातो हटावण सूं पैला चाल रया ऑर्डर या डिलीवरी पूरी होवण दो।',
  deleteAccountFallbackError: 'अबार खातो नीं हट सक्यो। फेर कोशिश करो।',
  deleteAccountDoneTitle: 'खातो हटा दियो गयो',
  deleteAccountDoneBody:
    'थारी प्रोफ़ाइल री जानकारी साफ कर दी गी है अर टैक्स रिकॉर्ड गुमनाम कर दिया गया।',
  deleteAccountSummaryBody:
    'DPDP नियम 2023: सेव पता, सेशन अर दुकान रो स्टेटस झटपट हट जावै। पुराना ऑर्डर रा हिसाब गुमनाम ("Deleted User") रूप में रहवै। यो वापस नीं हो सकै।',
  deletingProgress: 'हटायो जा रह्यो है…',
  signOutNetworkError: 'साइन आउट नीं होयो। नेटवर्क जांचकर फेर कोशिश करो।',
  partnerComplianceTitle: 'निजता, नियम अर खातो हटावणो',
  partnerPrivacyLink: 'निजता नीति',
  partnerTermsLink: 'सेवा री शर्ता',
  partnerDataSafetyLink: 'डेटा अर खातो सुरक्षा',
  partnerSupportLink: 'सहायता अर शिकायत डेस्क',
  partnerDeleteAccountBtn: 'पार्टनर खातो हटाओ',
  partnerDeleteAccountHint:
    'जुड़ी दुकानां बंद करै, सेव जानकारी हटावै अर झटपट साइन आउट करै।',
  partnerDeleteTitle: 'थारो ZAFF-IT खातो हटावो?',
  partnerDeleteConfirmBtn: 'हां, खातो हटाओ',
  permContinueBtn: 'आगे बढ़ो',
  permNotNowBtn: 'अबार नीं',
  permLocationCustomerTitle: 'डिलीवरी जांच खातर लोकेशन मंजूरी',
  permLocationCustomerBody:
    'ZAFF-IT लोकेशन सिरफ जद काम लेवै जद थां डिलीवरी क्षेत्र या पतो जांचो हो। ग्राहक ऐप बैकग्राउंड लोकेशन नीं राखै।',
  permLocationRiderTitle: 'लाइव डिलीवरी लोकेशन सूचना',
  permLocationRiderBody:
    'ड्यूटी शिफ्ट अर डिलीवरी रै टाइम ग्राहक नै सही रास्तो दिखावण खातर ZAFF-IT Rider लोकेशन उपयोग करै।',
  permCameraTitle: 'कैमरा मंजूरी चाहिजै',
  permCameraBody:
    'ZAFF-IT कैमरा सिरफ जद काम लेवै जद थां पर्ची, बारकोड या वेरिफिकेशन फ़ोटो खींचो।',
  permLibraryTitle: 'फ़ोटो चुनण री सूचना',
  permLibraryBody:
    'ZAFF-IT सिरफ वेई फ़ोटो लेवै जिणनै थां लिस्टिंग, पर्चे या कागजां में लगावण खातर चुनो।',
  ugcReportUserBtn: 'शिकायत दर्ज करो',
  ugcBlockUserBtn: 'सदस्य नै ब्लॉक करो',
  ugcUnblockUserBtn: 'अणब्लॉक करो',
  ugcBlockedBanner: 'थां इण सदस्य नै ब्लॉक कर दियो। अब इणकी चैट अर लिस्टिंग नीं दिखसी।',
  ugcBlockConfirmTitle: 'इण सदस्य नै ब्लॉक करो?',
  ugcBlockConfirmBody:
    'इण फोन पर अब थांने इण सदस्य री कोई लिस्टिंग या चैट नीं दिखसी।',
  ugcBlockSuccessTitle: 'सदस्य ब्लॉक हो गयो',
  ugcBlockSuccessBody: 'इणकी लिस्टिंग अर संदेश अब छिपा दिया गया।',
  ugcReportTitle: 'सुरक्षा या सामग्री री शिकायत भेजो',
  ugcReportReasonScam: 'धोखाधड़ी या फर्जी ऑफर रो शक',
  ugcReportReasonAbuse: 'गलत भाषा या उत्पीड़न',
  ugcReportReasonProhibited: 'मना या नकली सामान',
  ugcReportReasonWrongInfo: 'गलत भाव या झूठी जानकारी',
  ugcReportSubmitted: 'शिकायत जांच खातर भेज दी गी है।',
  ugcGuidelinesNote:
    'पोस्ट कर थां पक्को करो हो कि फ़ोटो, भाव अर जानकारी ZAFF-IT रा नियमां रै अनुसार है।',
  medDisclaimerBanner:
    'आपातकालीन मेडिकल सेवा खातर नीं है। डॉक्टर रै पर्चे आली दवाई लाइसेंस वाली फ़ार्मेसी सूं जांच रै बाद ई भेज्या जावै।',
  medRxRequiredTitle: 'शेड्यूल दवाई खातर डॉक्टर रो पर्चो जरूरी है',
  medRxRequiredNote:
    'जे दवाई खातर पर्चो चाहिजै तो साफ फ़ोटो या PDF लगाओ। बिना फ़ार्मासिस्ट जांच दवाई नीं निकलसी।',
  medCameraBtn: 'कैमरा',
  medGalleryBtn: 'गैलरी',
  trackLiveBtn: 'लाइव ट्रैक करो',
  backToShoppingBtn: 'खरीदारी पे पाछा जावो',
  searchPlaceholderClean: 'आटो, ताजा सब्जी, दवाई खोजो…',
};

const POLICY_COPY: Record<AppLanguage, PolicyUiCopy> = {
  en,
  hi,
  'hi-Latn': hiLatn,
  mwr,
};

export function getPolicyCopy(language: AppLanguage): PolicyUiCopy {
  return POLICY_COPY[language] ?? POLICY_COPY.en;
}
