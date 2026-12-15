/**
 * The arithmetic behind the rider dot — no React, no network, no device.
 *
 * ## The question this module answers
 *
 * "Rider ko map par dikhao, bina server bill badhaye." Three numbers decide that
 * bill, and all three are chosen here rather than in a screen:
 *
 *   1. **How often we ask.** Every extra poll is a request; every request is CPU
 *      on the database plus egress. A rider at 25 km/h covers ~104 m in 15 s, and
 *      a dot that lags one poll behind is ~100 m off — well inside the accuracy
 *      of the phone's own GPS. Polling faster than 15 s buys detail the sensor
 *      does not have.
 *   2. **How often the rider writes.** That is throttled server-side in 157 (15 s
 *      / 25 m) so a modified client cannot turn its phone into a write amplifier.
 *      `TRACK_WRITE_*` here mirrors those constants for the reporter hook, and
 *      the SQL is the authority if the two ever disagree.
 *   3. **When we stop.** A delivered order has no moving dot. Stopping is the
 *      cheapest optimisation in the file: zero requests, zero writes, and no
 *      socket left open on a screen nobody is looking at.
 *
 * ## Why a poll and not a realtime socket
 *
 * Realtime is billed per message and per peak connection, and a websocket per
 * open tracking screen is a *concurrent connection* for as long as the customer
 * stares at the map. A 15 s poll is billed as one ordinary PostgREST request
 * against a single-row function — no message quota, no connection ceiling, and
 * it reconnects for free after a tunnel. `docs/RIDER_TRACKING_COST.md` carries
 * the comparison in rupees; the short version is that polling costs less than a
 * tenth of realtime at pilot volume and does not get worse as viewers pile up.
 *
 * ## Staleness is shown, not hidden
 *
 * A rider who walked into a basement stops pinging. The card says so — "location
 * paused" — instead of freezing the dot and implying the rider parked. `isStale`
 * is the one rule that decides when to say it.
 */
import type { LatLng } from '@/features/map/zaffMapConfig.ts';

/** Rider assigned and moving: 100 m of travel per poll at town speed. */
export const TRACK_POLL_DISPATCHED_MS = 15_000;
/** Order accepted/packing: a rider may be assigned at any moment, so keep looking. */
export const TRACK_POLL_PREP_MS = 45_000;
/** Nothing to see yet (payment pending, placed). Barely worth a request. */
export const TRACK_POLL_IDLE_MS = 60_000;
/** A dead endpoint must not become a 4-requests-a-minute battery drain. */
export const TRACK_MAX_INTERVAL_MS = 120_000;
/**
 * Five failures in a row is not a bad tunnel, it is a missing endpoint (an
 * unapplied migration, a proxy stripping the route) or a phone that lost data for
 * good. Backing off to two minutes forever still costs 720 requests a day per
 * open screen, so the fifth failure parks the poller for five minutes instead.
 * The next success — or a remount — resets it.
 */
export const TRACK_COOLDOWN_MS = 300_000;
export const TRACK_FAILURES_BEFORE_COOLDOWN = 5;
/** Inside this many minutes the card stops quoting a number and says "arriving". */
export const TRACK_ARRIVING_MIN = 2;
/** Older than this and the dot is a memory, not a position. */
export const TRACK_STALE_SECONDS = 90;
/** A fix this vague is not a position — the server would store noise. */
export const TRACK_WORST_ACCURACY_METERS = 250;
/** Must match 157 `rider_report_location`: 15 s and 25 m, server-enforced. */
export const TRACK_WRITE_MIN_INTERVAL_MS = 15_000;
export const TRACK_WRITE_MIN_DISTANCE_M = 25;
/** The rider's own watcher; slower than the write rule so most fixes are skipped. */
export const TRACK_WATCH_INTERVAL_MS = 20_000;
export const TRACK_WATCH_DISTANCE_M = 30;

export interface TrackPoint {
  lat: number;
  lng: number;
}

export interface RiderTrack {
  lat: number;
  lng: number;
  /** Degrees clockwise from north, when the device reported it. */
  heading: number | null;
  /** Seconds between the ping and the server's answer. */
  ageSeconds: number;
  /** First name is enough for "Salim aa rahe hain". */
  name: string | null;
}

export interface OrderTrack {
  orderStatus: string;
  taskStatus: string | null;
  store: TrackPoint | null;
  drop: TrackPoint | null;
  rider: RiderTrack | null;
}

/**
 * How long to wait before asking again, in ms. `0` means stop asking.
 *
 * The statuses are the app's own order pipeline (`OrderStatus` plus the live enum
 * values the tracking screen maps down to it), kept as plain strings so this
 * module stays testable without the store.
 */
export function pollIntervalMs(status: string): number {
  switch (status) {
    case 'delivered':
    case 'cancelled':
    case 'refunded':
    case 'refund_pending':
      return 0;
    case 'dispatched':
    case 'out_for_delivery':
    case 'picked_up':
    case 'rider_assigned':
      return TRACK_POLL_DISPATCHED_MS;
    case 'packing':
    case 'preparing':
    case 'accepted':
    case 'ready_for_pickup':
      return TRACK_POLL_PREP_MS;
    default:
      return TRACK_POLL_IDLE_MS;
  }
}

/**
 * Exponential backoff, capped.
 *
 * A failed poll must not retry at full rate: three failures in a row on a dead
 * network is 45 requests a minute if the base interval is naive. `failures` is
 * the count *including* the one that just failed.
 */
export function backoffIntervalMs(baseMs: number, failures: number): number {
  if (baseMs <= 0) return 0;
  if (failures >= TRACK_FAILURES_BEFORE_COOLDOWN) return TRACK_COOLDOWN_MS;
  const capped = Math.min(Math.max(failures, 0), 3);
  return Math.min(baseMs * 2 ** capped, TRACK_MAX_INTERVAL_MS);
}

/** "Arriving" reads better than "~1 min" once the rider is at the corner. */
export function isArriving(minutes: number | null): boolean {
  return minutes !== null && minutes <= TRACK_ARRIVING_MIN;
}

/** A point worth drawing: finite, in range, and not the classic `0,0` "no fix". */
export function usablePoint(point: TrackPoint | null | undefined): point is TrackPoint {
  if (!point) return false;
  const { lat, lng } = point;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return !(lat === 0 && lng === 0);
}

/** Great-circle distance in metres — the client half of the server's 25 m rule. */
export function distanceMeters(from: TrackPoint, to: TrackPoint): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Should the rider's phone send this fix at all?
 *
 * Mirrors the server's throttle so the app does not spend a request to be told
 * "skipped". The server still decides — this only saves the round trip.
 */
export function shouldReport(
  last: { point: TrackPoint; atMs: number } | null,
  next: TrackPoint,
  nowMs: number,
): boolean {
  if (!usablePoint(next)) return false;
  if (!last) return true;
  if (!usablePoint(last.point)) return true;
  if (nowMs - last.atMs >= TRACK_WRITE_MIN_INTERVAL_MS) return true;
  return distanceMeters(last.point, next) >= TRACK_WRITE_MIN_DISTANCE_M;
}

/**
 * Is the dot old enough to be labelled "paused"?
 *
 * The server's `age_seconds` is measured when the reply was built; the time the
 * reply took to arrive (and any time the screen sat in the background) is added,
 * so a phone that slept for five minutes does not show a five-minute-old point
 * as if it were live.
 */
export function isStale(ageSeconds: number, fetchedAtMs: number, nowMs: number): boolean {
  const elapsed = ageSeconds + Math.max(0, nowMs - fetchedAtMs) / 1000;
  return elapsed > TRACK_STALE_SECONDS;
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function readPoint(value: unknown): TrackPoint | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const lat = num(record.lat);
  const lng = num(record.lng);
  if (lat === null || lng === null) return null;
  const point = { lat, lng };
  return usablePoint(point) ? point : null;
}

/**
 * Turns `get_order_rider_track`'s JSON into something a component may trust.
 *
 * The shape arrives from `supabase.rpc`, typed `any`. Everything here is
 * defensive on purpose: a rename in SQL, a null store, an order with no rider —
 * each must degrade to "no dot", never to a crash on the tracking screen or a
 * pin in the Atlantic.
 */
export function parseOrderTrack(raw: unknown): OrderTrack | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;

  const riderRecord =
    typeof record.rider === 'object' && record.rider !== null
      ? (record.rider as Record<string, unknown>)
      : null;
  const riderPoint = readPoint(riderRecord);
  const ageSeconds = riderRecord
    ? (num(riderRecord.age_seconds) ?? Number.POSITIVE_INFINITY)
    : null;
  const nameRaw = riderRecord?.name;

  return {
    orderStatus: typeof record.order_status === 'string' ? record.order_status : 'unknown',
    taskStatus: typeof record.task_status === 'string' ? record.task_status : null,
    store: readPoint(record.store),
    drop: readPoint(record.drop),
    rider: riderPoint
      ? {
          lat: riderPoint.lat,
          lng: riderPoint.lng,
          heading: riderRecord ? num(riderRecord.heading) : null,
          /* An unknown age is treated as old: the card says "paused" rather than
           * claiming a live rider it cannot vouch for. */
          ageSeconds: ageSeconds ?? Number.POSITIVE_INFINITY,
          name: typeof nameRaw === 'string' && nameRaw.trim().length > 0 ? nameRaw.trim() : null,
        }
      : null,
  };
}

/**
 * ETA — derived from the payload we already have, so it costs **zero** requests.
 *
 * ## Why these two constants, and why they are stated
 *
 *   - **`ROUTE_ROAD_FACTOR`**: a straight line through Makrana is not a rideable
 *     line. Town streets snake; the usual correction for a grid-ish town is
 *     1.3–1.45× the crow-flies distance. Anything more precise needs a routing
 *     engine, and a routing call per poll is a per-request cost for an answer
 *     good to the nearest minute.
 *   - **`TOWN_SPEED_KMH`**: 22 km/h is a scooter in traffic with turns and two
 *     stops — not a highway number. A 4.6 km straight line becomes ~6.2 km of
 *     road, which is ~17 minutes.
 *
 * The result is rounded **up** and clamped to at least one minute: promising "0
 * min" while the rider is 400 m away is the sort of small lie customers remember.
 * When a real ETA engine arrives (routing + live traffic), it replaces this
 * function and nothing else in the app changes.
 *
 * ## What it measures, honestly
 *
 *   - rider picked up → rider to drop;
 *   - rider assigned but still at the shop → shop to drop **plus** a pickup
 *     allowance, and the card says so (`basis`);
 *   - no rider yet → no ETA at all. A promise without a rider is not a promise.
 */
export const ROUTE_ROAD_FACTOR = 1.35;
export const TOWN_SPEED_KMH = 22;
/** Counter time, bag handover, and the two minutes nobody accounts for. */
export const PICKUP_ALLOWANCE_MIN = 4;

export type EtaBasis = 'rider_to_drop' | 'store_to_drop';

export interface TrackEta {
  minutes: number;
  km: number;
  basis: EtaBasis;
}

/**
 * Minutes to the door, or `null` when there is nothing honest to say.
 *
 * `taskStatus` decides which pair of points is measured; the order's own status
 * is not used, because a task can be `picked_up` while the order row still reads
 * `rider_assigned` (the lifecycle function updates them separately).
 */
export function etaForTrack(track: OrderTrack): TrackEta | null {
  if (
    track.taskStatus === 'delivered' ||
    track.taskStatus === 'failed' ||
    track.taskStatus === 'cancelled'
  ) {
    return null;
  }
  if (!usablePoint(track.drop)) return null;

  const pickedUp = track.taskStatus === 'picked_up' || track.taskStatus === 'arrived_customer';

  if (usablePoint(track.rider)) {
    const straightKm = distanceMeters(track.rider, track.drop) / 1000;
    const km = straightKm * ROUTE_ROAD_FACTOR;
    const roadMinutes = (km / TOWN_SPEED_KMH) * 60;
    const minutes = Math.max(1, Math.ceil(roadMinutes + (pickedUp ? 0 : PICKUP_ALLOWANCE_MIN)));
    return { minutes, km: Math.round(km * 10) / 10, basis: 'rider_to_drop' };
  }

  if (usablePoint(track.store) && !pickedUp) {
    const straightKm = distanceMeters(track.store, track.drop) / 1000;
    const km = straightKm * ROUTE_ROAD_FACTOR;
    const minutes = Math.max(1, Math.ceil((km / TOWN_SPEED_KMH) * 60 + PICKUP_ALLOWANCE_MIN));
    return { minutes, km: Math.round(km * 10) / 10, basis: 'store_to_drop' };
  }

  return null;
}

/** "≈8 min" — the number the customer reads, not the arithmetic behind it. */
export function etaMinutes(track: OrderTrack | null): number | null {
  if (track === null) return null;
  return etaForTrack(track)?.minutes ?? null;
}

/** The two fixed ends of the delivery, in the map's own point vocabulary. */
export function trackEnds(
  track: OrderTrack,
): { lat: number; lng: number; label: string; tone: 'store' | 'customer' }[] {
  const ends: { lat: number; lng: number; label: string; tone: 'store' | 'customer' }[] = [];
  if (usablePoint(track.store)) {
    ends.push({ lat: track.store.lat, lng: track.store.lng, label: 'Pickup', tone: 'store' });
  }
  if (usablePoint(track.drop)) {
    ends.push({ lat: track.drop.lat, lng: track.drop.lng, label: 'Delivery', tone: 'customer' });
  }
  return ends;
}

/** The rider as a `LatLng`, for the map that draws a static dot. */
export function riderPoint(track: OrderTrack | null): LatLng | null {
  if (!track || !usablePoint(track.rider)) return null;
  return { lat: track.rider.lat, lng: track.rider.lng };
}

/** First name only — "Salim", not "Salim Khan s/o ...". */
export function riderFirstName(name: string | null): string | null {
  if (!name) return null;
  const first = name.trim().split(/\s+/)[0];
  return first.length > 0 ? first : null;
}
