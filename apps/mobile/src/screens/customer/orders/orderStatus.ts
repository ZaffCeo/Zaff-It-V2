/**
 * Order-card vocabulary: the return window and the status pill.
 *
 * Extracted from `OrdersAndSupportScreen` when the card itself was extracted —
 * both were exported from the screen and imported by the card, which made the
 * card depend on its own list screen (a cycle that typechecks and then bites at
 * runtime when the screen module is still initialising).
 *
 * `RETURN_WINDOW_MS` is a **product rule, not a UI constant**: it is how long a
 * customer has to ask for a return on a delivered order, and it is deliberately
 * *longer* than the backend's window so the app never offers a button the server
 * will refuse. If these ever disagree, the server wins and the button shows up
 * early — which is why it lives here with a name rather than inline at the call.
 */
import { STATUS_COLORS } from '@zaff-it/shared/tokens';
import type { OrderStatus } from '@zaff-it/shared/types';
import type { TranslationDictionary } from '@/i18n/types';

export const RETURN_WINDOW_MS = 48 * 60 * 60 * 1000;

export function getStatusPillStyle(
  status: OrderStatus,
  t: TranslationDictionary,
): {
  label: string;
  bg: string;
  fg: string;
} {
  switch (status) {
    case 'delivered':
      return {
        label: 'DELIVERED',
        bg: STATUS_COLORS.successBgLight,
        fg: STATUS_COLORS.successTextLight,
      };
    case 'cancelled':
      return {
        label: 'CANCELLED',
        bg: STATUS_COLORS.errorBgLight,
        fg: STATUS_COLORS.errorTextLight,
      };
    case 'refund_pending':
    case 'refunded':
      return {
        label: status === 'refunded' ? 'REFUNDED' : 'REFUND PENDING',
        bg: STATUS_COLORS.infoBgLight,
        fg: STATUS_COLORS.infoTextLight,
      };
    case 'out_for_delivery':
    case 'picked_up':
      return {
        label: t.osOnTheWay,
        bg: STATUS_COLORS.successBgLight,
        fg: STATUS_COLORS.successTextLight,
      };
    default:
      return {
        label: status.replace(/_/g, ' ').toUpperCase(),
        bg: STATUS_COLORS.warningBgLight,
        fg: STATUS_COLORS.warningTextLight,
      };
  }
}

/*
 * ── The order's shape ───────────────────────────────────────────────────────
 *
 * These two types lived in `OrdersAndSupportScreen.tsx` and `OrderCard.tsx`
 * imported them from there — which is a cycle, and dependency-cruiser says so:
 *
 *   OrderCard → OrdersAndSupportScreen → OrderCard
 *
 * It was invisible in TypeScript because the import was `import type`, which is
 * erased at build time. It is still a real coupling: the card could not be
 * tested, read, or reused without pulling in the screen.
 *
 * This module is the neutral place both sides already import from. `OrderStatus`
 * comes from `@zaff-it/shared/types`, so nothing here depends on the app.
 */
export interface OrderItemSummary {
  id: string;
  /** real catalogue product id — order again needs it (nullable for legacy rows) */
  product_id?: string | null;
  /**
   * The shelf this line was bought from. `public.reviews` is keyed by
   * store_products.id (migration 182), so without it the line cannot be rated.
   * Nullable for legacy rows written before the column was selected.
   */
  store_product_id?: string | null;
  /** MRP snapshot at order time — keeps reorder pricing honest */
  mrp_paise?: number | null;
  product_name_snapshot: string;
  unit_label_snapshot: string;
  qty: number;
  unit_price_paise: number;
  line_total_paise: number;
}

export interface OrderRecord {
  id: string;
  order_number: string;
  store_id?: string | null;
  store_name: string;
  /** single-line seller address for the invoice slip (null-safe optional) */
  store_address?: string | null;
  /** razorpay payment ref captured via webhook (prepaid only; null-safe) */
  payment_id?: string | null;
  status: OrderStatus;
  payment_method: 'razorpay' | 'cod';
  subtotal_paise: number;
  delivery_fee_paise: number;
  handling_fee_paise: number;
  discount_paise: number;
  tax_paise: number;
  total_paise: number;
  created_at: string;
  delivered_at: string | null;
  items: OrderItemSummary[];
}
