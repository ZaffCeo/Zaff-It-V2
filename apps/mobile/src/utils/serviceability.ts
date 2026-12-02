/**
 * Delivery serviceability — single source of truth for the Makrana zone.
 *
 * Used by the address book (to flag a saved address) and by checkout (to block
 * an order that the store/zone can never fulfil). Never invent a "we deliver
 * here" answer: unknown coordinates outside the pincode fall back to a strict
 * city-name match.
 */

/** Makrana Central — the zone the current fleet actually serves. */
export const MAKRANA_CENTER: { lat: number; lng: number } = { lat: 27.0378, lng: 74.7185 };

/** Makrana's own pincode — always serviceable. */
export const MAKRANA_PINCODE = '341505';

/** Straight-line radius (km) around Makrana Central that we still deliver to. */
export const SERVICE_RADIUS_KM = 12;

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

/**
 * True only for Makrana pincode, or a point inside the delivery radius.
 *
 * City names are matched exactly ("Makrana" / "Makrana, Rajasthan"), never by
 * substring — "Makrana Road, Jaipur" must stay unserviceable.
 */
export function isMakranaServiceable({ city, pincode, lat, lng }: ServiceabilityInput): boolean {
  if (pincode.trim() === MAKRANA_PINCODE) return true;

  const hasCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0);

  if (hasCoords) {
    return distanceKm(lat, lng, MAKRANA_CENTER.lat, MAKRANA_CENTER.lng) <= SERVICE_RADIUS_KM;
  }

  // Normalise whitespace around the separator too: geocoders and manual entry
  // both produce "Makrana , Rajasthan", which must not fail an exact match.
  const cleanCity = city
    .trim()
    .toLowerCase()
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ');
  return /^makrana(,? *rajasthan)?$/.test(cleanCity);
}
