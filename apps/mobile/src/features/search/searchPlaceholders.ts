/**
 * The search field's rotating placeholders, as data.
 *
 * ## Why the lines are not in this file
 *
 * They live in the four locale dictionaries (`i18n/locales/*.ts`) as
 * `searchPlaceholder1…8`, because that is where every other translated string
 * lives and because `i18n:check` can only see copy it can find. A hardcoded array
 * of eight English lines here would be invisible to every gate in the repo — the
 * exact way the home feed's assurance strip stayed English for months.
 *
 * This module only knows the *order* and the *maths*: which key comes next, how
 * long a line is shown, and what to do when a language has fewer lines than the
 * long one. That makes it testable with `node --test` and keeps the component a
 * renderer.
 */
import type { AppLanguage } from '@/i18n/types';
import type { TranslationDictionary } from '@/i18n/types';

/** How long one suggestion stays before it slides away. Founder-directed: 2.8 s. */
export const PLACEHOLDER_ROTATION_MS = 2800;

/** The rotation order, named once. */
export const SEARCH_PLACEHOLDER_KEYS = [
  'searchPlaceholder1',
  'searchPlaceholder2',
  'searchPlaceholder3',
  'searchPlaceholder4',
  'searchPlaceholder5',
  'searchPlaceholder6',
  'searchPlaceholder7',
  'searchPlaceholder8',
] as const;

export type SearchPlaceholderKey = (typeof SEARCH_PLACEHOLDER_KEYS)[number];

/** The last-resort line, used only if a dictionary is missing a translation. */
const FALLBACK_LINE = 'Search anything...';

/**
 * Every placeholder for one language, in rotation order.
 *
 * Empty or missing strings are dropped rather than rendered as a blank field: a
 * gap in the rotation looks like a broken screen, and an empty placeholder is not
 * a suggestion. A language always has at least one line after this, because the
 * fallback is appended when the dictionary says nothing at all.
 */
export function placeholderLines(
  dictionary: Partial<Record<SearchPlaceholderKey, string>>,
): string[] {
  const lines = SEARCH_PLACEHOLDER_KEYS.map((key) => dictionary[key])
    .map((line) => (typeof line === 'string' ? line.trim() : ''))
    .filter((line) => line.length > 0);
  return lines.length > 0 ? lines : [FALLBACK_LINE];
}

/**
 * The line at `index`, wrapping.
 *
 * The modulo is what makes a stale index safe: switching from a language with
 * eight lines to one with fewer can leave the index past the end, and a crash or a
 * blank field there would be a bug the user sees. Wrapping is the whole guard.
 */
export function placeholderAt(lines: readonly string[], index: number): string {
  if (lines.length === 0) return FALLBACK_LINE;
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  const slot = ((safe % lines.length) + lines.length) % lines.length;
  return lines[slot] ?? FALLBACK_LINE;
}

/**
 * Where the rotation goes next.
 *
 * Restarting at 0 whenever the index is no longer valid is deliberate: after a
 * language change the first line of the new language is the one the founder
 * curated to be seen first.
 */
export function nextPlaceholderIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return (Math.trunc(index) + 1) % count;
}

/**
 * Whether the rotation should be running.
 *
 * Three conditions, all from the brief: the field must be empty, it must not have
 * focus, and the language must have more than one line to rotate through (a
 * single line that re-animates every 2.8 s is a flicker, not a feature).
 */
export function shouldRotate(input: {
  value: string;
  focused: boolean;
  lineCount: number;
  reducedMotion: boolean;
}): boolean {
  return (
    input.lineCount > 1 && !input.focused && input.value.trim().length === 0 && !input.reducedMotion
  );
}

/** True when a string is only Devanagari (used by the tests, not the app). */
export function isDevanagariOnly(value: string): boolean {
  const letters = value.replace(/[^\p{L}]/gu, '');
  return letters.length > 0 && /^[\u0900-\u097F]+$/.test(letters);
}

export type { AppLanguage, TranslationDictionary };
