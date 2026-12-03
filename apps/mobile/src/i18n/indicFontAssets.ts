/**
 * Native font assets — resolved by Metro for iOS/Android only.
 * The `.web.ts` sibling returns an empty map so the 374 KB of TTFs never enter
 * the web bundle (web uses the 118 KB woff2 in `public/fonts` instead).
 */
export const DEVANAGARI_FAMILY = 'Noto Sans Devanagari';

export const devanagariFontMap = {
  [DEVANAGARI_FAMILY]: require('../../assets/fonts/NotoSansDevanagari-Regular.ttf'),
  [`${DEVANAGARI_FAMILY} Bold`]: require('../../assets/fonts/NotoSansDevanagari-Bold.ttf'),
} as const;
