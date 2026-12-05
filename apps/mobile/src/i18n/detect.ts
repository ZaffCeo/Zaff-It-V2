/**
 * Which shipped language should a brand-new install open in?
 *
 * The store ships four languages but the app used to start every customer in
 * English (`language: 'en'` in `useAppStore`), so a Makrana household that reads
 * Hindi saw an English screen first and had to find the language chip. Detect
 * instead, and fall back to English only when nothing matches.
 *
 * WHY THIS IS A PURE FUNCTION AND NOT A HOOK
 *   `expo-localization` is a native module — importing it pulls a native
 *   dependency into every test process and makes this logic untestable. The
 *   module is read once at the call site (`detectDeviceLanguage()` below) and the
 *   mapping lives here, so `node --test` can check every locale tag we claim to
 *   support without a device.
 *
 * `mr` IS MARWARI, NOT MARATHI
 *   In this codebase `mr` is the code for **मारवाड़ी (Marwari)** — the market
 *   language of the Makrana pilot, alongside Hindi and English. It is not
 *   Marathi, and the earlier version of this file was wrong to say so: it
 *   deliberately refused to detect `mr` on the theory that a Marathi speaker's
 *   device would land on Marwari copy.
 *
 *   That reasoning had the product backwards. Marwari is a *launched market
 *   language* (see `languages.ts`), so a device reporting `mr` in Rajasthan is
 *   far more likely to be a Marwari household than a Marathi one, and refusing
 *   to detect it meant every Marwari customer had to find the language chip.
 *   Marwari and Hindi share Devanagari and are mutually intelligible enough in
 *   reading that the cost of the rare Marathi-speaking visitor is a slightly
 *   unfamiliar register — not a broken screen.
 *
 * DELIBERATE NON-CHOICE
 *   - `hi-Latn` (Hinglish) is never auto-selected. It is a *style* choice, not a
 *     region: a device reporting `hi-Latn` is far more likely to be a romanised
 *     Hindi keyboard than a customer who wants Hinglish UI. They get `hi`.
 */
import type { AppLanguage } from './types';

/**
 * Locale tag → shipped language.
 *
 * `mwr` is the ISO 639-3 code for Marwari and is matched too, because some
 * Android builds and every browser we control report it that way.
 */
export function languageForLocale(tag: string | null | undefined): AppLanguage {
  if (!tag) return 'en';
  const lower = tag.toLowerCase();

  /* Marwari: `mr` (what Android/iOS report in our market) and `mwr`. */
  if (lower === 'mr' || lower.startsWith('mr-')) return 'mr';
  if (lower === 'mwr' || lower.startsWith('mwr-')) return 'mr';

  if (lower === 'hi' || lower.startsWith('hi-')) {
    /* `hi-Latn` is a transliteration tag, not a request for Hinglish UI. */
    return 'hi';
  }
  return 'en';
}

/**
 * The device's preferred language, as one of ours.
 *
 * Reads `expo-localization` lazily so this file stays importable in tests. The
 * dependency is optional at runtime: if it is absent (an old dev build) the app
 * falls back to English rather than crashing at boot.
 */
export function detectDeviceLanguage(): AppLanguage {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const localization = require('expo-localization') as {
      getLocales?: () => { languageTag?: string; languageCode?: string }[];
    };
    const locales = localization.getLocales?.() ?? [];
    const first = locales[0];
    return languageForLocale(first?.languageTag ?? first?.languageCode ?? null);
  } catch {
    return 'en';
  }
}
