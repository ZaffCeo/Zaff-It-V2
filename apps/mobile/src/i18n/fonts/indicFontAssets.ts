/**
 * Native (iOS / Android) font map for the Devanagari face.
 *
 * Kept apart from `indicFontAssets.web.ts` so the ~374 KB of TTFs never reach
 * the web bundle: web reads the 118 KB woff2 declared in `public/index.html`.
 * Metro's platform-specific resolution picks `.web.ts` on web automatically.
 *
 * OFL 1.1 — see `public/fonts/OFL.txt`.
 */
export const DEVANAGARI_FAMILY = 'Noto Sans Devanagari';

export const devanagariFontMap: Record<string, number> = {
  [DEVANAGARI_FAMILY]: require('../../../assets/fonts/NotoSansDevanagari-Regular.ttf'),
  [`${DEVANAGARI_FAMILY} Bold`]: require('../../../assets/fonts/NotoSansDevanagari-Bold.ttf'),
};
