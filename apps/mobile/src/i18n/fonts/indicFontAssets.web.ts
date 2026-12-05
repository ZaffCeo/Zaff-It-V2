/**
 * Web font map — deliberately empty.
 *
 * On web the Devanagari face is loaded by `public/index.html` (`@font-face` +
 * `rel=preload`), so the browser fetches it only when Devanagari actually
 * renders and the JS bundle never carries the TTFs. Returning no map here keeps
 * `useFonts()` a no-op on web instead of pulling 374 KB into the bundle.
 */
export const DEVANAGARI_FAMILY = 'Noto Sans Devanagari';

export const devanagariFontMap: Record<string, number> = {};
