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
import { isLanguageLoaded, loadLanguage } from './index';

export const LocaleGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const language = useAppStore((s) => s.language);
  const [ready, setReady] = useState(() => isLanguageLoaded(language));

  useEffect(() => {
    if (isLanguageLoaded(language)) {
      setReady(true);
      return undefined;
    }
    let cancelled = false;
    setReady(false);
    // `loadLanguage` never rejects, so there is no error state to model: it
    // either fills the dictionary (render the app) or leaves English in place
    // (also render the app — just in the fallback language).
    void loadLanguage(language).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  if (!ready) return <View style={styles.ground} accessibilityLabel="Starting" />;
  return <>{children}</>;
};

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: SURFACE_CREAM.background },
});
