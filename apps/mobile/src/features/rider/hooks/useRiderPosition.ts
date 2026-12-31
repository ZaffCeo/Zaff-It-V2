/**
 * The rider's own position, for the map dot — and nothing else.
 *
 * ## Why not a watcher
 *
 * A `watchPositionAsync` subscription every 5 s is what a navigation app needs
 * and what a rider glancing at "how far is this drop" does not. It costs battery
 * on a 12-hour shift and it is the first thing a rider turns off. One fix when
 * the screen mounts (and when the task changes) is enough to place the dot; the
 * "Navigate" button still hands off to the phone's own navigator for turn-by-turn.
 *
 * ## Why it never blocks
 *
 * Every failure path returns `null` and the map draws without a dot:
 *
 *   - permission denied → no prompt loop, no error banner (the rider said no);
 *   - GPS off, indoors, or a 6 s timeout → `null`;
 *   - `expo-location` missing on a web/offline build → `null`.
 *
 * A missing blue dot is not a reason to hide a working map, and this hook is
 * never allowed to be the reason a rider cannot see their delivery.
 *
 * ## What it does not do (yet)
 *
 * It does not write `rider_locations`. That table has no writer anywhere in the
 * app — a server-side RPC is the missing piece, and it needs its own migration
 * rather than being smuggled in behind a map component. Until then this is a
 * local, in-memory reading; see `docs/SELLER_RIDER_APP_GAPS_2026-11-26.md` §3.
 */
import { useEffect, useRef, useState } from 'react';

import type { LatLng } from '@/features/map/zaffMapConfig';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';
import { useAppStore } from '@/store/useAppStore';

/** Long enough for a cold GPS fix, short enough that nobody waits on it. */
const FIX_TIMEOUT_MS = 6000;
let positionDisclosurePrompted = false;

export function useRiderPosition(enabled = true): LatLng | null {
  const [position, setPosition] = useState<LatLng | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    (async () => {
      try {
        /*
         * Imported lazily so a build without the native module (web export, an
         * old APK) still mounts the screen — the map simply has no dot.
         */
        const Location = await import('expo-location');

        const existing = await Location.getForegroundPermissionsAsync();
        let permission = existing;
        if (existing.status !== 'granted') {
          if (positionDisclosurePrompted) return;
          positionDisclosurePrompted = true;
          const ok = await confirmPermissionDisclosure(
            'location_rider',
            useAppStore.getState().language,
          );
          if (!ok || cancelled) return;
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (permission.status !== 'granted') return;

        const fix = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
        ]);
        if (!fix || cancelled || !mounted.current) return;

        const { latitude, longitude } = fix.coords;
        /* Same rule as the map's pins: `0,0` is the Gulf of Guinea, not Makrana. */
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        if (latitude === 0 && longitude === 0) return;

        setPosition({ lat: latitude, lng: longitude });
      } catch {
        /* No permission, no module, no GPS — the map draws without the dot. */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return position;
}
