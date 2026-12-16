/**
 * One stylesheet, once: what a focused text field looks like on the web.
 *
 * React Native Web renders every `TextInput` as a real `<input>`, so Chrome paints
 * its own focus ring inside the field: a hard 2px black rectangle sitting inside a
 * rounded, cream-filled pill. `AuroraSearchField` had already worked around this
 * per field (its own comment notes that `outlineStyle: none` alone is not enough on
 * Chrome for Android), but every other field in the app — search, the ReUse sell
 * sheet, addresses, sign-in — still drew the rectangle.
 *
 * A soft brand halo replaces it: the focus cue stays visible for keyboard users,
 * the rectangle does not, and no component has to know.
 *
 * Guarded on `Platform.OS` rather than split into a `.web` twin: the import site
 * spells its extension (`./…/focusRing.ts`), and an explicit `.ts` defeats Metro's
 * platform resolution — the native no-op would have been bundled on web too, which
 * is exactly how the rectangle survived the first attempt at this fix.
 */
import { Platform } from 'react-native';

import { ACTIVE_BRAND } from '@zaff-it/shared/tokens';

const STYLE_ID = 'zaff-web-focus-ring';

export function installWebFocusRing(): void {
  if (Platform.OS !== 'web') return;
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;

  /*
   * 8-digit hex needs a 6-digit source; the brand token is one. Low alpha and a
   * wide spread on purpose: at 2px/33% the shadow reads as a drawn stroke around
   * the text, which is the rectangle again in a different colour. A 4px glow at
   * 20% reads as focus without drawing a box inside a pill.
   */
  const halo = `${ACTIVE_BRAND}33`;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    input:focus,
    textarea:focus,
    select:focus {
      outline: none !important;
      box-shadow: 0 0 0 4px ${halo} !important;
    }
  `;
  document.head.appendChild(style);
}
