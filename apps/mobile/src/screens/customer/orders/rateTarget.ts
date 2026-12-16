/**
 * `OrderRecord` → what the rate sheet needs.
 *
 * Lives here rather than inline in `OrdersAndSupportScreen`: that screen has a
 * line budget (docs/CODE_STRUCTURE.md) and the conversion is the one part of the
 * wiring with a rule in it — a legacy line without `store_product_id` cannot be
 * rated, because `public.reviews` is keyed by that column.
 */
import type { RateTarget } from '@/features/customer/hooks/useItemReviews';
import type { OrderItemSummary } from './orderStatus';

export type RateableOrder = {
  id: string;
  order_number: string;
  items: OrderItemSummary[];
};

export function toRateTarget(order: RateableOrder): NonNullable<RateTarget> {
  return {
    id: order.id,
    order_number: order.order_number,
    lines: order.items
      .filter(
        (item): item is OrderItemSummary & { store_product_id: string } =>
          typeof item.store_product_id === 'string' && item.store_product_id.length > 0,
      )
      .map((item) => ({
        storeProductId: item.store_product_id,
        productName: item.product_name_snapshot,
        unitLabel: item.unit_label_snapshot ?? null,
      })),
  };
}
