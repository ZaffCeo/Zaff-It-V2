/**
 * Cancel / refund for one order.
 *
 * Extracted from `OrdersAndSupportScreen`, where it sat inline as a ~95-line
 * `triggerOrderLifecycle`. It is the only place the screen talks to the
 * `order-lifecycle` edge function, and the only place that can put an order into
 * a busy state, so keeping it separate keeps that contract in one file.
 *
 * The screen owns the list, so this hook does not: it reports the status the
 * server resolved and lets the caller decide where to write it. That also keeps
 * the hook free of the screen's order types.
 */
import { useState } from 'react';

import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import type { OrderStatus } from '@zaff-it/shared/types';

import {
  LIFECYCLE_DEMO_NOTICE,
  LIFECYCLE_NOTICE,
  LIFECYCLE_REASON,
  LIFECYCLE_TARGET_STATUS,
  type LifecycleAction,
} from './orderLifecycleContract';

/** The order fields this hook reads. Deliberately narrower than the screen's record. */
export type LifecycleTargetOrder = {
  id: string;
  order_number: string;
};

export type { LifecycleAction } from './orderLifecycleContract';

export type OrderLifecycleHook = {
  busy: boolean;
  trigger: (order: LifecycleTargetOrder, action: LifecycleAction) => Promise<void>;
};

type Params = {
  /** Called with the status to show for this order — the server's, or the local guess. */
  onStatusResolved: (orderId: string, status: OrderStatus) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};


export function useOrderLifecycle({
  onStatusResolved,
  onError,
  onNotice,
}: Params): OrderLifecycleHook {
  const [busy, setBusy] = useState(false);

  const trigger = async (order: LifecycleTargetOrder, action: LifecycleAction) => {
    setBusy(true);
    onError(null);
    onNotice(null);

    const nextStatus = LIFECYCLE_TARGET_STATUS[action];

    // Demo mode: no backend, but the screen must still tell a coherent story.
    if (!isSupabaseConfigured()) {
      onStatusResolved(order.id, nextStatus);
      onNotice(LIFECYCLE_DEMO_NOTICE[action](order.order_number));
      setBusy(false);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/order-lifecycle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          order_id: order.id,
          action,
          reason: LIFECYCLE_REASON[action],
        }),
      });
      const json = (await res.json()) as {
        status?: OrderStatus;
        error?: { message?: string };
      };
      if (!res.ok) {
        onError(json.error?.message ?? 'Could not update order status.');
        return;
      }

      // The server is the authority on what the order became; fall back to the
      // local guess only when it does not say.
      const resolvedStatus = json.status ?? nextStatus;
      onStatusResolved(order.id, resolvedStatus);
      onNotice(LIFECYCLE_NOTICE[action](order.order_number));
    } catch {
      onError('Network error calling order-lifecycle.');
    } finally {
      setBusy(false);
    }
  };

  return { busy, trigger };
}
