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
 * `mr` ON A DEVICE MEANS MARWARI, BUT OUR KEY IS `mwr`
 *   The shipped language key is `mwr` (ISO 639-3 Marwari) because `mr` in
 *   BCP-47 is Marathi. Devices, however, do not report `mwr`: Android and iOS
 *   tag a Rajasthani household's phone as `mr-IN` far more often than not, and
 *   some browsers report `mwr`. So the mapping below is deliberately wider on
 *   the way *in* than our own key is — this file is the translation layer
 *   between what a phone says and what we ship.
 *
 *   History, because it explains the width: Pass 8 refused to match `mr` at all
 *   ("a Marathi speaker would get Marwari copy"), which meant every Marwari
 *   customer had to find the language chip by hand. Pass 10 fixed the behaviour
 *   but kept a key that looked like Marathi. Pass 11 fixed the key. Marwari and
 *   Hindi share Devanagari, so the rare Marathi-speaking visitor reads a
 *   slightly unfamiliar register — not a broken screen.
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
 * Accepted for Marwari: `mr` / `mr-*` (what phones report in our market),
 * `mwr` / `mwr-*` (the correct ISO 639-3 code), and `marwari` (seen in the wild
 * in a few Android vendor builds). All of them resolve to our `mwr` key.
 */
export function languageForLocale(tag: string | null | undefined): AppLanguage {
  if (!tag) return 'en';
  const lower = tag.toLowerCase();

  /*
   * Marwari. Widest match on purpose: phones say `mr`, the standard code is
   * `mwr`, and a couple of vendor builds literally say `marwari`.
   */
  if (lower === 'mr' || lower.startsWith('mr-')) return 'mwr';
  if (lower === 'mwr' || lower.startsWith('mwr-')) return 'mwr';
  if (lower === 'marwari') return 'mwr';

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
