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
}
