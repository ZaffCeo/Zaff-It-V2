/**
 * Rider handover — the live half of RiderDeliveryOtpScreen.
 *
 * The screen carried a banner saying "Demo handover — server OTP verification
 * is coming". It was not coming: it was already there. The `order-lifecycle`
 * edge function accepts `action: 'delivered'` with a 4-digit OTP, checks it
 * against `delivery_handover_otps` (a deny-all-RLS vault so riders can never
 * read the code they are meant to be given), counts failed attempts, locks the
 * task after too many, and refuses the delivery on a mismatch. The customer's
 * copy of the same code comes from `get_my_delivery_otp`.
 *
 * So the only missing piece was this call. The screen already had an
 * `onVerifyOtp` prop and a real error path; nothing passed it, so a rider could
 * type any four digits and the screen said "Delivered".
 *
 * ## What this hook will not do
 *
 * It never decides that a delivery succeeded. `delivered` is returned by the
 * server after it has verified the code and, for COD, recorded the cash. A
 * client that marks an order delivered on a network hiccup hands the merchant
 * an unpaid order and the customer a phone call.
 */
import { useCallback, useState } from 'react';

import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';

export type HandoverResult = {
  /** True only when the server accepted the OTP and closed the delivery. */
  ok: boolean;
  /**
   * Rider-facing failure message, now actually rendered by the screen (it used
   * to be dropped on the floor — see RiderDeliveryOtpScreen). Localised here.
   */
  message: string | null;
  /** Cash the server recorded, for the confirmation line. */
  cashCollectedPaise: number | null;
};

export function useRiderHandover(): {
  busy: boolean;
  verify: (
    orderId: string,
    otp: string,
    /** Cash actually collected, in paise. `null` for prepaid / no collection. */
    collectedPaise: number | null,
    shortfallReason?: string,
  ) => Promise<HandoverResult>;
  reportFailure: (
    orderId: string,
    reason: string,
    detail?: string,
  ) => Promise<HandoverResult>;
} {
  const t = getTranslation(useAppStore((st) => st.language));
  const [busy, setBusy] = useState(false);

  const verify = useCallback(
    async (
      orderId: string,
      otp: string,
      collectedPaise: number | null,
      shortfallReason?: string,
    ): Promise<HandoverResult> => {
      if (!isSupabaseConfigured()) {
        return {
          ok: false,
          message: t.rhNoBackend,
          cashCollectedPaise: null,
        };
      }
      if (!/^\d{4}$/.test(otp)) {
        return { ok: false, message: t.rhOtpFormat, cashCollectedPaise: null };
      }

      setBusy(true);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token ?? '';
        if (token === '') {
          return { ok: false, message: t.rhSessionExpired, cashCollectedPaise: null };
        }

        const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/order-lifecycle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            action: 'delivered',
            order_id: orderId,
            otp,
            /*
             * The amount the rider states, not a boolean assertion of "full amount".
             * The server validates it against `orders.total_paise` (immutable since
             * migration 081) and records any difference as a shortfall instead of
             * rejecting the delivery.
             */
            ...(collectedPaise !== null
              ? {
                  cash_collected_paise: collectedPaise,
                  ...(shortfallReason ? { shortfall_reason: shortfallReason } : {}),
                }
              : {}),
          }),
        });

        const json = (await res.json()) as {
          status?: string;
          cash_collected_paise?: number;
          error?: { message?: string; code?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            // The function distinguishes a wrong code from a locked task; both
            // messages are rider-facing and are passed through unchanged.
            message: json.error?.message ?? 'Could not verify the OTP. Ask the customer to re-read it.',
            cashCollectedPaise: null,
          };
        }

        return {
          ok: json.status === 'delivered',
          message: json.status === 'delivered' ? null : 'Delivery not confirmed by the server.',
          cashCollectedPaise: json.cash_collected_paise ?? null,
        };
      } catch {
        return { ok: false, message: t.rhNetworkError, cashCollectedPaise: null };
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  const reportFailure = useCallback(
    async (orderId: string, reason: string, detail?: string): Promise<HandoverResult> => {
      if (!isSupabaseConfigured()) {
        return { ok: false, message: t.rhNoBackend, cashCollectedPaise: null };
      }

      setBusy(true);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token ?? '';
        if (token === '') {
          return { ok: false, message: t.rhSessionExpired, cashCollectedPaise: null };
        }

        const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/order-lifecycle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            action: 'record_failure',
            order_id: orderId,
            reason,
            ...(detail ? { detail } : {}),
          }),
        });

        const json = (await res.json()) as {
          order_status?: string;
          outcome?: string;
          error?: { message?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            message: json.error?.message ?? t.rhNetworkError,
            cashCollectedPaise: null,
          };
        }

        /*
         * The database decides whether this ends the order or re-arms it for a
         * retry, and that decision is shown to the rider verbatim. A rider should
         * never have to guess whether they are done with an order.
         */
        return {
          ok: true,
          message:
            json.outcome === 'retry_scheduled'
              ? 'Reported. The order is back with the shop for another attempt.'
              : json.outcome === 'returned_to_merchant'
                ? 'Reported. The order is being returned to the shop.'
                : 'Reported. The office will follow up.',
          cashCollectedPaise: null,
        };
      } catch {
        return { ok: false, message: t.rhNetworkError, cashCollectedPaise: null };
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  return { busy, verify, reportFailure };
}
