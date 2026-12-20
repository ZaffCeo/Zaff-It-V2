/**
 * "Did you mean a different address?" — asked once, quietly, and never enforced.
 *
 * ## The four rules this hook obeys
 *
 * 1. **Never prompt for location at the pay step.** A permission dialog on the
 *    checkout screen is the single most expensive place to interrupt somebody. The
 *    hook reads the *existing* permission with `getForegroundPermissionsAsync()`
 *    and does nothing at all if it is not already granted — ReUse is where the app
 *    asks, and a customer who said no there has said no.
 *
 * 2. **A guess is worse than nothing.** No IP geolocation, no zone centre, no
 *    "Makrana" default: the comparison is between the address row's own `lat`/`lng`
 *    and a real device fix, or it does not happen.
 *
 * 3. **Bounded.** One fix with a three-second ceiling (`withTimeout`), because a
 *    cold GPS indoors can hang far longer than a checkout screen can wait. Timeout,
 *    denial and error all resolve to "no nudge".
 *
 * 4. **Silence is the default.** `metres` is `null` until we know something true,
 *    and the bar renders nothing for `null`.
 *
 * The dismissal is component state, not persisted — this is a nudge for *this*
 * checkout. Storing "the customer ignored an address warning in March" would be a
 * preference we invented on their behalf.
 */
import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { distanceMeters, type LatLng } from './distance';

/** Long enough for a warm fix indoors, short enough to beat the customer's thumb. */
const FIX_TIMEOUT_MS = 3_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address row's own pin. `lat`/`lng` are nullable, and that is fine: no pin, no nudge. */
async function addressPin(addressId: string): Promise<LatLng | null> {
  if (!isSupabaseConfigured() || !UUID.test(addressId)) return null;
  try {
    const { data, error } = await withTimeout(
      supabase.from('addresses').select('lat, lng').eq('id', addressId).maybeSingle(),
    );
    if (error || !data) return null;
    const row = data as { lat: number | null; lng: number | null };
    if (typeof row.lat !== 'number' || typeof row.lng !== 'number') return null;
    return { lat: row.lat, lng: row.lng };
  } catch {
    return null;
  }
}

/** Where the phone is, or null. Never asks for permission. */
async function devicePin(): Promise<LatLng | null> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return null;
    const position = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      FIX_TIMEOUT_MS,
    );
    const { latitude, longitude } = position.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { lat: latitude, lng: longitude };
  } catch {
    /* Denied, slow, no GPS, or a browser without geolocation: no nudge. */
    return null;
  }
}

export interface AddressDrift {
  /** Metres between the device and the chosen address, or null when unknown. */
  metres: number | null;
  /** True once the customer has said the address is right — hides it for this checkout. */
  dismissed: boolean;
  dismiss: () => void;
}

export function useAddressDrift(selectedAddressId: string | null): AddressDrift {
  const [metres, setMetres] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    /* A different address is a different question: the old answer, and the old
       dismissal, must not survive the customer changing their mind. */
    setMetres(null);
    setDismissed(false);
    if (!selectedAddressId) return;

    let alive = true;
    void (async () => {
      const [pin, here] = await Promise.all([addressPin(selectedAddressId), devicePin()]);
      if (!alive || !pin || !here) return;
      const distance = distanceMeters(here, pin);
      if (Number.isFinite(distance)) setMetres(distance);
    })();

    return () => {
      alive = false;
    };
  }, [selectedAddressId]);

  const dismiss = useCallback(() => setDismissed(true), []);

  return { metres, dismissed, dismiss };
}
