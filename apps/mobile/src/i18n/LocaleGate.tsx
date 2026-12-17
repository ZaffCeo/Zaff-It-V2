/**
 * The boot gate that keeps a Hindi customer from seeing an English splash.
 *
 * ## The problem it solves
 *
 * Locale dictionaries are now separate chunks (`i18n/index.ts` explains why: ~400
 * KB of Urdu-script copy nobody reads was being parsed by everybody). Splitting
 * them created a race: the first render happens before the Hindi chunk has
 * arrived, and `getTranslation('hi')` answers in English until it does. On a
 * splash screen whose entire job is "pick your language", that flash is worse
 * than the bytes saved.
 *
 * So the tree does not render until the device's language is resident. The fetch
 * starts on mount, in parallel with everything else booting, and what the
 * customer sees while it lands is the app's own cream ground — the same surface
 * `RouteFallback` uses — rather than a white flash or an English title.
 *
 * ## Why it is not a spinner
 *
 * A spinner draws attention to a delay the customer would not otherwise notice.
 * On the device this app targets the gap is usually a frame or two; on a bad
 * network it reads as "the app is starting", which is true.
 *
 * ## What it does not do
 *
 * It does not gate language *switches*. Those await `loadLanguage` at the tap
 * (`SplashAndOnboardingScreen`, `LoginOtpScreen`, `AccountComplianceScreen`), so
 * the screen goes straight from one language to the next. Gating here instead
 * would unmount the navigator mid-session.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { useAppStore } from '@/store/useAppStore';
import { APP_VARIANT } from '@/core/config/variant';
import { LaunchSplashPlate } from '@/features/launch/LaunchSplash';
import type { AppLanguage } from './types';
import { getTranslation, isLanguageLoaded, loadLanguage } from './index';

export const LocaleGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const language = useAppStore((s) => s.language);
  /*
   * Residency is *derived*, not mirrored in effect state: a frame after the
   * chunk lands, `isLanguageLoaded` is already true and the tree renders. The
   * state below only exists to re-render when a load we started finishes —
   * which is why it is written in the promise, never synchronously in the
   * effect body.
   */
  const [justLoaded, setJustLoaded] = useState<AppLanguage | null>(null);

  useEffect(() => {
    let cancelled = false;
    // `loadLanguage` never rejects: it either fills the dictionary or leaves
    // English in place, and both mean "render the app".
    void loadLanguage(language).then(() => {
      if (!cancelled) setJustLoaded(language);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const ready = isLanguageLoaded(language) || justLoaded === language;
  if (!ready) {
    /*
     * The customer app's boot plate is its own splash artwork rather than a bare
     * cream frame: the native splash ends on this picture, so the handful of
     * frames before the language chunk lands are the same picture instead of a
     * flash of ground. It is the still plate — no bar — because nothing here is
     * measured progress yet, and a bar that does not move is a lie about state.
     */
    if (APP_VARIANT === 'customer') return <LaunchSplashPlate />;
    return <View style={styles.ground} accessibilityLabel={getTranslation(language).loadingText} />;
  }
  return <>{children}</>;
};

/**
 * The app's own cream ground, the same surface `RouteFallback` uses: a boot that
 * paints white reads as a glitch, a boot that paints the page colour reads as
 * starting.
 */
const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: SURFACE_CREAM.background },
});
