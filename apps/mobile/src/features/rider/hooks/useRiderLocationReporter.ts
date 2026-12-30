/**
 * `useRiderLocationReporter` — the rider half of the tracking map.
 *
 * `useRiderPosition` gives the rider's own map a dot and deliberately never
 * writes: one fix, no watcher, no server call. This hook is the other job —
 * telling the customer where the rider is — and it is a watcher, so it is only
 * ever mounted while a delivery is actually in hand.
 *
 * ## Why it costs almost nothing
 *
 *   - `timeInterval`/`distanceInterval` make the OS deliver a fix roughly every
 *     20 s / 30 m, which is coarser than the server's own 15 s / 25 m rule, so
 *     most callbacks are skipped before a request is even made.
 *   - `shouldReport` re-checks the rule locally; a rider waiting at a red light
 *     sends nothing.
 *   - The client counts as "sending" only when it actually calls the RPC, so a
 *     stationary rider's phone writes zero rows and zero history.
 *   - A fix vaguer than 250 m is dropped: it is a cell-tower guess, and storing
 *     it would move the customer's dot by a kilometre for no reason.
 *
 * ## Why it stops
 *
 * Background is not a nicety here. Android's background-location permission is a
 * Play declaration, and a watcher that keeps running with the screen off is what
 * the permission exists for. This hook is foreground-only by design: when the app
 * leaves the foreground the subscription is removed, and it comes back when the
 * rider returns. A rider who locks their phone mid-delivery stops pinging, the
 * customer sees "location paused", and nothing is billed in the meantime.
 */
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAppStore } from '@/store/useAppStore';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';
import {
  TRACK_WATCH_DISTANCE_M,
  TRACK_WATCH_INTERVAL_MS,
  TRACK_WORST_ACCURACY_METERS,
  shouldReport,
  type TrackPoint,
} from '@/features/tracking/riderTrack.ts';

export function useRiderLocationReporter(taskId: string | null): void {
  const last = useRef<{ point: TrackPoint; atMs: number } | null>(null);

  useEffect(() => {
    last.current = null;
  }, [taskId]);

  useEffect(() => {
    if (taskId === null || !isSupabaseConfigured()) return;

    let cancelled = false;
    let subscription: { remove: () => void } | null = null;

    const send = async (
      point: TrackPoint,
      accuracy: number | null,
      heading: number | null,
      speed: number | null,
    ) => {
      if (accuracy !== null && accuracy > TRACK_WORST_ACCURACY_METERS) return;
      const now = Date.now();
      if (!shouldReport(last.current, point, now)) return;
      last.current = { point, atMs: now };
      try {
        await supabase.rpc('rider_report_location', {
          p_task_id: taskId,
          p_lat: point.lat,
          p_lng: point.lng,
          p_heading: heading,
          p_speed_mps: speed,
          p_accuracy_meters: accuracy,
        });
      } catch {
        /*
         * A failed ping is not worth a banner: the next fix retries in 20 s and
         * the customer's card already labels a stale dot. Clear the "last sent"
         * marker so the next identical position is retried rather than skipped.
         */
        last.current = null;
      }
    };

    const start = async () => {
      try {
        const Location = await import('expo-location');
        const existing = await Location.getForegroundPermissionsAsync();
        let permission = existing;
        if (existing.status !== 'granted') {
          const lang = useAppStore.getState().language;
          const ok = await confirmPermissionDisclosure('location_rider', lang);
          if (!ok || cancelled) return;
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (permission.status !== 'granted' || cancelled) return;

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: TRACK_WATCH_INTERVAL_MS,
            distanceInterval: TRACK_WATCH_DISTANCE_M,
          },
          (fix) => {
            const { latitude, longitude, accuracy, heading, speed } = fix.coords;
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
            if (latitude === 0 && longitude === 0) return;
            void send(
              { lat: latitude, lng: longitude },
              Number.isFinite(accuracy) ? accuracy : null,
              Number.isFinite(heading) ? heading : null,
              Number.isFinite(speed) ? speed : null,
            );
          },
        );
      } catch {
        /* No module, no permission, no GPS: the rider's own screen still works. */
      }
    };

    const stop = () => {
      subscription?.remove();
      subscription = null;
    };

    if (AppState.currentState === 'active') void start();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        void start();
      } else {
        stop();
      }
    });

    return () => {
      cancelled = true;
      stop();
      sub.remove();
    };
  }, [taskId]);
}

export default useRiderLocationReporter;
