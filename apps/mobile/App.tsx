import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { RootNavigator } from '@/navigation/RootNavigator';
import { supabase } from '@/core/api/supabase';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { useIndicFonts } from '@/i18n/fonts';
import { configureDotLottieWasm } from '@/core/platform/dotlottieWasm';
import { ErrorBoundary, installGlobalErrorHooks } from '@/components/ErrorBoundary';

export default function App(): React.JSX.Element {
  // One-time load of the bundled Devanagari face (web: CSS @font-face, native: expo-font).
  // Non-blocking by design — a missing font must never stop the app from rendering.
  useIndicFonts();
  // Point the web Lottie renderer at our own WASM copy instead of a CDN.
  // Runs once; a failure leaves the gradient-only tab bar, never a crash.
  configureDotLottieWasm();
  /*
   * Errors React boundaries cannot see: a rejected promise, a throw inside a
   * timer. Installed here rather than in a module so it starts with the app and
   * is torn down with it. Before this existed, such an error was one console line
   * in a customer's browser and nothing anywhere else.
   */
  useEffect(() => installGlobalErrorHooks(), []);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const setSession = useAppStore((s) => s.setSession);

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      const user = data.session?.user ?? null;
      if (user) {
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        setSession(user.id, user.phone ?? null, metaRole ?? 'customer');
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const user = session?.user ?? null;
        if (user) {
          const metaRole = user.app_metadata?.role as UserRole | undefined;
          setSession(user.id, user.phone ?? null, metaRole ?? 'customer');
        } else {
          setSession(null, null);
        }
      },
    );

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [setSession]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
        {/*
         * The boundary sits INSIDE the providers so a crash in a screen still
         * gets safe-area insets and a themed background, and OUTSIDE the
         * navigator so a render error in any screen cannot unmount the tree.
         * Before this, any throw in any of 43 screens was a blank white page.
         */}
        <ErrorBoundary>
          <NavigationContainer>
            <RootNavigator />
          </NavigationContainer>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
