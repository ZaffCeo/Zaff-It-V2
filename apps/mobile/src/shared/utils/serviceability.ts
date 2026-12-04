/**
 * Delivery serviceability — single source of truth for the Makrana zones.
 *
 * These circles mirror `public.service_zones` in Supabase (verified against the
 * live database on 2026-12-02). The previous version assumed one 12 km circle
 * around Makrana, which promised delivery well outside what the store zones
 * actually cover — a customer 10 km out passed the app's gate and only failed
 * at the server. Keep this list in step with the table, not with the map.
 *
 * Used by the address book (to flag a saved address) and by checkout (to block
 * an order that the store/zone can never fulfil).
 */

export interface ServiceZone {
  code: string;
  name: string;
  lat: number;
  lng: number;
  /** Radius in km — `service_zones.radius_meters / 1000`. */
  radiusKm: number;
  baseDeliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
}

/** Active zones from `public.service_zones` (MKN-CENTRAL, MKN-BORAWAR-IND). */
export const MAKRANA_ZONES: ServiceZone[] = [
  {
    code: 'MKN-CENTRAL',
    name: 'Makrana Central & Railway Station',
    lat: 27.0378,
    lng: 74.725,
    radiusKm: 5,
    baseDeliveryFeePaise: 2000,
    freeDeliveryThresholdPaise: 19900,
  },
  {
    code: 'MKN-BORAWAR-IND',
    name: 'Makrana Borawar Road & Marble Mandi',
    lat: 27.0285,
    lng: 74.742,
    radiusKm: 6,
    baseDeliveryFeePaise: 2500,
    freeDeliveryThresholdPaise: 24900,
  },
];

/** Default map point for new addresses — the MKN-CENTRAL zone centre. */
export const MAKRANA_CENTER: { lat: number; lng: number } = {
  lat: MAKRANA_ZONES[0].lat,
  lng: MAKRANA_ZONES[0].lng,
};

/** Makrana's own pincode — used only when an address carries no coordinates. */
export const MAKRANA_PINCODE = '341505';

export interface ServiceabilityInput {
  city: string;
  pincode: string;
  lat?: number | null;
  lng?: number | null;
}

/** Great-circle distance in km between two coordinates. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** The zone that would serve this point, or null. */
export function zoneForPoint(lat: number, lng: number): ServiceZone | null {
  const match = MAKRANA_ZONES.filter(
    (zone) => distanceKm(lat, lng, zone.lat, zone.lng) <= zone.radiusKm,
  ).sort(
    (a, b) => distanceKm(lat, lng, a.lat, a.lng) - distanceKm(lat, lng, b.lat, b.lng),
  );
  return match[0] ?? null;
}

/**
 * True only for a point inside an active zone, or — when the address has no
 * usable coordinates — a Makrana pincode / exact city name.
 *
 * Coordinates win when both are present: a 341505 address 9 km from either
 * centre is not deliverable, and pretending otherwise just moves the failure
 * to the server. City names match exactly, never by substring — "Makrana
 * Road, Jaipur" must stay unserviceable.
 */
export function isMakranaServiceable({ city, pincode, lat, lng }: ServiceabilityInput): boolean {
  const hasCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0);

  if (hasCoords) {
    return zoneForPoint(lat, lng) !== null;
  }

  if (pincode.trim() === MAKRANA_PINCODE) return true;

  // Normalise whitespace around the separator too: geocoders and manual entry
  // both produce "Makrana , Rajasthan", which must not fail an exact match.
  const cleanCity = city
    .trim()
    .toLowerCase()
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ');
  return /^makrana(,? *rajasthan)?$/.test(cleanCity);
}
