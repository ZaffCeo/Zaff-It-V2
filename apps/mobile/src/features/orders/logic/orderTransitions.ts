/**
 * The order state machine, in one table.
 *
 * The database already refuses an unknown status — `orders.status` carries a CHECK
 * constraint listing the thirteen legal values. What it does not have is *order*: any
 * legal status may follow any other, so "delivered → placed" is a write the database
 * accepts. In practice the transitions were guarded by scattered `if`s in
 * `order-lifecycle` and in screens, which is how a demo ends up with a delivered order
 * that is also "placed".
 *
 * This file is the single source of truth for *which moves are legal*. It is pure and
 * testable, and a test reads the CHECK constraint out of the migration and asserts the
 * two lists agree — so if someone adds a status to SQL without teaching the machine, CI
 * says so the same minute.
 *
 * Terminal states are terminal: `delivered`, `cancelled`, `refunded`. Refund paths move
 * *money*, not the order's fulfilment state, which is why `refund_pending`/`refunded`
 * are treated as exits from an already-cancelled or delivered order rather than as
 * steps in the middle of it.
 */

export const ORDER_STATUSES = [
  'created',
  'payment_pending',
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'rider_assigned',
  'picked_up',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'refund_pending',
  'refunded',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Where each status may go next.
 *
 * The happy path is linear; the complexity is cancellation, which is legal from every
 * live state up to `picked_up` (once the rider is carrying the bag, it is a return, not
 * a cancellation) and refund, which is legal only from `cancelled` or `delivered` —
 * you cannot refund an order that is still being packed.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  created: ['payment_pending', 'placed', 'cancelled'],
  payment_pending: ['placed', 'cancelled'],
  placed: ['accepted', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['rider_assigned', 'cancelled'],
  rider_assigned: ['picked_up', 'cancelled'],
  picked_up: ['out_for_delivery'],
  out_for_delivery: ['delivered'],
  delivered: ['refund_pending'],
  cancelled: ['refund_pending'],
  refund_pending: ['refunded'],
  refunded: [],
};

/** Statuses from which a customer may still cancel without a return. */
export const CANCELLABLE_FROM: readonly OrderStatus[] = [
  'created',
  'payment_pending',
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'rider_assigned',
];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** Truly terminal: nothing at all follows — only `refunded`, the last money state. */
export function isTerminal(status: OrderStatus): boolean {
  return ORDER_TRANSITIONS[status].length === 0;
}

/**
 * Closed for the customer: the goods question is over, even if the money question is
 * not. `delivered` and `cancelled` can still move to `refund_pending`, so they are not
 * terminal — but a UI must stop offering "cancel" and start offering "return".
 */
export function isClosed(status: OrderStatus): boolean {
  return status === 'delivered' || status === 'cancelled' || status === 'refunded';
}

export function canCancel(status: OrderStatus): boolean {
  return CANCELLABLE_FROM.includes(status);
}

/**
 * What a **customer** may cancel — narrower than staff, on purpose.
 *
 * `CANCELLABLE_FROM` answers "is this order still cancellable at all", and it stays
 * permissive because support and the merchant console need it that way: an order that
 * is ready for pickup is still recoverable by a human, and refunding it is a decision,
 * not an impossibility. A customer tapping "Cancel" on a bag already on a rider's bike
 * is a different question — it costs the rider a trip and the kitchen the food.
 *
 * This list used to live inside `OrdersAndSupportScreen` as a local
 * `canCancelOrder`, and that was the bug: two lists that must agree, one of them
 * invisible to every test. It is now declared here, next to the wider policy it
 * refines, and `customer-cancel-policy.test.ts` holds the two together.
 */
export const CUSTOMER_CANCELLABLE_FROM: readonly OrderStatus[] = [
  'created',
  'payment_pending',
  'placed',
  'accepted',
  'preparing',
];

export function canCustomerCancel(status: OrderStatus): boolean {
  return CUSTOMER_CANCELLABLE_FROM.includes(status);
}
