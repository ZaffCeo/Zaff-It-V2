/**
 * "Nearby" needs a where.
 *
 * Zaff ReUse sorts by distance and the design prints metres on every card, so the
 * screen has to know roughly where the customer is standing. Two rules:
 *
 *   1. **Ask once, quietly.** No dialog on first paint; the permission is requested
 *      when a ReUse screen mounts, and a "no" is remembered by the OS, so the second
 *      ask never happens. A refused permission is not an error state — the cards fall
 *      back to the seller's area name and the sort falls back to newest.
 *
 *   2. **A guessed pin is worse than none.** We never infer a location from the zone,
 *      the IP or the address book: a distance computed from a guess is a number the
 *      customer will walk with. Low accuracy is deliberate — a 100 m fix is plenty for
 *      "2.1 km away" and cheaper than the GPS a maps screen would need.
 */
import { useEffect, useState } from 'react';
import * as Location from 'expo-location';

export type Origin = { lat: number; lng: number } | null;

let cache: Origin = null;
let checked = false;

/**
 * Reads the device's coarse position silently ONLY if location permission was
 * already granted by the customer (e.g. during delivery address setup). Calling
 * `requestForegroundPermissionsAsync()` unprompted on Home mount violates Play Store
 * contextual permission guidelines.
 */
export function useNearbyOrigin(): Origin {
  const [origin, setOrigin] = useState<Origin>(cache);

  useEffect(() => {
    if (checked) return;
    checked = true;
    let live = true;
    void (async () => {
      try {
        const existing = await Location.getForegroundPermissionsAsync();
        if (existing.status !== 'granted') return;
        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Low,
        });
        if (!live) return;
        cache = { lat: position.coords.latitude, lng: position.coords.longitude };
        setOrigin(cache);
      } catch {
        /* No GPS, no browser geolocation, or the user backgrounded the app: the
         * screens stay useful without a distance, so there is nothing to report. */
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  return origin;
}
