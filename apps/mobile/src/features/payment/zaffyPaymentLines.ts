/**
 * What Zaffy says on the payment page.
 *
 * The lines are the founder's, from the "Zaffy Payment Speech Bubble" brief: 50 in
 * Hinglish, 15 in each of English, Hindi and Marwari, with two slots reserved — one for
 * late nights, one for "someone else will scan the QR".
 *
 * Rules that matter:
 *   * the line always follows the app's language, never the cart's,
 *   * a line is not repeated until the language's set has been used up,
 *   * tapping the bubble shuffles (the page owns that),
 *   * no jargon: the customer is mid-decision, not reading documentation.
 *
 * Non-repeat history lives in module memory. It resets when the app restarts, which is
 * right for a quip — persisting it would mean a stale list survives a language change and
 * a reinstall, for no benefit to anyone.
 */
import { useCallback, useRef, useState } from 'react';
import type { AppLanguage } from '@/i18n';

export type ZaffyPaymentLanguage = 'en' | 'hi' | 'hinglish' | 'marwari';

/** The app's language codes, mapped to this catalogue's four voices. */
export function zaffyLanguageFor(language: AppLanguage | string | undefined): ZaffyPaymentLanguage {
  switch (language) {
    case 'en':
      return 'en';
    case 'hi':
      return 'hi';
    case 'mwr':
      return 'marwari';
    case 'hi-Latn':
      return 'hinglish';
    default:
      return 'hinglish';
  }
}

export const ZAFFY_PAYMENT_LINES: Record<ZaffyPaymentLanguage, readonly string[]> = {
  hinglish: [
    'Chhutta mat dhoondho! UPI maaro!',
    '₹10 ke note ki talaash band! UPI karo.',
    'Pocket khali hai? Phone se UPI karo!',
    'Cash dhoondhne mein chill na maaro, UPI karo.',
    'Chhutta nahi mila? Zaffy ko tension mat do!',
    'Purse ghisne se achha, ek UPI tap!',
    'Khule paise ka drama khatam. Seedha UPI!',
    'Darwaze pe "bhaiya change hai?" — bye bye!',
    'Notes gino mat, bass PIN daalo!',
    'Toota hua ₹20 note? Rehne do, UPI karo!',
    'UPI karo, main rocket ban ke aata hoon!',
    'Ek tap UPI, 25 min mein ghanti bajegi!',
    'Jitni der mein cash niklega, main pahunch jaunga!',
    'Fast bhookh lagi hai? Fast UPI karo!',
    'Door pe sirf bag lo, payment abhi niptao!',
    'No counting, no waiting — instant UPI!',
    'Rider ko time bachao, order tez pao!',
    'PIN daalo, cheetah daud pada!',
    'Quick order ka best dost: Quick UPI!',
    'Cash se slow? UPI se turbo!',
    'Zero extra fee, poora swaad. UPI best!',
    'Free hai, fast hai, safe hai — UPI!',
    'Smart Makrana pays with UPI!',
    'Coins bhi safe, bill bhi clear — UPI!',
    'Paisa seedha, tension zero. Try UPI!',
    'Refund chahiye? UPI pe turant wapas!',
    'Ek dum transparent — UPI se zero jhanjhat!',
    'Apne phone ka magic dikhao, UPI dabao!',
    'Card dhoondhne ki kya zarurat? UPI hai na!',
    'Wallet se zyada tez, seedha bank se UPI!',
    'Zaffy bolta hai: smart log UPI karte hain!',
    'Wink! Ek chhota UPI, bada sukoon.',
    'Meri speed pasand hai? UPI pasand aayega!',
    'Bag ready hai, bas tumhara UPI baaki!',
    'Cheetah ko chhutta pasand nahi, UPI do!',
    'High-five! Ab ek UPI tap bhi ho jaye?',
    'Zaffy ka favourite button: PhonePe / GPay!',
    'Main bhaagne ko ready, tum PIN daalo!',
    'Bina tension delivery chahiye? UPI lock karo!',
    'Dosti pakki, payment UPI se pakka!',
    'Raat ka order? Shanti se UPI karo!',
    'Papa ke phone se pay? QR scan karo!',
    'Mummy ne bheja hai? Chupchap UPI maaro!',
    'Chai thandi na ho, abhi UPI kar lo!',
    'Guest aane wale hain? UPI se speed badhao!',
    'Barish ya dhoop — cash mat bheego, UPI karo!',
    'Ghar pe sirf aap ho? UPI se bina jhanjhat!',
    'Ek scan, poora bill done!',
    'Makrana ka sabse tez checkout: UPI!',
    'Cash bhi chalega, par UPI dil jeetega!',
  ],
  en: [
    'Skip loose change! Pay fast with UPI.',
    'One UPI tap, doorstep in 25 minutes!',
    'Zero extra fee, instant & safe — UPI!',
    'No counting notes. Just enter your PIN!',
    'Zaffy loves speed. Tap UPI & relax!',
    'Paying from another phone? Scan QR!',
    'Faster checkout, instant refunds — UPI!',
    'Bag is packed — just tap UPI to zoom!',
    'Late-night order? Quietly pay via UPI!',
    'No cash drama at your door. Go UPI!',
    'Smart choice: zero-fee instant UPI!',
    'Card buried in wallet? Use UPI instead!',
    'Tap GPay, PhonePe, or Paytm — done!',
    'Save your rider time. Pay online now!',
    'Cash works too, but UPI wins on speed!',
  ],
  hi: [
    'छुट्टा मत ढूँढो! झटपट UPI करो!',
    'एक टैप UPI, 25 मिनट में घर पहुँचेगा!',
    'जीरो एक्स्ट्रा फीस, एकदम सुरक्षित — UPI!',
    'नोट गिनने की टेंशन नहीं, बस PIN डालो!',
    'ज़ैफ़ी तेज़ भागता है, आप तेज़ UPI करो!',
    'दूसरे फ़ोन से पे करना है? QR स्कैन करो!',
    'दरवाज़े पर सिर्फ़ बैग लो, पेमेंट अभी निपटाओ!',
    'स्मार्ट मकराना की पसंद — तुरंत UPI!',
    'रात का ऑर्डर? शांति से UPI करो!',
    'बारिश या धूप — कैश बचाओ, UPI चलाओ!',
    'रिफंड चाहिए? UPI पर तुरंत वापस!',
    'कार्ड ढूँढने की झंझट छोड़ो, UPI दबाओ!',
    'चाय ठंडी न हो, जल्दी UPI कर लो!',
    'बैग तैयार है, बस आपका UPI बाकी!',
    'कैश भी चलेगा, पर UPI दिल जीतेगा!',
  ],
  marwari: [
    'खुल्लो रिपियो मत ढूँढो! फटाफट UPI करो!',
    'एक दबाओ UPI, 25 मिनट म घर आ जाऊँ!',
    'जीरो एक्स्ट्रा खर्चा, एक दम सेफ — UPI!',
    'नोट गिणबा री झंझट कोनी, बस PIN लगाओ!',
    'ज़ैफ़ी दौड़बा तैयार है, थे UPI करो!',
    'दूजा फ़ोन सूँ पे करणो है? QR स्कैन करो!',
    'बारणे बस थैलो लो, पेमेंट अभी निपटाओ!',
    'होशियार मकराणा रो पहलो साथ — UPI!',
    'रात रो ऑर्डर? आराम सूँ UPI करो!',
    'मेहमान आवबा वाला है? झट UPI करो!',
    'चाय ठंडी मत होबा दो, फट UPI करो!',
    'रिफंड चावे? UPI म तुरंत पाछो!',
    'कार्ड काढ़बा री माथापच्ची छोडो, UPI करो!',
    'थैलो तैयार है, बस थारो UPI बाकी!',
    'कैश भी चालसी, पण UPI सबसे चोखो!',
  ],
};

/** Reserved slots inside each list — contextual, not random. */
const SPECIAL_INDEX: Record<ZaffyPaymentLanguage, { night: number; familyQr: number }> = {
  hinglish: { night: 40, familyQr: 41 },
  en: { night: 8, familyQr: 5 },
  hi: { night: 8, familyQr: 5 },
  marwari: { night: 8, familyQr: 5 },
};

export function fallbackPaymentLine(language: ZaffyPaymentLanguage = 'hinglish'): string {
  return ZAFFY_PAYMENT_LINES[language]?.[0] ?? ZAFFY_PAYMENT_LINES.hinglish[0]!;
}

/**
 * The next line, given what has already been shown.
 *
 * Pure on purpose: `random` and `now` are arguments, so the "no repeat until the list is
 * used up" rule and the night/QR slots can be tested without a clock or a renderer.
 */
export function nextPaymentLine(options: {
  language?: ZaffyPaymentLanguage;
  shown?: readonly number[];
  preferFamilyQr?: boolean;
  now?: Date;
  random?: () => number;
  skipContextual?: boolean;
}): { line: string; index: number } {
  const language = options.language ?? 'hinglish';
  const lines = ZAFFY_PAYMENT_LINES[language] ?? ZAFFY_PAYMENT_LINES.hinglish;
  const random = options.random ?? Math.random;

  const pick = (index: number) => ({
    line: lines[index] ?? fallbackPaymentLine(language),
    index,
  });

  if (!options.skipContextual) {
    if (options.preferFamilyQr) {
      return pick(SPECIAL_INDEX[language].familyQr);
    }
    const hour = (options.now ?? new Date()).getHours();
    if (hour >= 22 || hour < 6) {
      return pick(SPECIAL_INDEX[language].night);
    }
  }

  const shown = new Set(options.shown ?? []);
  const fresh = lines.map((_, i) => i).filter((i) => !shown.has(i));
  const pool = fresh.length > 0 ? fresh : lines.map((_, i) => i);
  return pick(pool[Math.floor(random() * pool.length)] ?? 0);
}

/**
 * The page's view of the catalogue: a line, and a way to shuffle it.
 *
 * `preferFamilyQr` is reserved for the flow where somebody else scans — the payment page
 * does not know that yet, so it is passed through rather than guessed at.
 */
export function useZaffyPaymentLine(
  language: ZaffyPaymentLanguage,
  options?: { preferFamilyQr?: boolean },
) {
  /*
   * The first line is picked once, in a lazy state initialiser, and its index seeds the
   * "already shown" ref at construction time.
   *
   * It used to be `useState(() => { …; shown.current = [first.index]; return … })` — a
   * ref written during render, which the React compiler's `react-hooks/refs` rule (and
   * React's own guidance) rejects: a render that is thrown away would still have mutated
   * the ref. Seeding the ref's initial value instead keeps the write out of render and
   * leaves the shuffle history exactly as it was.
   */
  const [seed] = useState(() =>
    nextPaymentLine({ language, preferFamilyQr: options?.preferFamilyQr }),
  );
  const [state, setState] = useState(seed.line);
  const shown = useRef<number[]>([seed.index]);

  const shuffle = useCallback(() => {
    const next = nextPaymentLine({
      language,
      shown: shown.current,
      preferFamilyQr: options?.preferFamilyQr,
    });
    shown.current = [...shown.current, next.index];
    setState(next.line);
  }, [language, options?.preferFamilyQr]);

  return { line: state, shuffle };
}
