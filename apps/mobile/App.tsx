import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { RootNavigator } from '@/navigation/RootNavigator';
import { supabase } from '@/services/supabase';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { useIndicFonts } from '@/i18n/indicFont';
import { configureDotLottieWasm } from '@/services/dotlottieWasm';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { OfflineBanner } from '@/components/OfflineBanner';
import { DialogHost } from '@/components/ui/DialogHost';

export default function App(): React.JSX.Element {
  // One-time load of the bundled Devanagari face (web: CSS @font-face, native: expo-font).
  // Non-blocking by design — a missing font must never stop the app from rendering.
  useIndicFonts();
  // Point the web Lottie renderer at our own WASM copy instead of a CDN.
  // Runs once; a failure leaves the gradient-only tab bar, never a crash.
  configureDotLottieWasm();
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
      {/* Catch any render crash instead of showing a blank screen. */}
      <AppErrorBoundary>
        <SafeAreaProvider>
          <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
          <NavigationContainer>
            <RootNavigator />
          </NavigationContainer>
          {/* Real Modal behind showDialog() — Alert.alert is a web no-op. */}
          <DialogHost />
          <OfflineBanner />
        </SafeAreaProvider>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
