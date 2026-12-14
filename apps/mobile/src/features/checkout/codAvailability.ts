/**
 * What the payment selector should be told about cash, from two independent inputs.
 *
 * Extracted from `CartCheckoutScreen` because the screen was at its line budget and
 * this is the one piece of it that is pure arithmetic-free policy: a switch, a
 * server verdict, one answer. Being a function means the precedence below is
 * testable without mounting a checkout.
 *
 * The precedence is the whole point:
 *
 *   switch off  → cash unavailable, no reason to show (the platform took it away;
 *                 the customer did nothing wrong, so no Shield prose)
 *   status null → `undefined`, which the selector treats as available: a failed
 *                 status probe must not silently remove a payment method. The
 *                 order RPC still refuses at the final gate.
 *   otherwise   → the server's verdict, verbatim, including its own sentence.
 */
export interface CodStatusInput {
  codAvailable: boolean;
  /** Server-authored, customer-safe prose. Never a score. */
  explanation: string;
  activeCodOrders: number;
  maxCodOrders: number;
  highValueThresholdPaise: number | null;
}

export interface CodVerdict {
  available: boolean;
  reason?: string | null;
  activeOrders?: number;
  maxOrders?: number;
  highValueThresholdPaise?: number;
}

export function codAvailabilityFor(
  switchedOff: boolean,
  status: CodStatusInput | null,
): CodVerdict | undefined {
  if (switchedOff) return { available: false, reason: null };
  if (status === null) return undefined;
  return {
    available: status.codAvailable,
    reason: status.explanation,
    activeOrders: status.activeCodOrders,
    maxOrders: status.maxCodOrders,
    /* Omitted rather than `undefined`: a key that exists with no value shows up in
     * deep-equality checks and in the selector's prop spread, and neither wants to
     * know about a threshold this zone has not configured. */
    ...(status.highValueThresholdPaise === null
      ? {}
      : { highValueThresholdPaise: status.highValueThresholdPaise }),
  };
}
