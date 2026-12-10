/**
 * Explore's pure logic — the part worth testing without a renderer.
 *
 * Everything here takes data in and returns a new value. No React, no icons, no
 * storage: a zone filter that drops a shuttered pharmacy, and a fare that widens
 * with distance, are rules a customer will notice the moment they are wrong, so
 * they must be provable in a test rather than eyeballed on a phone.
 */

import type {
  ExplorePartner,
  ExploreZone,
  KarigarProfile,
  LocalBusinessCard,
  MoveQuote,
  MoveQuoteInput,
  PharmacyProfile,
  PlaceZone,
  VehicleId,
  VehicleOption,
} from './exploreTypes.ts';
import { formatINR } from '@zaff-it/shared/money';

import { vehicles, type ExploreCopy } from './exploreSeed.ts';

/**
 * Does a partner serve the selected zone?
 *
 * `all` is the "no filter" value, not a place. A partner in Borawar must be visible
 * under `all` and under `borawar`, and invisible under `station_rd` — the whole
 * point of the zone chips is that a customer in Marble Mandi is not offered a
 * plumber 2 km past Borawar at a "20 min" ETA.
 */
export function inZone(partner: { zone: PlaceZone }, zone: ExploreZone): boolean {
  return zone === 'all' || partner.zone === zone;
}

/**
 * What a card is allowed to say about availability under the selected filter.
 *
 * A filtered zone is a *promise about a place*. If the customer taps "Borawar" and
 * the only plumber there is shut, hiding him leaves an empty screen that looks
 * broken, while showing him as "open" is a lie. The rule is therefore: show him,
 * keep his real state, and let the screen order open partners first — see
 * `sortByAvailability`.
 */
export function matchesZoneAndQuery<T extends ExplorePartner>(
  rows: readonly T[],
  zone: ExploreZone,
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return rows.filter((r) => inZone(r, zone));
  /*
   * The search box has to reach the fields a customer would actually type. Zone is
   * included because "borawar" is a thing people type into a town app, and the
   * karigar's role is included because "gas" should find the AC man.
   */
  return rows.filter((r) => {
    if (!inZone(r, zone)) return false;
    const haystack = `${r.name} ${r.zoneLabel} ${describe(r)}`.toLowerCase();
    return haystack.includes(q);
  });
}

/** The extra field each subtype is searched by. */
function describe(row: ExplorePartner): string {
  const k = row as Partial<KarigarProfile & PharmacyProfile>;
  return [k.roleLabel, k.handlesLabel, k.licenseLabel, k.deliveryEtaLabel]
    .filter((s): s is string => typeof s === 'string')
    .join(' ');
}

/**
 * Open partners first, then by distance — and never a re-sort that flips two rows
 * with the same distance on every render.
 *
 * `Array.prototype.sort` is not stable across engines for equal keys in older
 * runtimes; this app runs on React Native's Hermes, but the tie-break by `id` costs
 * nothing and makes the order deterministic, which is what a test needs.
 */
export function sortByAvailability<T extends ExplorePartner>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const aOpen = a.openState.kind === 'open' ? 0 : 1;
    const bOpen = b.openState.kind === 'open' ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    const aDist = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const bDist = b.distanceKm ?? Number.POSITIVE_INFINITY;
    if (aDist !== bDist) return aDist - bDist;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Verdict on a business card: is it open, and does it say so honestly?
 *
 * Kept separate from the renderer because the *wording* is the product decision:
 * a shut shop says when it reopens, never a bare "Closed".
 */
export function openLabel(openState: ExplorePartner['openState']): string {
  return openState.kind === 'open' ? openState.label : `${openState.label} · ${openState.reopens}`;
}

// ── Zaff Move: the estimate ──────────────────────────────────────────────────

/** Zone centroids, in kilometres, roughly as the town sits. */
const ZONE_KM: Record<PlaceZone, { x: number; y: number }> = {
  station_rd: { x: 0, y: 0 },
  marble_mandi: { x: 2.6, y: 1.1 },
  gunawati: { x: 1.4, y: 3.2 },
  borawar: { x: 4.1, y: 0.6 },
};

/**
 * Distance between two zones, in km, rounded to one decimal.
 *
 * This is a straight line between zone centres, and it says so in the UI ("seed
 * estimate"). It is not a route: until the live map feeds Move a real polyline,
 * pretending to a road distance would be the same class of invention as a fake
 * rating.
 */
export function zoneDistanceKm(from: PlaceZone, to: PlaceZone): number {
  if (from === to) return 0;
  const a = ZONE_KM[from];
  const b = ZONE_KM[to];
  return Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10;
}

/**
 * Fare band for a vehicle over a distance.
 *
 * The model is deliberately boring:
 *
 *   fare = base + perKm × km
 *
 * and the band is ±12% of that, because a fixed meter on a town road is a promise
 * nobody can keep. Rounding is to the nearest ₹5 so the card reads like a rate card
 * rather than a calculator.
 *
 * **Heavy logistics is not priced here.** A hydra crane needs tonnage, access and a
 * site visit; the function returns `requiresRfq` and the *from* price only, so the
 * screen cannot accidentally print a confident number for a marble slab.
 */
export function moveQuote(input: MoveQuoteInput, t: ExploreCopy): MoveQuote {
  const vehicle = vehicles(t).find((v) => v.id === input.vehicle);
  if (!vehicle) {
    throw new Error(`unknown vehicle: ${input.vehicle}`);
  }
  const km = Math.max(0, input.distanceKm);

  if (vehicle.isHeavyLogistics) {
    const fromPaise = vehicle.fromInr * 100;
    return {
      vehicle: vehicle.id,
      farePaise: { min: fromPaise, max: fromPaise },
      etaLabel: vehicle.etaLabel,
      requiresRfq: true,
      basisLabel: t.explore2MoveRfqBasis,
    };
  }

  /*
   * Integer paise throughout, in this order:
   *
   *   basePaise  = the card's ₹ floor, ×100  (2500, 4000, ...)
   *   perKmPaise = the rate, ×100            (700, 1200, 2200, 800)
   *   billableKm = km *beyond* the card's included distance ("₹25 (2 km)" means the
   *                first 2 km are in the base — billing them twice is the oldest
   *                fare complaint there is)
   *   distance   = billable km in *tenths*, so the product stays integer
   *
   * `Math.round(perKmPaise * km)` alone would put a float back in the middle of a
   * money calculation and give 85.1 rupees a chance to land on 85.099999. The band
   * is ±12% done in integers (×88/100, ×112/100) and rounded to ₹5 steps at the
   * end, which is the only place a rounding decision is visible to the customer.
   */
  const basePaise = vehicle.fromInr * 100;
  const perKmPaise = perKmFor(vehicle.id) * 100;
  const billableTenths = Math.max(0, Math.round((km - vehicle.baseKmIncluded) * 10));
  const distancePaise = Math.round((perKmPaise * billableTenths) / 10);
  const raw = basePaise + distancePaise;

  const min = roundToPaise5(Math.floor((raw * 88) / 100));
  const max = roundToPaise5(Math.ceil((raw * 112) / 100));

  return {
    vehicle: vehicle.id,
    farePaise: { min, max },
    etaLabel: vehicle.etaLabel,
    requiresRfq: false,
    /*
     * The basis line names the two inputs the customer can verify: the base fare
     * they saw on the card, and the distance the map shows. Anything else ("surge",
     * "convenience") is a number they cannot argue with, which is how fare apps
     * lose a small town.
     */
    /*
     * The basis line is built from the dictionary's template and the same two
     * numbers, formatted through `formatINR`. A hand-built rupee string here would be
     * the one string in the feature the money test cannot see.
     */
    basisLabel:
      km <= vehicle.baseKmIncluded
        ? t.explore2MoveBasisBase.replace('{base}', formatINR(basePaise, { trimZeros: true }))
        : t.explore2MoveBasisFull
            .replace('{base}', formatINR(basePaise, { trimZeros: true }))
            .replace('{perKm}', formatINR(perKmPaise, { trimZeros: true }))
            // What the meter actually charges for, not the map distance.
            .replace('{km}', String(Math.round((km - vehicle.baseKmIncluded) * 10) / 10)),
  };
}

function perKmFor(id: VehicleId): number {
  switch (id) {
    case 'city_bike':
      return 7;
    case 'auto_sawari':
      return 12;
    case 'chhota_hathi':
      return 22;
    case 'parcel':
      return 8;
    case 'hydra_crane':
      return 0; // never priced here; see moveQuote
    default: {
      const never: never = id;
      throw new Error(`unpriced vehicle: ${String(never)}`);
    }
  }
}

/**
 * Round a paise amount to the nearest ₹5, never below zero.
 *
 * The unit matters: this is the last step of the calculation, and it exists so the
 * band lands on numbers a rate card would print (₹85, not ₹84.37).
 */
export function roundToPaise5(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.max(0, Math.round(paise / 500) * 500);
}

/** Kept for the rupee-shaped callers and tests; prefer `roundToPaise5`. */
export function roundTo5(inr: number): number {
  if (!Number.isFinite(inr)) return 0;
  return Math.max(0, Math.round(inr / 5) * 5);
}

/**
 * The vehicles a customer can pick *for this trip*.
 *
 * A hydra crane is only offered from the Marble Mandi side, because that is where
 * the slabs are — offering it from Gunawati would be a booking nobody can serve.
 */
export function vehiclesForPickup(pickup: PlaceZone, t: ExploreCopy): VehicleOption[] {
  return vehicles(t).filter((v) => !v.isHeavyLogistics || pickup === 'marble_mandi');
}

/**
 * The "what is available right now" line on the hub's Move card.
 *
 * Counts the *open* partners rather than the total, because a card that says
 * "7 karigars" when four are shut is the small overstatement the whole feature is
 * trying not to make.
 */
export function availableNowCount(rows: readonly ExplorePartner[]): number {
  return rows.filter((r) => r.openState.kind === 'open').length;
}

/** Businesses, filtered and ordered the same way partners are. */
export function visibleBusinesses(
  rows: readonly LocalBusinessCard[],
  zone: ExploreZone,
  query: string,
): LocalBusinessCard[] {
  const q = query.trim().toLowerCase();
  const filtered = rows.filter((b) => {
    if (!inZone(b, zone)) return false;
    if (q.length === 0) return true;
    return `${b.shopName} ${b.categoryLabel} ${b.zoneLabel}`.toLowerCase().includes(q);
  });
  return [...filtered].sort((a, b) => {
    const ao = a.openState.kind === 'open' ? 0 : 1;
    const bo = b.openState.kind === 'open' ? 0 : 1;
    return ao - bo || (a.id < b.id ? -1 : 1);
  });
}
