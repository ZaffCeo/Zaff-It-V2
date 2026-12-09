/**
 * Which languages this launch ships — and which ones we have deliberately not
 * built yet.
 *
 * ── WHY A 4-LANGUAGE SET IS NOT A 3-LANGUAGE SET ────────────────────────────
 * The product decision for the Makrana pilot is: हिन्दी, English, मारवाड़ी, plus
 * Hinglish. Hinglish is not a fourth *market* language — it is the way a large
 * share of Makrana's young customers actually type ("bhai, 2 kilo aata add
 * karo"). Removing it would take away the register those customers read
 * fastest, so it stays; what changes is that it is no longer counted as a
 * market we are targeting.
 *
 * The important part is what is written down here: a language is either
 * **launched** (ships in the picker, every string translated) or **planned**
 * (not in the picker, no half-translated files in the bundle). The bug this
 * file exists to prevent is the third state — a language that is half built and
 * quietly shipping, which is exactly what Marwari was before Pass 8.
 *
 * ── ADDING A LANGUAGE WHEN A NEW CITY OPENS ─────────────────────────────────
 *   1. Add its code to `AppLanguage` in `types.ts`.
 *   2. Add a `locales/<code>.ts` file and a `LANGUAGE_LABELS` entry.
 *   3. Move the code from `PLANNED_MARKETS` to `LAUNCHED_LANGUAGES` here.
 *   4. `npm test` fails until every key and every legacy phrase exists, so a
 *      half-migrated language cannot ship by accident.
 */
import type { AppLanguage } from './types';

/**
 * The set the picker offers, in the order it offers them.
 *
 * English first because it is the master copy and the fallback; Marwari next
 * because the pilot is in Makrana; Hinglish last because it is a register, not
 * a region.
 */
/**
 * `mwr` = **मारवाड़ी (Marwari)**, the pilot's market language.
 *
 * It was keyed `mr` until Pass 11. `mr` means Marathi in BCP-47, and the
 * collision cost us twice: Pass 8 refused to auto-detect it ("a Marathi speaker
 * would get Marwari copy"), Pass 10 fixed the behaviour but had to write a
 * paragraph explaining why the key lied. The key is the correct ISO 639-3 code
 * now, so no explanation is needed. Devices still report `mr` — `detect.ts`
 * maps that to `mwr`, which is the right place for it.
 */
export const LAUNCHED_LANGUAGES = [
  'en',
  'hi',
  'mwr',
  'hi-Latn',
] as const satisfies readonly AppLanguage[];

/**
 * Languages we will add as Zaff-It opens new cities — listed so the decision is
 * visible rather than implied. Nothing here is in the bundle.
 *
 * `ur` is first in line but is a real project, not a copy exercise: Urdu is
 * right-to-left, so it needs `I18nManager` wiring, a Nastaliq face, and a
 * mirrored-layout pass. Guessing at it would ship a broken screen for a whole
 * neighbourhood, which is worse than shipping English.
 */
export const PLANNED_MARKETS: readonly {
  readonly code: string;
  readonly name: string;
  readonly why: string;
  readonly effort: 'low' | 'medium' | 'high';
}[] = [
  {
    code: 'ur',
    name: 'Urdu',
    why: 'Largest unmet language demand in Makrana; needs RTL support first.',
    effort: 'high',
  },
  {
    code: 'raj',
    name: 'Rajasthani (standardised)',
    why: 'Covers Dhundhari / Mewati when Jaipur and Kota open.',
    effort: 'medium',
  },
  {
    code: 'gu',
    name: 'Gujarati',
    why: 'Marble-trade shopkeepers and traders; same Devanagari-like font path.',
    effort: 'low',
  },
] as const;

/**
 * True when a language is actually shippable. The picker and the dictionary are
 * both driven by `LAUNCHED_LANGUAGES`, so this is a runtime guard for any code
 * that receives a language from storage or a deep link.
 */
export function isLaunchedLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && (LAUNCHED_LANGUAGES as readonly string[]).includes(value);
}
