/**
 * Rider task vocabulary.
 *
 * Shared by RiderTasksScreen (renders it) and useRiderTask (loads it). It lives
 * in `features/rider/` so the hook does not import from `screens/` — that
 * direction is a dependency cycle the architecture guard rejects, and it is
 * what keeps a feature module movable and testable on its own.
 */

export type RiderTasksLoadState = 'ready' | 'loading' | 'empty' | 'error';

export type TaskPhase = 'offer' | 'pickup_en_route' | 'picked_up' | 'handover_ready';

export interface RiderAssignment {
  taskId: string;
  /**
   * The order this task delivers. Handover verification and the lifecycle
   * function key off the ORDER id; sending the task id would 404.
   */
  orderId: string;
  orderCode: string;
  phase: TaskPhase;
  offerSecondsLeft: number;
  payoutPaise: number;
  distanceKm: number;
  etaMin: number;
  etaMax: number;
  paymentMode: 'UPI' | 'COD';
  codAmountPaise: number;
  storeName: string;
  storeAddress: string;
  storeLat: number;
  storeLng: number;
  customerLocality: string;
  customerLat: number;
  customerLng: number;
  /**
   * How the customer asked for the parcel to be handed over (migration 200).
   *
   * A choice out of three, not prose, because a rider reads this at a gate with
   * the phone in one hand. `hand_to_me` is the default and the only value whose
   * failure is "the customer is asked" — so an old order without the field is
   * read as `hand_to_me` rather than as "no preference".
   */
  handoverPreference: 'hand_to_me' | 'leave_at_gate' | 'call_on_arrival';
  /** The customer's own words, verbatim, or null. Never invented, never trimmed. */
  deliveryNote: string | null;
}
