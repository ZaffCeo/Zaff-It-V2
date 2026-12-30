/**
 * Rider task feed — the live half of RiderTasksScreen.
 *
 * ## What was there before
 *
 * The screen rendered `DEFAULT_ASSIGNMENT`: one invented task (`tsk_mkr_701`,
 * order MKR-1042, "Makrana Supermart & Kirana", 2.4 km, ₹42 payout, ₹342 COD)
 * under a "Demo data — live duty and dispatch are coming" banner. Meanwhile the
 * backend was fully built — `delivery_tasks`, `claim_dispatch_pairs`,
 * `rider_set_duty`, `rider_trigger_sos`, `calc_rider_payout` — and the screen's
 * duty toggle and SOS button were already calling real RPCs. So a rider was
 * persisting their real duty state while looking at a customer who did not
 * exist. That mismatch is worse than a mock screen: it looks live.
 *
 * ## Contracts
 *
 * - **One active task.** A rider delivers one order at a time. The query takes
 *   the oldest non-terminal assignment; everything else is not this screen's
 *   business.
 * - **The payout is the database's.** `delivery_tasks.rider_payout_paise` was
 *   computed by `calc_rider_payout` at assignment time. Recomputing it from
 *   distance in the client would disagree the moment the payout config changed.
 * - **Transitions go through RPCs.** `rider_accept_task` and
 *   `rider_confirm_pickup` (migration 092) own `assigned -> accepted` and
 *   `accepted -> picked_up`. Direct table writes matched zero rows: migration
 *   005 removed the rider UPDATE policy, and `.throwOnError()` does not raise
 *   on a zero-row write, so the screen reported success and nothing moved.
 * - **ETAs are estimates, and are labelled as such.** No stored ETA exists, so
 *   it is derived from distance at ~18 km/h for a two-wheeler in a small town,
 *   padded. The screen shows a range, never a promise.
 */
import { useCallback } from 'react';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type { RiderAssignment, TaskPhase } from '@/features/rider/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

type DeliveryTaskRow = {
  id: string;
  order_id: string;
  status: string;
  distance_meters: number | null;
  created_at: string;
  picked_up_at: string | null;
  orders: {
    order_number: string | null;
    payment_method: string | null;
    total_paise: number | null;
    delivery_address: {
      line1?: string | null;
      city?: string | null;
      lat?: number | null;
      lng?: number | null;
    } | null;
    /* Frozen at placement by 200's trigger. This is what the customer agreed to,
     * not what their address says today. */
    delivery_address_snapshot: {
      handover_preference?: string | null;
      delivery_instructions?: string | null;
    } | null;
    stores: {
      name: string | null;
      address_line1: string | null;
      lat: number | null;
      lng: number | null;
    } | null;
  } | null;
};

/**
 * The snapshot's value → the one the UI can trust.
 *
 * Anything unexpected (an old order written before 200, a hand-edited row) reads
 * as `hand_to_me`: that is the value whose failure mode is "the customer is
 * asked", and guessing the other way would have a rider leave a parcel at a gate
 * nobody asked them to leave it at.
 */
function toHandoverPreference(
  raw: string | null | undefined,
): 'hand_to_me' | 'leave_at_gate' | 'call_on_arrival' {
  if (raw === 'leave_at_gate' || raw === 'call_on_arrival') return raw;
  return 'hand_to_me';
}

/**
 * Database status → the phase the rider's UI understands.
 *
 * `null` means "not a task this rider should see on the tasks screen" —
 * completed or cancelled work belongs in earnings/history, not here.
 */
function toPhase(status: string, pickedUpAt: string | null): TaskPhase | null {
  switch (status) {
    case 'searching':
    case 'offered':
    case 'assigned':
      return pickedUpAt ? 'pickup_en_route' : 'offer';
    case 'accepted':
    case 'en_route_pickup':
      return 'pickup_en_route';
    case 'picked_up':
      return 'picked_up';
    case 'en_route_drop':
      return 'handover_ready';
    case 'delivered':
    case 'completed':
    case 'cancelled':
    case 'failed':
    case 'expired':
      return null;
    default:
      return 'offer';
  }
}

/**
 * Distance → an ETA *range* in minutes.
 *
 * 18 km/h is a two-wheeler with stops in a town like Makrana: faster than
 * walking, slower than the highway number a naive 30 km/h would give. The
 * ±25% band is the honest part — a rider reading a single number and being
 * late by four minutes learns to distrust the whole screen.
 */
function etaRange(distanceMeters: number): { min: number; max: number } {
  const km = Math.max(0.2, distanceMeters / 1000);
  const base = (km / 18) * 60;
  return { min: Math.max(4, Math.round(base * 0.75)), max: Math.max(6, Math.round(base * 1.25)) };
}

function mapRow(row: DeliveryTaskRow, payoutPaise: number): RiderAssignment | null {
  const phase = toPhase(String(row.status), row.picked_up_at);
  if (phase === null) return null;

  const meters = Math.trunc(row.distance_meters ?? 0);
  const eta = etaRange(meters);
  const order = row.orders;
  const store = order?.stores ?? null;
  const address = order?.delivery_address ?? null;

  return {
    taskId: String(row.id),
    orderId: String(row.order_id),
    orderCode: order?.order_number ?? '—',
    phase,
    // An offer that arrived more than 45s ago has expired server-side; showing
    // a positive countdown for it would invite a tap that always fails.
    offerSecondsLeft:
      phase === 'offer'
        ? Math.max(0, 45 - Math.floor((Date.now() - new Date(row.created_at).getTime()) / 1000))
        : 0,
    payoutPaise,
    distanceKm: Math.round((meters / 1000) * 10) / 10,
    etaMin: eta.min,
    etaMax: eta.max,
    paymentMode: order?.payment_method === 'cod' ? 'COD' : 'UPI',
    codAmountPaise: order?.payment_method === 'cod' ? Math.trunc(order?.total_paise ?? 0) : 0,
    storeName: store?.name ?? 'Pickup store',
    storeAddress: store?.address_line1 ?? 'Address shared on acceptance',
    storeLat: store?.lat ?? 0,
    storeLng: store?.lng ?? 0,
    customerLocality:
      [address?.line1, address?.city].filter(Boolean).join(', ') || 'Customer address on file',
    customerLat: address?.lat ?? 0,
    customerLng: address?.lng ?? 0,
    handoverPreference: toHandoverPreference(order?.delivery_address_snapshot?.handover_preference),
    deliveryNote: order?.delivery_address_snapshot?.delivery_instructions ?? null,
  };
}

export type RiderFeed = {
  assignment: RiderAssignment | null;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  clearActionError: () => void;
  reload: () => Promise<void>;
  acceptOffer: (taskId: string) => Promise<boolean>;
  /** A5 — hand the offer back to the pool. Only meaningful before pickup. */
  declineOffer: (taskId: string) => Promise<boolean>;
  confirmPickup: (taskId: string) => Promise<boolean>;
};

export function useRiderTask(): RiderFeed {
  const feed = useScreenLoad<RiderAssignment | null>({
    initial: null,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      // RLS scopes this to tasks where rider_id = auth.uid(); the service is
      // also used by the allocator to *offer* work, so filter on the rider
      // column explicitly rather than trusting the policy alone.
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      if (uid === null) return null;

      const { data, error } = await supabase
        .from('delivery_tasks')
        .select(
          `
          id,
          order_id,
          status,
          distance_meters,
          created_at,
          picked_up_at,
          orders (
            order_number,
            payment_method,
            total_paise,
            delivery_address:delivery_address_id ( line1, city, lat, lng ),
            delivery_address_snapshot,
            stores:store_id ( name, address_line1, lat, lng )
          )
        `,
        )
        .eq('rider_id', uid)
        .in('status', [
          'searching',
          'offered',
          'assigned',
          'accepted',
          'en_route_pickup',
          'picked_up',
          'en_route_drop',
        ])
        .order('created_at', { ascending: true })
        .limit(1);

      if (error) throw new Error(error.message);

      const rows = (data ?? []) as unknown as DeliveryTaskRow[];
      if (rows.length === 0) return null;
      /* S-8 (migration 237): rider_payout_paise is no longer readable off the
       * task row by any client role — it is rider economics and the same row
       * is customer-readable for tracking. The payout comes from the scoped
       * definer RPC instead (own task or admin only). */
      const { data: payout } = await supabase.rpc('rider_task_payout', {
        p_task_id: rows[0].id,
      });
      return mapRow(rows[0], Math.trunc(Number(payout ?? 0)));
    }, []),
  });

  /**
   * A5 — accept and decline go through `respond_to_delivery_offer`.
   *
   * ── THE BUG IN THE VERSION THIS REPLACES ────────────────────────────────
   * It was `supabase.from('delivery_tasks').update({ status: 'accepted' })`.
   * There is no rider UPDATE policy on that table — 005 dropped the only one
   * and left `delivery_tasks_admin_update` (admins). PostgREST does not error
   * when an update matches no permitting policy: it affects zero rows and
   * returns 204 with an empty array. `.throwOnError()` therefore never threw,
   * `result.ok` was true, the screen showed a success, and the task went on
   * showing the same countdown. The accept button has never worked.
   *
   * Widening RLS is not the fix: that would let a rider write `delivered`
   * without a handover, bypassing the OTP vault. The RPC takes an INTENT and
   * owns the transition, so the rider gets the verb and not the pen.
   */
  const respond = useCallback(
    async (taskId: string, intent: 'accept' | 'decline'): Promise<boolean> => {
      const result = await feed.run(async () => {
        const { error } = await supabase
          .rpc('respond_to_delivery_offer', { p_task_id: taskId, p_intent: intent })
          .throwOnError();
        if (error) throw error;
      });
      /* Reload either way: on success the task's phase changed (or vanished,
       * for a decline); on failure the offer may have expired underneath the
       * tap, and showing a dead countdown is exactly what this hook is here to
       * stop. Replacing it with a stale screen would be the same bug, newer. */
      await feed.reload();
      return result.ok;
    },
    [feed],
  );

  const acceptOffer = useCallback((taskId: string) => respond(taskId, 'accept'), [respond]);

  const declineOffer = useCallback((taskId: string) => respond(taskId, 'decline'), [respond]);

  const confirmPickup = useCallback(
    async (taskId: string): Promise<boolean> => {
      const result = await feed.run(async () => {
        // The RPC owns the timestamp on the server, so a device with a wrong
        // clock cannot backdate a pickup and win a payout dispute.
        const { error } = await supabase.rpc('rider_confirm_pickup', { p_task_id: taskId });
        if (error) throw error;
      });
      if (result.ok) await feed.reload();
      return result.ok;
    },
    [feed],
  );

  return {
    assignment: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    clearActionError: feed.clearActionError,
    reload: feed.reload,
    acceptOffer,
    declineOffer,
    confirmPickup,
  };
}
