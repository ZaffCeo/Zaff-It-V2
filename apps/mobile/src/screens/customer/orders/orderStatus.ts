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

export const RETURN_WINDOW_MS = 48 * 60 * 60 * 1000;

export function getStatusPillStyle(status: OrderStatus): {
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
        label: 'ON THE WAY',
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
