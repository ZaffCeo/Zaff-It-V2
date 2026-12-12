import { log } from '../../core/logging/logger.ts';
import { Platform } from 'react-native';
import { useFonts } from 'expo-font';
import { hasDevanagari, isDevanagariOnly } from './devanagari';
import { DEVANAGARI_FAMILY, devanagariFontMap } from './indicFontAssets';

/**
 * Indic (Devanagari) font layer — Hindi · Marwari · Hinglish.
 *
 * WHY THIS EXISTS
 * Android and iOS ship a system Devanagari face, but web does not always: a
 * browser without an Indic font (desktop Linux, some Windows installs, kiosk
 * and in-app webviews) draws Hindi as ▯▯▯ boxes — exactly what QA screenshots
 * caught. Even where a face exists, its weight and metrics are chosen by the
 * OEM, so Hindi and English text look mismatched inside the same screen.
 *
 * FIX — one font, two delivery paths, identical glyphs:
 *   web    → public/index.html @font-face + rel=preload (no JS cost; the
 *            browser only fetches it when Devanagari actually appears)
 *   native → expo-font useFonts() over assets/fonts/*.ttf
 * Both are Noto Sans Devanagari, SIL OFL 1.1 (see public/fonts/OFL.txt).
 *
 * The TTF map lives in `indicFontAssets.ts` / `.web.ts` so the 374 KB of native
 * font files never reach the web bundle — web reads the 118 KB woff2 instead.
 *
 * WHY WE APPEND INSTEAD OF REPLACE
 * Many screens set their own family (`PlusJakartaSans`, `Inter` from the shared
 * type scale). Replacing it would silently restyle those screens. Instead the
 * Indic family is appended: the browser resolves each character left to right,
 * so Latin text keeps exactly the face it had and only Devanagari falls through
 * to Noto.
 *
 * NATIVE CONSTRAINT
 * React Native does not support comma-separated fallback lists, and the bundled
 * face carries Devanagari glyphs only (no Latin letters, digits or ₹). So on
 * native the family is applied only when the whole string is Devanagari;
 * mixed strings keep the platform face and rely on the OS glyph fallback.
 */

/**
 * Font family to apply for a given rendered string, or `null` to leave the
 * element's font completely untouched.
 *
 * @param text        the string that will be rendered
 * @param currentFamily  the family the caller already set, if any
 */
export function indicFontFamilyFor(text: string, currentFamily?: string): string | null {
  if (!text || !hasDevanagari(text)) return null;

  if (Platform.OS === 'web') {
    // Append, never replace: Latin keeps its face, Devanagari resolves to Noto.
    if (!currentFamily) return `"${DEVANAGARI_FAMILY}"`;
    if (currentFamily.includes(DEVANAGARI_FAMILY)) return null; // already handled
    return `${currentFamily}, "${DEVANAGARI_FAMILY}"`;
  }

  // Native: single family only, so require a string the face fully covers.
  if (!isDevanagariOnly(text)) return null;
  return DEVANAGARI_FAMILY;
}

/** Loads the native face at app start. No-op on web (the browser owns the font). */
export function useIndicFonts(): void {
  const [loaded, error] = useFonts(devanagariFontMap);
  if (!loaded && error && __DEV__) {
    // Non-fatal and honest: the platform's own Devanagari face stays in use.
    log.warn('[fonts] Devanagari face unavailable, using the system face:', error.message);
  }
}
