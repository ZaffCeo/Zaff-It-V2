/**
 * Handover tab — the real one.
 *
 * ## What this replaces
 *
 * `RiderDeliveryOtpScreen` takes an optional `onVerifyOtp`. Without it the screen
 * sets `isDemoHandover = !onVerifyOtp` and, after a delivery, tells the rider:
 *
 *   "Demo handover complete. Server OTP verification and earnings credit are coming."
 *
 * `RiderApp` never passed the callback, so **every rider handover was that demo**.
 * The wrong parts of that sentence, in order of harm:
 *
 *   - The order never closed. The customer waited on a delivery the system still
 *     believed was in flight.
 *   - The rider's cash collection was never recorded, so the shortfall ledger
 *     (see the `collectedPaise` comment in the screen) had nothing to write.
 *   - The rider was told their earnings would be credited later. They never were,
 *     because no server call happened at all.
 *
 * The server side was already finished: `useRiderHandover` verifies against
 * `delivery_handover_otps` (deny-all RLS) through `order-lifecycle` and writes the
 * earnings credit. It was simply never wired to the tab.
 *
 * ## Why a connector instead of a prop in RiderApp
 *
 * `RiderApp` is navigation and stays navigation. The screen is presentational and
 * takes its data as props. The hooks (`useRiderTask` for the active assignment,
 * `useRiderHandover` for the verify) belong in one place that can map between the
 * two shapes — and that mapping deserves to be written down once.
 *
 * ## What it deliberately does not do
 *
 * It does not invent an order. With no active task, `order` is `null` and the
 * screen shows its own empty state: the honest answer for "you have nothing to
 * hand over". The old behaviour showed a demo delivery instead.
 */
import React from 'react';

import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { RiderDeliveryOtpView } from '@/screens/rider/RiderDeliveryOtpScreen';
import type { HandoverOrderContext } from '@/screens/rider/RiderDeliveryOtpScreen';
import { useRiderHandover } from '@/features/rider/hooks/useRiderHandover';
import { useRiderTask } from '@/features/rider/hooks/useRiderTask';

export interface HandoverScreenProps {
  onFinishHandover: () => void;
}

export const HandoverScreen: React.FC<HandoverScreenProps> = ({ onFinishHandover }) => {
  const t = getTranslation(useAppStore((st) => st.language));
  const feed = useRiderTask();
  const handover = useRiderHandover();

  const assignment = feed.assignment;

  /*
   * The screen wants a shift-level context (cash in hand, earnings so far) that
   * `delivery_tasks` does not carry. Those two fields are filled from the order's
   * own figures rather than a fabricated shift total: the server recomputes both
   * when it records the handover, so a client-side guess would only ever be a
   * number that disagrees with the ledger displayed next to it.
   */
  const order: HandoverOrderContext | null = assignment
    ? {
        orderId: assignment.orderId,
        orderCode: assignment.orderCode,
        customerLocality: assignment.customerLocality,
        paymentMode: assignment.paymentMode,
        codAmountPaise: assignment.codAmountPaise,
        baseFeePaise: assignment.payoutPaise,
        distanceBonusPaise: 0,
        tipPaise: 0,
        shiftCodCashInHandPaise: assignment.codAmountPaise,
        shiftTotalEarningsPaise: assignment.payoutPaise,
      }
    : null;

  const onVerifyOtp = async (
    orderId: string,
    otp: string,
    collectedPaise: number | null,
    shortfallReason?: string,
  ): Promise<boolean | string> => {
    const result = await handover.verify(orderId, otp, collectedPaise, shortfallReason);
    // The screen accepts `true` for success and a string for a rider-facing
    // failure. `message` is already written in the rider's language by the hook.
    return result.ok ? true : (result.message ?? 'Handover failed. Please retry.');
  };

  const onReportFailure = async (
    orderId: string,
    reason: string,
    detail?: string,
  ): Promise<boolean | string> => {
    const result = await handover.reportFailure(orderId, reason, detail);
    return result.ok ? true : (result.message ?? 'Could not report the failed handover.');
  };

  const initialState = feed.loading ? 'loading' : feed.error ? 'error' : order ? 'ready' : 'empty';

  return (
    <RiderDeliveryOtpView
      t={t}
      initialState={initialState}
      order={order}
      onVerifyOtp={onVerifyOtp}
      onReportFailure={onReportFailure}
      onFinishHandover={() => {
        // Reload the feed so the finished delivery leaves the Duty tab too.
        void feed.reload();
        onFinishHandover();
      }}
      onRetryLoad={() => feed.reload()}
    />
  );
};
