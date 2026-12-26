/**
 * The lock screen, finally attached to something.
 *
 * ## Why this file exists
 *
 * `core/security/appLock.ts` shipped a complete biometric layer — availability
 * probing, opt-in storage, the prompt itself — and **nothing ever called it**.
 * The feature was documented, tested and invisible; a shopper with a wallet
 * balance could hand an unlocked phone to anyone.
 *
 * ## What it does
 *
 * A gate, not a screen. It renders its children until the lock is warranted, and
 * then renders the lock instead. Two triggers, both cheap:
 *
 *   - **Cold start**, if the user opted in and the hardware is enrolled.
 *   - **Returning from the background**, which is when a phone changes hands.
 *
 * ## What it deliberately does not do
 *
 * It never prompts on its own. A biometric prompt that appears unprompted is a
 * prompt the user dismisses — and the platform counts dismissals. The user taps
 * *Unlock*, then the OS asks. Failure keeps the gate closed; there is no "skip".
 *
 * It also never runs on web: `getLockAvailability` reports unavailable there, so
 * `isAppLockEnabled` is false and the gate is a passthrough.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View, type AppStateStatus } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, RADII, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

import { authenticateForAppLock, isAppLockEnabled } from './appLock';

export function AppLockGate({ children }: { readonly children: React.ReactNode }) {
  const t = getTranslation(useAppStore((st) => st.language));
  /** `null` while the opt-in is being read: render nothing rather than flicker. */
  const [locked, setLocked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const enabledRef = useRef(false);
  const appState = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null) ?? 'active',
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const enabled = await isAppLockEnabled(AsyncStorage.getItem);
      if (cancelled) return;
      enabledRef.current = enabled;
      setLocked(enabled);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const wentAway = appState.current === 'active' && next !== 'active';
      appState.current = next;
      /* Re-arm on the way out, not on the way back: by the time the app is active
         again the first frame may already be showing the wallet. */
      if (wentAway && enabledRef.current) setLocked(true);
    });
    return () => subscription.remove();
  }, []);

  const unlock = useCallback(async () => {
    setBusy(true);
    try {
      const ok = await authenticateForAppLock();
      if (ok) setLocked(false);
    } finally {
      setBusy(false);
    }
  }, []);

  if (locked === null) return null;
  if (!locked) return <>{children}</>;

  return (
    <View style={styles.root}>
      <Text style={styles.title}>{t.appLockTitle}</Text>
      <Text style={styles.body}>{t.appLockBody}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.appLockUnlockBtn}
        disabled={busy}
        accessibilityState={{ disabled: busy, busy: busy }}
        onPress={() => {
          void unlock();
        }}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonLabel}>{t.appLockUnlockBtn}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    backgroundColor: SURFACE_DARK.canvasLowest,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: SURFACE_DARK.textPrimary,
    textAlign: 'center',
  },
  body: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: SURFACE_DARK.textSecondary,
    textAlign: 'center',
  },
  button: {
    marginTop: 28,
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: SURFACE_DARK.onPrimary,
  },
});
