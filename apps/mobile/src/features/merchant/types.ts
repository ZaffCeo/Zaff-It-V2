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
  | 'placed'
  | 'payment_pending'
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
  /** The customer's out-of-stock instruction (258): ask (call first, the
   * default) | allow (substitute pre-approved) | never (skip the line). */
  substitutionConsent: 'ask' | 'allow' | 'never';
  totalPaise: number;
  prepMinutesRemaining: number;
  items: MerchantOrderItemLine[];
  rejectReason?: string;
}

// ── Inventory ────────────────────────────────────────────────────────────────

export type StockFilter = 'all' | 'low_stock' | 'out_of_stock';

export interface StoreProductItem {
  /** The `inventory` row id — what stock movements address. */
  id: string;
  /**
   * The `store_products` row id — what a photo attaches to.
   *
   * Two ids for one row is not redundancy: moving stock writes to `inventory`,
   * attaching a picture writes to `store_products`, and using one for the other
   * is a silent no-op under RLS.
   */
  storeProductId?: string | null;
  /** The `products` row id — used by pack-specs OCR enrichment. */
  productId?: string | null;
  /** Registered asset id of the product photo, when one is attached. */
  imageAssetId?: string | null;
  /** Public CDN URL for that asset, resolved from the view's object key. */
  imageUrl?: string | null;
  sku: string;
  name: string;
  unitLabel: string;
  pricePaise: number;
  on_hand: number;
  reserved: number;
  lowStockThreshold: number;
}
export type ScreenLoadState = 'ready' | 'loading' | 'empty' | 'error';

export interface MerchantDashboardMetrics {
  storeId: string;
  storeName: string;
  locality: string;
  isOpen: boolean;
  todayOrdersTotal: number;
  pendingOrdersCount: number;
  packingOrdersCount: number;
  dispatchedOrdersCount: number;
  deliveredOrdersCount: number;
  todayRevenuePaise: number;
  upiRevenuePaise: number;
  codRevenuePaise: number;
  activeSlaSecondsRemaining: number;
  targetPrepMinutes: number;
  dynamicEtaMin: number;
  dynamicEtaMax: number;
  lastUpdatedLabel: string;
}
