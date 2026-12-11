import type { UiTranslation } from '../types';

/**
 * Home hero carousel copy.
 *
 * These strings live in `features/home/homeData.ts`, not in JSX, so they were
 * invisible to the first coverage pass: the banner a customer sees first was the
 * English one in every language. The slides are data; the words still render
 * through `LocalizedText`, so the catalog is the whole fix.
 */
export const UI_TEXT_APP_HERO: Record<string, UiTranslation> = {
  'Festival Store is Live!': {
    hi: 'त्योहार स्टोर लाइव है!',
    'hi-Latn': 'Festival store live hai!',
    mwr: 'त्योहार दुरोन लाइव है!',
  },
  'Utsav essentials — gifts, diya, dry fruits & sweets': {
    hi: 'उत्सव का सामान — तोहफ़े, दीया, ड्राई फ्रूट और मिठाई',
    'hi-Latn': 'Utsav ka saaman — gifts, diya, dry fruits aur mithai',
    mwr: 'उत्सव रो सामान — तोहफा, दीवो, सूखो मेवो अर मिठाई',
  },
  UPCOMING: { hi: 'आने वाला', 'hi-Latn': 'Aane wala', mwr: 'आवण आलो' },
  Explore: { hi: 'देखें', 'hi-Latn': 'Dekhein', mwr: 'देखो' },
  'UPCOMING FESTIVAL': {
    hi: 'आने वाला त्योहार',
    'hi-Latn': 'Aane wala festival',
    mwr: 'आवण आलो त्योहार',
  },
  'Groceries at your door': {
    hi: 'किराना सामान आपके दरवाज़े पर',
    'hi-Latn': 'Kirana saaman aapke darwaze par',
    mwr: 'किराणो सामान थारे दरवाजै पर',
  },
  'Sabzi, dairy aur daily essentials — 25–30 min': {
    hi: 'सब्ज़ी, डेयरी और रोज़ का सामान — 25–30 मिनट',
    'hi-Latn': 'Sabzi, dairy aur daily essentials — 25–30 min',
    mwr: 'सब्जी, डेयरी अर रोज़ रो सामान — 25–30 मिनट',
  },
  'Order Now': { hi: 'अभी ऑर्डर करें', 'hi-Latn': 'Abhi order karein', mwr: 'अबै ऑर्डर करो' },
  'ZAFF KWICK • 25-30 MINS': {
    hi: 'ZAFF KWICK • 25-30 मिनट',
    'hi-Latn': 'ZAFF KWICK • 25-30 min',
    mwr: 'ZAFF KWICK • 25-30 मिनट',
  },
  'Farm-Fresh Fruits & Veggies!': {
    hi: 'खेत से ताज़े फल और सब्ज़ियाँ!',
    'hi-Latn': 'Khet se taaze phal aur sabziyan!',
    mwr: 'खेत सूं ताजा फल अर सब्जियां!',
  },
  'Straight from the mandi — fresh daily at mandi rates': {
    hi: 'सीधे मंडी से — रोज़ ताज़ा, मंडी रेट पर',
    'hi-Latn': 'Seedhe mandi se — roz taaza, mandi rate par',
    mwr: 'सीधा मंडी सूं — रोज़ ताज़ो, मंडी भाव पर',
  },
  'Order Fresh Now': {
    hi: 'ताज़ा अभी ऑर्डर करें',
    'hi-Latn': 'Taaza abhi order karein',
    mwr: 'ताज़ो अबै ऑर्डर करो',
  },
  'ZAFF FRESH • DIRECT FROM MANDI': {
    hi: 'ZAFF FRESH • सीधे मंडी से',
    'hi-Latn': 'ZAFF FRESH • direct from mandi',
    mwr: 'ZAFF FRESH • सीधा मंडी सूं',
  },
  'Need It? Zaff-It!': {
    hi: 'चाहिए? Zaff-It!',
    'hi-Latn': 'Chahiye? Zaff-It!',
    mwr: 'चाहीजै? Zaff-It!',
  },
  'Zaffy AI — instant shopping help & smart answers': {
    hi: 'Zaffy AI — तुरंत खरीदारी मदद और स्मार्ट जवाब',
    'hi-Latn': 'Zaffy AI — turant shopping help aur smart jawab',
    mwr: 'Zaffy AI — झटपट खरीदारी री मदद अर स्मार्ट जवाब',
  },
  'Ask Zaffy Now': {
    hi: 'अभी Zaffy से पूछें',
    'hi-Latn': 'Abhi Zaffy se pucho',
    mwr: 'अबै Zaffy सूं पूछो',
  },
  'AI POWERED ASSISTANT': {
    hi: 'AI असिस्टेंट',
    'hi-Latn': 'AI assistant',
    mwr: 'AI सहायक',
  },
  'Delivered Today, Right on Time!': {
    hi: 'आज ही, सही समय पर डिलीवरी!',
    'hi-Latn': 'Aaj hi, sahi time par delivery!',
    mwr: 'आज ई, सही समै पर डिलीवरी!',
  },
  'Scheduled & reliable same-day doorstep delivery': {
    hi: 'तय समय पर भरोसेमंद सेम-डे डिलीवरी, घर तक',
    'hi-Latn': 'Tay time par bharosemand same-day delivery, ghar tak',
    mwr: 'तय समै पर भरोसै आली सेम-डे डिलीवरी, घर तांई',
  },
  'Schedule Order': {
    hi: 'ऑर्डर शेड्यूल करें',
    'hi-Latn': 'Order schedule karein',
    mwr: 'ऑर्डर शेड्यूल करो',
  },
  'ZAFF SAME DAY': { hi: 'ZAFF सेम डे', 'hi-Latn': 'ZAFF Same Day', mwr: 'ZAFF सेम डे' },
  'Locate & Pick Up In-Store!': {
    hi: 'पास में ढूँढें और स्टोर से पिकअप करें!',
    'hi-Latn': 'Paas me dhoondein aur store se pickup karein!',
    mwr: 'नजीक खोजो अर स्टोर सूं पिकअप करो!',
  },
  'Find items nearby, reserve instantly, pick up on the way': {
    hi: 'पास का सामान देखें, तुरंत रिज़र्व करें, रास्ते में पिकअप करें',
    'hi-Latn': 'Paas ka saaman dekhein, turant reserve karein, raaste me pickup karein',
    mwr: 'नजीक रो सामान देखो, झटपट रिज़र्व करो, रस्तै में पिकअप करो',
  },
  'Find Nearby Stores': {
    hi: 'पास की दुकानें देखें',
    'hi-Latn': 'Paas ki dukaanein dekhein',
    mwr: 'नजीक री दुरोणां देखो',
  },
  'ZAFF PICKUP • SKIP THE WAIT': {
    hi: 'ZAFF पिकअप • इंतज़ार छोड़ें',
    'hi-Latn': 'ZAFF pickup • skip the wait',
    mwr: 'ZAFF पिकअप • इंतजार छोड़ो',
  },
};
