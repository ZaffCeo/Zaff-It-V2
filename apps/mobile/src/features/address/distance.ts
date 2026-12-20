/**
 * How far is the customer from the address they picked?
 *
 * ## Why this file exists
 *
 * Wrong addresses are the most expensive mistake in grocery. A rider arrives at the
 * shop when the customer meant home, the order is refused, and we pay the delivery,
 * the refund and the support call — for a mistake one sentence could have caught.
 *
 * The two numbers that prevent it are already in the database: `addresses.lat`/`lng`
 * on the row, and the device's own fix from `expo-location`. The only thing missing
 * was the subtraction, so it lives here: pure, integer-typed metres, unit-tested,
 * with no dependency, no React and no network.
 *
 * ## What it is not
 *
 * This is not a geofence and never gates payment. It is a nudge, and the thresholds
 * below are deliberately generous: 300 m is further than a walk across Makrana's
 * main road — past that, "did you mean a different address?" is worth one line of
 * text. Past 5 km it is almost certainly a different place, and the sentence changes
 * rather than the rule.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Mean Earth radius (IUGG), in metres.
 *
 * Haversine on a sphere is accurate to ~0.5 % against a geodesic — 2.5 m over 500 m,
 * which is noise next to a 300 m threshold and much cheaper than Vincenty.
 */
const EARTH_RADIUS_M = 6_371_008.8;

/** The distance past which a nudge is worth showing. */
export const DRIFT_NEAR_LIMIT_M = 300;

/** The distance past which it is very probably the wrong place altogether. */
export const DRIFT_WRONG_PLACE_M = 5_000;

/**
 * Great-circle distance in metres.
 *
 * Returns `NaN` for non-finite input rather than silently reporting 0 — a screen
 * that shows "You're about 0 km away" from a broken coordinate would be worse than
 * one that shows nothing, and callers can drop a non-finite number with one check.
 */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const points = [a.lat, a.lng, b.lat, b.lng];
  if (!points.every((n) => typeof n === 'number' && Number.isFinite(n))) return Number.NaN;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  /* Clamp: floating point can push h a hair above 1 at antipodes, and asin of that
     is NaN — a distance that exists must stay finite. */
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type DriftTone = 'near' | 'far' | 'wrong-place';

/**
 * Which sentence the nudge gets, if any.
 *
 * `NaN` and negatives are `near` on purpose: an unknown distance must produce
 * silence, never an accusation that the customer got their own address wrong.
 */
export function driftTone(metres: number): DriftTone {
  if (!Number.isFinite(metres) || metres <= DRIFT_NEAR_LIMIT_M) return 'near';
  if (metres > DRIFT_WRONG_PLACE_M) return 'wrong-place';
  return 'far';
}

/**
 * The distance as a person says it: "0.4 km", "1.2 km".
 *
 * One decimal, always km — the nudge only appears past 300 m, so there is no
 * sub-kilometre case worth a second template in four languages. It is rounded to
 * 100 m because the device fix is "Balanced" accuracy and a confident "1.24 km"
 * would be a precision we do not have.
 */
export function formatKm(metres: number): string {
  if (!Number.isFinite(metres)) return '';
  const rounded = Math.max(0, Math.round(metres / 100) / 10);
  return rounded.toFixed(1);
}
