/**
 * Connectivity state without a new dependency (P0 fix).
 *
 * - web: the browser's `navigator.onLine` + online/offline events (exact).
 * - native: a lightweight GET to the Supabase auth health endpoint every 30s
 *   while the app is in the foreground. No NetInfo module is installed and
 *   adding one would require a native rebuild, so we probe the one host the app
 *   cannot work without.
 *
 * Returns `true` until a failure is proven, so a probe never flashes an
 * "offline" banner on a healthy cold start.
 */
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SUPABASE_URL, isSupabaseConfigured } from '@/services/supabase';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';

const PROBE_INTERVAL_MS = 30_000;
const PROBE_TIMEOUT_MS = 8_000;

async function probeReachable(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  try {
    const response = await fetchWithTimeout(
      `${SUPABASE_URL}/auth/v1/health`,
      { method: 'GET' },
      PROBE_TIMEOUT_MS,
    );
    // Any HTTP answer from the server proves the network path works.
    return response.status > 0;
  } catch {
    return false;
  }
}

export function useNetworkStatus(): boolean {
  const [online, setOnline] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;
    const set = (value: boolean) => {
      if (mounted) setOnline(value);
    };

    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (nav && typeof nav.onLine === 'boolean') set(nav.onLine);
      const handleOnline = () => set(true);
      const handleOffline = () => set(false);
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
      }
      return () => {
        mounted = false;
        if (typeof window !== 'undefined' && window.removeEventListener) {
          window.removeEventListener('online', handleOnline);
          window.removeEventListener('offline', handleOffline);
        }
      };
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const runProbe = async () => {
      const reachable = await probeReachable();
      if (stopped) return;
      set(reachable);
      timer = setTimeout(() => void runProbe(), PROBE_INTERVAL_MS);
    };

    void runProbe();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || stopped) return;
      if (timer !== null) clearTimeout(timer);
      void runProbe();
    });

    return () => {
      mounted = false;
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return online;
}
