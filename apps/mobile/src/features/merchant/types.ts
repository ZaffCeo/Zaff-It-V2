/**
 * Merchant order vocabulary.
 *
 * Lives in `features/merchant/` because two layers need it: the screen that
 * renders the rows, and the hook that loads them. Keeping it in the screen
 * would force `features -> screens` imports, which the architecture guard
 * rejects as a cycle (and rightly so — it is what makes a feature module
 * impossible to move or test on its own).
 */

export type OrdersLoadState = 'ready' | 'loading' | 'empty' | 'error';

export type MerchantOrderStatus =
  | 'pending'
  | 'accepted'
  | 'packing'
  | 'ready_for_pickup'
  | 'cancelled';

export interface MerchantOrderItemLine {
  name: string;
  qty: number;
  unitLabel: string;
}

export interface MerchantOrderRecord {
  id: string;
  orderCode: string;
  status: MerchantOrderStatus;
  customerLocality: string;
  paymentMode: 'UPI' | 'COD';
  totalPaise: number;
  prepMinutesRemaining: number;
  items: MerchantOrderItemLine[];
  rejectReason?: string;
}
