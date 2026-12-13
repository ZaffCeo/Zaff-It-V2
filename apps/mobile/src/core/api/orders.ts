/**
 * Order placement, over the `place_order` RPC (migration 124).
 *
 * This is the first caller the reservation system has ever had. Everything it can
 * get wrong is a money problem, so it is deliberately thin: validate the shape,
 * call once, translate the answer. No retries — a retried order without an
 * idempotency key is a double charge.
 */
import { log } from '@/core/logging/logger';
import { supabase } from '@/core/api/supabase';

import {
  parsePlaceOrderError,
  toPlaceOrderSuccess,
  type PlaceOrderResult,
} from './placeOrderResult';

export type PlaceOrderLine = {
  readonly storeProductId: string;
  readonly qty: number;
};

export type PlaceOrderInput = {
  readonly storeId: string;
  readonly lines: readonly PlaceOrderLine[];
  /** The snapshot the order keeps forever, not a reference to today's address. */
  readonly address: Record<string, unknown>;
  readonly paymentMethod?: 'cod' | 'razorpay';
  /** Stable per checkout attempt: a double tap replays instead of duplicating. */
  readonly idempotencyKey?: string;
};

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  if (input.lines.length === 0) {
    return { ok: false, kind: 'unknown', productIds: [], raw: 'no lines' };
  }

  const { data, error } = await supabase.rpc('place_order', {
    p_store_id: input.storeId,
    p_lines: input.lines.map((line) => ({
      store_product_id: line.storeProductId,
      qty: line.qty,
    })),
    p_address: input.address,
    p_payment_method: input.paymentMethod ?? 'cod',
    p_idempotency_key: input.idempotencyKey ?? null,
  });

  if (error) {
    /* Logged with the raw message so a support call can be traced; the screen
       never sees it — see `parsePlaceOrderError`. */
    log.warn(`place_order failed: ${error.message}`);
    return parsePlaceOrderError(error.message);
  }

  return toPlaceOrderSuccess(data);
}

/**
 * Closes a reservation when the order ends.
 *
 * `consumed` for a delivered order, `released` for a cancelled one. The expiry
 * cron handles abandonment, so this is only for the two deliberate endings.
 */
export async function closeReservation(
  reservationId: string,
  outcome: 'consumed' | 'released',
): Promise<boolean> {
  const { error } = await supabase.rpc('close_inventory_reservation', {
    p_reservation_id: reservationId,
    p_outcome: outcome,
  });
  if (error) {
    log.warn(`close_inventory_reservation failed: ${error.message}`);
    return false;
  }
  return true;
}
