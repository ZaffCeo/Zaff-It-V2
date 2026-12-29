import type { OrderStatus } from '@zaff-it/shared/types';
import type { OrderItemSummary, OrderRecord } from './orderStatus';

/**
 * The columns this screen reads from `orders`.
 *
 * Declared rather than inferred from the query, because Supabase's builder returns
 * a very wide conditional type for a nested `select` and inferring it here made
 * the mapper's own body unreadable in errors. The field names mirror the select
 * string; a column added there but not here is a compile error in one place.
 */
export interface OrderRow {
  id: string;
  store_id: string | null;
  order_number: string;
  status: string;
  payment_method: string;
  subtotal_paise: number;
  delivery_fee_paise: number;
  handling_fee_paise: number;
  discount_paise: number;
  tax_paise: number;
  total_paise: number;
  created_at: string;
  delivered_at: string | null;
  stores: unknown;
  order_items: unknown;
}

/**
 * One `orders` row, in the shape `OrdersAndSupportScreen` renders.
 */
export function mapOrderRow(row: OrderRow): OrderRecord {
  const storeObj = row.stores as unknown as {
    name?: string;
    address_line1?: string | null;
    city?: string | null;
    pincode?: string | null;
  } | null;
  const addrParts = [
    storeObj?.address_line1 ?? null,
    storeObj?.city ?? null,
    storeObj?.pincode ?? null,
  ].filter((x): x is string => typeof x === 'string' && x.length > 0);
  return {
    store_address: addrParts.length > 0 ? addrParts.join(', ') : null,
    id: String(row.id),
    store_id: typeof row.store_id === 'string' ? row.store_id : null,
    order_number: String(row.order_number),
    store_name: storeObj?.name ?? 'Makrana Store',
    status: row.status as OrderStatus,
    payment_method: row.payment_method as 'razorpay' | 'cod',
    subtotal_paise: Math.trunc(row.subtotal_paise ?? 0),
    delivery_fee_paise: Math.trunc(row.delivery_fee_paise ?? 0),
    handling_fee_paise: Math.trunc(row.handling_fee_paise ?? 0),
    discount_paise: Math.trunc(row.discount_paise ?? 0),
    tax_paise: Math.trunc(row.tax_paise ?? 0),
    total_paise: Math.trunc(row.total_paise ?? 0),
    created_at: String(row.created_at),
    delivered_at:
      row.delivered_at !== null && row.delivered_at !== undefined ? String(row.delivered_at) : null,
    items: Array.isArray(row.order_items) ? (row.order_items as OrderItemSummary[]) : [],
  };
}

/** The columns both page queries select. Kept in one place so they cannot drift. */
export const ORDERS_SELECT = `
          id,
          order_number,
          store_id,
          status,
          payment_method,
          subtotal_paise,
          delivery_fee_paise,
          handling_fee_paise,
          discount_paise,
          tax_paise,
          total_paise,
          created_at,
          delivered_at,
          stores:store_id ( name, address_line1, city, pincode ),
          order_items (
            id,
            product_id,
            store_product_id,
            product_name_snapshot,
            unit_label_snapshot,
            qty,
            mrp_paise,
            unit_price_paise,
            line_total_paise
          )
        `;
