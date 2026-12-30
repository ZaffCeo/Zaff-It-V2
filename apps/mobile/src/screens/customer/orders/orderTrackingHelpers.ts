import type { OrderStatus } from '@/store/useAppStore';
import type { InvoiceOrder } from './invoiceBill';

export function mapLiveOrderStatus(raw: string): OrderStatus {
  switch (raw) {
    case 'created':
    case 'payment_pending':
    case 'placed':
      return 'pending';
    case 'accepted':
      return 'accepted';
    case 'preparing':
    case 'ready_for_pickup':
      return 'packing';
    case 'rider_assigned':
    case 'picked_up':
    case 'out_for_delivery':
    case 'dispatched':
      return 'dispatched';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
    case 'refund_pending':
    case 'refunded':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function stageIndexForOrder(order: {
  status: OrderStatus;
  distance_km: number | null;
  eta_min_minutes: number;
}): number {
  if (order.status === 'delivered') return 4;
  if (order.status === 'dispatched') {
    const isNear =
      (order.distance_km !== null && order.distance_km <= 0.35) || order.eta_min_minutes <= 3;
    return isNear ? 3 : 2;
  }
  if (order.status === 'packing') return 1;
  return 0;
}

export function formatDeliveryAddress(
  raw: unknown,
  fallbackSelected: string,
  storeAddress: string | null,
): string {
  if (raw && typeof raw === 'object') {
    const addr = raw as { label?: string | null; line1?: string | null; city?: string | null };
    const street = [addr.line1, addr.city]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .join(', ');
    if (street.length > 0) {
      return addr.label ? `${addr.label} • ${street}` : street;
    }
  }
  if (fallbackSelected.trim().length > 0) return fallbackSelected;
  if (storeAddress && storeAddress.trim().length > 0) return storeAddress;
  return 'Home • Near Marble Mandi Road, Makrana';
}

export function toInvoiceOrder(order: InvoiceOrder): InvoiceOrder {
  return {
    order_number: order.order_number,
    store_name: order.store_name,
    store_address: order.store_address,
    payment_method: order.payment_method,
    subtotal_paise: order.subtotal_paise,
    delivery_fee_paise: order.delivery_fee_paise,
    handling_fee_paise: order.handling_fee_paise,
    discount_paise: order.discount_paise,
    tax_paise: order.tax_paise,
    total_paise: order.total_paise,
    created_at: order.created_at,
    delivered_at: order.delivered_at,
    items: order.items,
  };
}
