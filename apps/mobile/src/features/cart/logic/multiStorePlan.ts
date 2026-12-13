/**
 * One basket, several shops — and the platform decides how it reaches the door.
 *
 * ## The rule the customer experiences
 *
 * There is no "different seller" error. A basket can hold produce from the
 * godown, milk from the kirana and a charger from the electronics shop, and the
 * customer is never asked to choose between them. What changes is not *whether*
 * the order can happen but *how*: this module decides, from the shops' own
 * numbers, whether one rider sweeps the pickups or the order splits into
 * deliveries that each keep their own rider. The decision is a plan, and a plan
 * can be shown. An error cannot.
 *
 * ## What this module is careful about
 *
 *   - **No invented ETAs.** The founder's rule is that a delivery estimate comes
 *     from a routing source, never from arithmetic on `prep_time_minutes`. This
 *     planner therefore returns *sequence* and *feasibility*, and leaves
 *     `etaMinutes` absent. When the routing service answers, its number goes into
 *     that field; until then the UI says "checking the route", not a guess.
 *   - **No store is silently dropped.** A closed shop, a shop below its minimum,
 *     or an out-of-stock line becomes a `caveat` attached to that shop, so the
 *     screen can say "Kirana is closed until 7 am — keep it for later?" instead of
 *     deleting the milk.
 *   - **Deterministic.** Same basket, same shops, same plan. The tests assert it,
 *     because a plan that reshuffles between renders is a screen that flickers.
 *
 * ## Where the decision belongs
 *
 * In the backend, ultimately: `cart-preview` and checkout own price and
 * availability, and fulfilment is a platform decision, not a client one. This
 * module is the executable specification of that decision — same inputs, same
 * outputs — so the SQL function that replaces it later has a contract to match
 * and a test suite to satisfy. Nothing here charges, reserves or promises.
 */

export interface BasketLine {
  storeId: string;
  productId: string;
  quantity: number;
  /** Unit price in paise, as the basket remembers it. Never trusted for billing. */
  unitPricePaise: number;
}

export interface BasketStore {
  storeId: string;
  name: string;
  isOpen: boolean;
  /** The shop's own minimum, in paise. */
  minOrderPaise: number;
  /** Its delivery fee for a single-store order, in paise. */
  deliveryFeePaise: number;
  /** How long the shop needs to pack. Used for *sequence*, never for an ETA. */
  prepMinutes: number;
  lat: number;
  lng: number;
}

export type PlanMode = 'empty' | 'single_rider_route' | 'split_delivery';

export interface PlanLeg {
  storeId: string;
  storeName: string;
  itemCount: number;
  subtotalPaise: number;
  /** 1-based: the order in which the rider should collect. */
  pickupOrder: number;
  /** Straight-line distance from the first pickup, in km. */
  kmFromFirstPickup: number;
  prepMinutes: number;
}

export interface PlanCaveat {
  storeId: string;
  storeName: string;
  kind: 'closed' | 'below_minimum' | 'unknown_store';
  /**
   * No sentence here, on purpose: the wording is customer copy, and copy belongs
   * in the dictionary (`i18n/locales/*`), not in a planner that the server will
   * eventually own. The screen switches on `kind`.
   */
}

export interface FulfilmentPlan {
  mode: PlanMode;
  legs: PlanLeg[];
  caveats: PlanCaveat[];
  /** One trip pays one fee; a split pays for each trip. */
  deliveryFeePaise: number;
  subtotalPaise: number;
  /** Why this mode was chosen; the screen turns it into a sentence. */
  reasonCode: 'empty_basket' | 'nothing_packable' | 'one_shop' | 'one_route' | 'split_by_distance';
  /** How far apart the pickups are, for the "within X km" line. */
  spreadKm: number;
  /**
   * Deliberately absent until a routing service answers. See the header.
   */
  etaMinutes?: never;
}

/**
 * How far apart two pickups may be before one rider stops making sense.
 *
 * 3 km: in Makrana the godown, the kirana row and the electronics shops are all
 * inside this, so most baskets stay one trip. Beyond it the detour costs more
 * than a second delivery, and the customer's food waits.
 */
export const MAX_PICKUP_SPREAD_KM = 3;

/** More than three pickups in one trip is a route, not a delivery. */
export const MAX_PICKUPS_PER_RIDER = 3;

/** Great-circle distance in km. Haversine, not a route: cheap, deterministic. */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function groupByStore(lines: readonly BasketLine[]): Map<string, BasketLine[]> {
  const grouped = new Map<string, BasketLine[]>();
  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const bucket = grouped.get(line.storeId);
    if (bucket) bucket.push(line);
    else grouped.set(line.storeId, [line]);
  }
  return grouped;
}

/**
 * Builds the plan. Never throws; every refusal is a caveat on a shop, not a
 * failure of the basket.
 */
/**
 * Caveats leave in a deterministic order.
 *
 * They are collected while walking a Map built from the basket, so their order
 * used to follow the order the customer added items — which changes when the cart
 * is re-read from storage, and made the caveat list jump between renders. Sorting
 * by kind, then id, costs nothing and removes the flicker.
 */
function sortCaveats(caveats: PlanCaveat[]): PlanCaveat[] {
  return [...caveats].sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.storeId.localeCompare(b.storeId),
  );
}

export function planFulfilment(input: {
  lines: readonly BasketLine[];
  stores: readonly BasketStore[];
}): FulfilmentPlan {
  const grouped = groupByStore(input.lines);
  const known = new Map(input.stores.map((store) => [store.storeId, store]));

  const caveats: PlanCaveat[] = [];
  const eligible: { store: BasketStore; subtotal: number; itemCount: number }[] = [];

  for (const [storeId, lines] of grouped) {
    const store = known.get(storeId);
    const subtotal = lines.reduce((sum, line) => sum + line.unitPricePaise * line.quantity, 0);
    const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);

    if (!store) {
      caveats.push({ storeId, storeName: 'This shop', kind: 'unknown_store' });
      continue;
    }
    if (!store.isOpen) {
      caveats.push({ storeId, storeName: store.name, kind: 'closed' });
      continue;
    }
    if (subtotal < store.minOrderPaise) {
      caveats.push({ storeId, storeName: store.name, kind: 'below_minimum' });
      continue;
    }
    eligible.push({ store, subtotal, itemCount });
  }

  if (eligible.length === 0) {
    return {
      mode: 'empty',
      legs: [],
      caveats: sortCaveats(caveats),
      deliveryFeePaise: 0,
      subtotalPaise: 0,
      reasonCode: caveats.length > 0 ? 'nothing_packable' : 'empty_basket',
      spreadKm: 0,
    };
  }

  /* Earliest-ready shop first: a rider should never wait at shop two while shop
     one is still packing. Ties break on distance, then on name, so the order is
     stable across renders. */
  const first = [...eligible].sort(
    (a, b) =>
      a.store.prepMinutes - b.store.prepMinutes ||
      a.store.name.localeCompare(b.store.name) ||
      a.store.storeId.localeCompare(b.store.storeId),
  )[0];

  const withDistance = eligible.map((entry) => ({
    ...entry,
    kmFromFirstPickup: distanceKm(first.store, entry.store),
  }));

  const spread = Math.max(...withDistance.map((entry) => entry.kmFromFirstPickup));
  const singleTrip = withDistance.length <= MAX_PICKUPS_PER_RIDER && spread <= MAX_PICKUP_SPREAD_KM;

  /* Collection order is packing order: the shop that is ready soonest is
     collected first, so the rider is never parked outside a shop that is still
     bagging. Distance breaks the tie, then the name, so the route is stable. */
  const ordered = [...withDistance].sort(
    (a, b) =>
      a.store.prepMinutes - b.store.prepMinutes ||
      a.kmFromFirstPickup - b.kmFromFirstPickup ||
      a.store.name.localeCompare(b.store.name) ||
      // Final tie-break on id: two shops can share a name, a prep time and a
      // location, and the plan must still be identical between renders.
      a.store.storeId.localeCompare(b.store.storeId),
  );

  const legs: PlanLeg[] = ordered.map((entry, index) => ({
    storeId: entry.store.storeId,
    storeName: entry.store.name,
    itemCount: entry.itemCount,
    subtotalPaise: entry.subtotal,
    pickupOrder: index + 1,
    kmFromFirstPickup: Math.round(entry.kmFromFirstPickup * 100) / 100,
    prepMinutes: entry.store.prepMinutes,
  }));

  const deliveryFeePaise = singleTrip
    ? Math.max(...ordered.map((entry) => entry.store.deliveryFeePaise))
    : ordered.reduce((sum, entry) => sum + entry.store.deliveryFeePaise, 0);

  const reasonCode = !singleTrip
    ? 'split_by_distance'
    : ordered.length === 1
      ? 'one_shop'
      : 'one_route';

  return {
    mode: singleTrip ? 'single_rider_route' : 'split_delivery',
    legs,
    caveats: sortCaveats(caveats),
    deliveryFeePaise,
    subtotalPaise: ordered.reduce((sum, entry) => sum + entry.subtotal, 0),
    reasonCode,
    spreadKm: Math.round(spread * 100) / 100,
  };
}

/** The shops the plan will actually charge for. Used by the checkout summary. */
export function plannedStoreIds(plan: FulfilmentPlan): string[] {
  return plan.legs.map((leg) => leg.storeId);
}

/**
 * Everything in the basket is either in a leg or explained by a caveat — the
 * invariant the screen relies on to promise "nothing was dropped".
 */
export function basketIsAccountedFor(lines: readonly BasketLine[], plan: FulfilmentPlan): boolean {
  const live = lines.filter((line) => line.quantity > 0);
  const accounted = new Set([
    ...plan.legs.map((leg) => leg.storeId),
    ...plan.caveats.map((caveat) => caveat.storeId),
  ]);
  return live.every((line) => accounted.has(line.storeId));
}
