/**
 * Web font assets — intentionally empty.
 *
 * On web the face is declared as a CSS @font-face in `public/index.html` and
 * fetched by the browser as a 118 KB woff2 (with `unicode-range`, so it is only
 * downloaded when Devanagari characters actually render). Loading the native
 * TTFs here as well would add ~374 KB to the bundle for no benefit.
 */
export const DEVANAGARI_FAMILY = 'Noto Sans Devanagari';

export const devanagariFontMap: Record<string, number> = {};
