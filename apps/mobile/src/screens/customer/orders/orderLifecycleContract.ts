/**
 * The cancel / refund contract with the `order-lifecycle` edge function.
 *
 * Kept in its own module so it can be tested without a React renderer (the hook
 * around it needs hooks; this file is plain data). The edge function validates
 * `action` against its own enum and stores `reason` verbatim, so both halves have
 * to be right — a wrong action fails the request, a wrong reason is written to
 * the row and surfaces to the customer in their order history.
 */
import type { OrderStatus } from '@zaff-it/shared/types';

export type LifecycleAction = 'cancel' | 'request_refund';

/**
 * The status to show for the order before the server replies, and the fallback
 * if it replies without one. `cancel` is terminal; a refund is not — it waits.
 */
export const LIFECYCLE_TARGET_STATUS: Record<LifecycleAction, OrderStatus> = {
  cancel: 'cancelled',
  request_refund: 'refund_pending',
};

/** The reason string the edge function stores on the order. */
export const LIFECYCLE_REASON: Record<LifecycleAction, string> = {
  cancel: 'Customer requested cancellation',
  request_refund: 'Customer requested refund',
};

/** What the customer is told once the server confirms. */
export const LIFECYCLE_NOTICE: Record<LifecycleAction, (orderNumber: string) => string> = {
  cancel: (orderNumber) => `Order ${orderNumber} cancelled.`,
  request_refund: (orderNumber) => `Refund initiated for ${orderNumber}.`,
};

/** What the customer is told in demo mode, where there is no server to initiate anything. */
export const LIFECYCLE_DEMO_NOTICE: Record<LifecycleAction, (orderNumber: string) => string> = {
  cancel: (orderNumber) => `Order ${orderNumber} cancelled.`,
  request_refund: (orderNumber) => `Refund requested for ${orderNumber}.`,
};

/** Every action the hook can send, in the order the edge function documents them. */
export const LIFECYCLE_ACTIONS: LifecycleAction[] = ['cancel', 'request_refund'];

/**
 * KNOWN GAP — `request_refund` is not implemented server-side.
 *
 * `order-lifecycle` (supabase/functions/order-lifecycle/index.ts) validates its
 * body with a zod discriminated union whose customer arms are `cancel` and
 * `create_support_ticket`. There is no `request_refund` arm, so the refund
 * button on a delivered order sends a body the function rejects with a 400 and
 * the customer sees the generic error.
 *
 * The screen has shipped this way since the flat-screen split (679db30); the
 * status table in the function does allow delivered -> refund_pending, so the
 * transition was designed and only the action was never written.
 *
 * Fixing it means changing the backend contract (new schema arm + the customer
 * authorisation check + presumably a return_requests row). That is gated, so the
 * button stays and the parity test records the gap instead of the app silently
 * pretending the feature works.
 */
export const LIFECYCLE_SERVER_ACTIONS: LifecycleAction[] = ['cancel'];
