/**
 * App shell — everything the three variants share.
 *
 * ## Why the root arrives through a module specifier
 *
 * This file used to import `CustomerApp`, `SellerApp` and `RiderApp` and pick
 * one with a ternaries-on-`APP_VARIANT`. That *reads* like a build-time switch,
 * and the bundler does fold the branch — but it folds it *after* resolving
 * imports, so all three roots stayed in the module graph and all three shipped.
 * A probe of the customer Hermes bundle found `RiderDeliveryOtpScreen`,
 * `MerchantDashboardScreen` and the deposit reason codes inside it: 3 of 3
 * foreign-role markers leaked.
 *
 * So the only place a variant is chosen is now `metro.config.js`, which maps the
 * specifier `variant-root` to `src/variants/<APP_VARIANT>/index.ts` before
 * resolution ever happens. Metro walks exactly one tree. There is no branch to
 * fold correctly, so there is nothing for a missed fold to leak.
 *
 * `tsconfig.json` maps the same specifier to the customer root, which is the
 * least-privileged variant and the one this file must always typecheck against.
 * The seller and rider roots are typechecked as roots of their own (`tsc` on
 * their entry files), so a full app can never be unchecked.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import Constants from 'expo-constants';

import { track } from './src/core/analytics/index.ts';
import { installAnalyticsRelay } from './src/core/analytics/relaySink.ts';
import { setLogSink } from './src/core/logging/logger.ts';
import { createCrashTransport } from './src/core/logging/sentrySink.ts';
import { installRelaySink } from './src/core/logging/relaySink.ts';
import { installWebFocusRing } from './src/core/web/focusRing.ts';

/*
 * Crash reporting, wired once at boot.
 *
 * `EXPO_PUBLIC_SENTRY_DSN` is deliberately the only switch: absent DSN means no
 * transport, no request, no behaviour change — which is what a developer running
 * without Sentry, and CI, both want. The DSN is a publishable client key (it ships
 * inside every install); it still lives in `.env`/EAS secrets rather than this file
 * so rotating it does not need a code change.
 *
 * The transport is installed as the logger's sink, so every `log.error` in the app
 * already reports — no call site knows Sentry exists.
 */
const crashTransport = createCrashTransport({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  environment: __DEV__ ? 'development' : 'production',
  appVersion: Constants?.expoConfig?.version ?? 'unknown',
});
if (process.env.EXPO_PUBLIC_SENTRY_DSN) setLogSink(crashTransport.sink);
/*
 * …and then the `app_events` row, which wraps whatever sink that is. Order matters:
 * wrapping first would leave Sentry uninstalled.
 */
installRelaySink();

/*
 * The first real call site. One event, at boot, so the analytics seam is exercised by
 * the app rather than only by its tests — a module nobody calls is dead code with a
 * README. The rest of the vocabulary is wired where those actions happen.
 */
track('app_open', {
  variant: Constants?.expoConfig?.slug ?? 'customer',
  cold_start: true,
});
/*
 * …and then the destination. Installed *after* the boot event on purpose: the sink
 * replays what is already buffered, so `app_open` is uploaded once instead of twice.
 * Without this line the whole eight-event vocabulary lived and died in memory —
 * `checkout_started` and `order_placed` could never be compared in production.
 */
installAnalyticsRelay(Constants?.expoConfig?.version ?? null);
import { AppLockGate } from './src/core/security/AppLockGate';
import {
  CommonActions,
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { APP_VARIANT, VARIANT_LABEL } from '@/core/config/variant';
import AppRoot from 'variant-root';
import { CUSTOMER_LINKING } from '@/core/navigation/deepLinks';
import {
  subscribePushResponses,
  type PushNavigationTarget,
} from '@/integrations/notifications/push';
import { supabase } from '@/core/api/supabase';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { useIndicFonts } from '@/i18n/fonts';
import { LocaleGate } from '@/i18n/LocaleGate';
import { ErrorBoundary, installGlobalErrorHooks } from '@/components/ErrorBoundary';
import { useHeldRoles } from '@/features/persona/useHeldRoles';
import { LaunchSplashGate } from '@/features/launch/LaunchSplash';

export default function App(): React.JSX.Element {
  // One-time load of the bundled Devanagari face (web: CSS @font-face, native: expo-font).
  // Non-blocking by design — a missing font must never stop the app from rendering.
  useIndicFonts();
  /*
   * Lottie is initialised later, not here.
   *
   * This used to call `configureDotLottieWasm()`, which `require`d the whole
   * dotLottie player into the entry chunk — 157 KB parsed before first paint to
   * assign a WASM URL nothing had asked for yet. The renderer is now a dynamic
   * import inside `LocalLottie.web.tsx`, configured at the moment the first
   * player is created and gated on the connection being able to afford its
   * 1.8 MB WASM. See `docs/PERFORMANCE.md`.
   */
  /*
   * Errors React boundaries cannot see: a rejected promise, a throw inside a
   * timer. Installed here rather than in a module so it starts with the app and
   * is torn down with it. Before this existed, such an error was one console line
   * in a customer's browser and nothing anywhere else.
   */
  useEffect(() => installGlobalErrorHooks(), []);

  /* Web only: the browser's black focus rectangle on text fields, softened once. */
  useEffect(() => installWebFocusRing(), []);

  /*
   * Name the tab on web. All three variants can be open at once there, and three
   * tabs called "ZAFF-IT" are indistinguishable. Native apps get their name from
   * the launcher, which the build config sets per variant.
   */
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = VARIANT_LABEL[APP_VARIANT];
    }
  }, []);

  const colorScheme = useAppStore((s) => s.colorScheme);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const setSession = useAppStore((s) => s.setSession);
  const [navigationRef] = useState(() =>
    createNavigationContainerRef<Record<string, object | undefined>>(),
  );
  const pendingPushTargetRef = useRef<PushNavigationTarget | null>(null);

  const dispatchPushTarget = (target: PushNavigationTarget) => {
    if (navigationRef.isReady() && useAppStore.getState().hasCompletedOnboarding) {
      navigationRef.dispatch(CommonActions.navigate(target.name, target.params));
    } else {
      pendingPushTargetRef.current = target;
    }
  };

  useEffect(() => {
    if (APP_VARIANT !== 'customer') return;
    return subscribePushResponses((target) => {
      dispatchPushTarget(target);
    });
    // navigationRef is stable across renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasCompletedOnboarding || !pendingPushTargetRef.current) return;
    if (!navigationRef.isReady()) return;
    const target = pendingPushTargetRef.current;
    pendingPushTargetRef.current = null;
    navigationRef.dispatch(CommonActions.navigate(target.name, target.params));
  }, [hasCompletedOnboarding, navigationRef]);

  /*
   * Which personas this person may use, straight from `public.my_roles()`.
   *
   * Mounted at the shell rather than inside a screen so it runs for every
   * variant and every route: the seller console's door is decided by this
   * answer, and a screen-level fetch would leave the door shut until the user
   * happened to open the right screen.
   */
  useHeldRoles();

  useEffect(() => {
    let isMounted = true;

    /*
     * Session restore, once, for every variant. Restored rather than assumed:
     * Supabase keeps the session in storage, and the store is memory-only, so a
     * cold start has no role until this runs. `getSession` handles an absent
     * session by doing nothing (the setters below are the only place a role is
     * ever written), and the subscription covers sign-in and sign-out after it.
     */
    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      const user = data.session?.user ?? null;
      if (user) {
        if (APP_VARIANT === 'seller' || APP_VARIANT === 'rider') {
          useAppStore.getState().completeOnboarding();
        }
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        setSession(user.id, user.phone ?? null, metaRole ?? 'customer');
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      if (user) {
        if (APP_VARIANT === 'seller' || APP_VARIANT === 'rider') {
          useAppStore.getState().completeOnboarding();
        }
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        setSession(user.id, user.phone ?? null, metaRole ?? 'customer');
      } else {
        setSession(null, null);
      }
    });

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [setSession]);

  /*
   * Only the customer app takes links. The seller/rider/admin builds have their
   * own screen names, and handing them a customer linking config would mean a
   * `zaffit://` link resolving to a screen that does not exist in that binary —
   * the app would open on its first screen and look like it half-worked.
   */
  const linking = APP_VARIANT === 'customer' ? CUSTOMER_LINKING : undefined;

  /*
   * Web is the one surface that is not a phone, so it is the one that needs a
   * frame. Rendered full-bleed, a 1440px desktop stretched the hero, the tab bar
   * and every rail edge-to-edge (docs/audit-screenshots/06-desktop-1440.png).
   * The app is mobile-first; on web it sits in a centred column on a soft cream
   * stage instead. Native is untouched — `Platform.OS` is a build constant, so
   * the branch folds away in the RN bundle.
   */
  const isWeb = Platform.OS === 'web';

  return (
    <GestureHandlerRootView style={isWeb ? styles.webViewport : styles.root}>
      <SafeAreaProvider>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
        <View style={isWeb ? styles.webFrame : styles.root}>
          <ErrorBoundary>
            <NavigationContainer
              ref={navigationRef}
              linking={linking}
              onReady={() => {
                const pending = pendingPushTargetRef.current;
                if (pending && useAppStore.getState().hasCompletedOnboarding) {
                  pendingPushTargetRef.current = null;
                  navigationRef.dispatch(CommonActions.navigate(pending.name, pending.params));
                }
              }}
            >
              {/*
               * Exactly one root is in this build. `variant-root` is resolved by
               * Metro to `src/variants/<APP_VARIANT>/index.ts`, so a customer APK
               * contains no merchant, rider or admin screen: not hidden, absent —
               * and `npm run verify` proves it by grepping the built bundle.
               *
               * There is no omnibus fallback. `RootNavigator` (all four roles
               * behind a runtime `role ===` check) was deleted with this change, so
               * that shape cannot reappear by accident. The web build gets the
               * customer app; the admin console is its own app (`apps/admin`) on
               * the same RPCs.
               */}
              {/*
               * One language is in the bundle; the other three arrive on demand
               * (`i18n/index.ts`). The gate holds the first render until the
               * device's language is resident, so a Hindi customer never sees an
               * English splash — and an English customer never downloads Hindi.
               */}
              <LocaleGate>
                {/*
                The customer app opens on the brand: the founder's artwork with a
                live progress bar, held for one short moment over a shell that is
                already booting underneath. Overlay, not gate — the session
                restore and the first screen happen *behind* it, so the moment
                costs the customer nothing they would not have spent on a blank
                cream frame. Seller and rider are separate apps with their own
                chrome, and the customer mascot is not their mark, so the splash
                is the customer variant's alone.
              */}
                {APP_VARIANT === 'customer' ? (
                  <LaunchSplashGate>
                    <AppLockGate>
                      <AppRoot />
                    </AppLockGate>
                  </LaunchSplashGate>
                ) : (
                  <AppLockGate>
                    <AppRoot />
                  </AppLockGate>
                )}
              </LocaleGate>
            </NavigationContainer>
          </ErrorBoundary>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // The area around the app on a desktop viewport. A touch darker than the app
  // canvas so the centred column reads as intentional rather than as a bug.
  webViewport: {
    flex: 1,
    backgroundColor: SURFACE_CREAM.creamDeep,
  },
  // The app itself on web: a phone-width column, centred, painted with the same
  // canvas the screens use so the seam at the edge is invisible.
  webFrame: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: SURFACE_CREAM.background,
  },
});
