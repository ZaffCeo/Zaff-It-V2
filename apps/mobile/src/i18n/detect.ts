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
 * DELIBERATE NON-CHOICES
 *   - `hi-Latn` (Hinglish) is never auto-selected. It is a *style* choice, not a
 *     region: a device reporting `hi-Latn` is far more likely to be a romanised
 *     Hindi keyboard than a customer who wants Hinglish UI. They get `hi`.
 *   - Marwari is matched on both `mr` (what Android/iOS report for Marathi) and
 *     `mwr` (the ISO 639-3 code for Marwari). We ship मारवाड़ी, so a Marathi tag
 *     resolving to it would be wrong — see the note below.
 */
import type { AppLanguage } from './types';

/**
 * Locale tag → shipped language.
 *
 * NOTE ON `mr`: we ship Marwari under the code `mr` for historical reasons (the
 * language picker and the dictionary key both use it). A real Marathi speaker's
 * device also reports `mr`, so matching it would hand a Marathi customer Marwari
 * copy. There is no honest way to tell the two apart from a locale tag, so `mr`
 * is NOT auto-detected — only the explicit `mwr` tag is, and Marwari remains a
 * deliberate pick in the language picker. `hi` is safe: Hindi and Marwari share
 * Devanagari and a Hindi-first screen is correct for a Marwari reader.
 */
export function languageForLocale(tag: string | null | undefined): AppLanguage {
  if (!tag) return 'en';
  const lower = tag.toLowerCase();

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
