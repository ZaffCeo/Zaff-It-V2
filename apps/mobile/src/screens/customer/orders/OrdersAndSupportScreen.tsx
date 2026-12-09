import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { styles } from './styles';
import { InvoiceModal } from './InvoiceModal';
import { ReturnRequestModal } from './ReturnRequestModal';
import { SupportTicketModal } from './SupportTicketModal';
import { useOrderReturn } from '@/features/customer/hooks/useOrderReturn';
import { useSupportTicket } from '@/features/customer/hooks/useSupportTicket';
import { useOrderLifecycle } from '@/features/customer/hooks/useOrderLifecycle';
import type { BillCustomer } from './invoiceBill';
import type { OrderStatus } from '@zaff-it/shared/types';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { nextPageRequest } from '@/shared/data/keysetPaging';
import { useOrderPaging } from './useOrderPaging';
import { PagingFooter } from './PagingFooter';
import { OrderCard } from './OrderCard';
import {
  EmptyState,
  ErrorRetryBanner,
  LoadingSkeleton,
  PrimaryButton,
} from '@/components/StateViews';

interface OrderItemSummary {
  id: string;
  /** real catalogue product id — order again needs it (nullable for legacy rows) */
  product_id?: string | null;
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


function canCancelOrder(status: OrderStatus): boolean {
  return (
    status === 'created' ||
    status === 'payment_pending' ||
    status === 'placed' ||
    status === 'accepted' ||
    status === 'preparing'
  );
}

function canRequestRefund(status: OrderStatus): boolean {
  return status === 'delivered' || status === 'cancelled';
}

/**
 * The columns this screen reads from `orders`.
 *
 * Declared rather than inferred from the query, because Supabase's builder returns
 * a very wide conditional type for a nested `select` and inferring it here made
 * the mapper's own body unreadable in errors. The field names mirror the select
 * string; a column added there but not here is a compile error in one place.
 */
interface OrderRow {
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
 * One `orders` row, in the shape this screen renders.
 *
 * Lifted out of the fetch so the first page and every later page go through the
 * same conversion. Two inline copies would drift: the second one is always the one
 * somebody forgets to update when a column is added, and the symptom is a field
 * that is right on page one and missing on page two.
 */
function mapOrderRow(row: OrderRow): OrderRecord {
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
      row.delivered_at !== null && row.delivered_at !== undefined
        ? String(row.delivered_at)
        : null,
    items: Array.isArray(row.order_items) ? (row.order_items as OrderItemSummary[]) : [],
  };
}

/** The columns both page queries select. Kept in one place so they cannot drift. */
const ORDERS_SELECT = `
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
            product_name_snapshot,
            unit_label_snapshot,
            qty,
            mrp_paise,
            unit_price_paise,
            line_total_paise
          )
        `;

/** Rows per page. 25 was the old hard cap; it is now the page size. */
const ORDERS_PAGE_SIZE = 25;

export const OrdersAndSupportScreen: React.FC = () => {
  const navigation = useNavigation();
  const t = getTranslation(useAppStore((s) => s.language));
  /** Bottom bar hides on forward scroll, returns on back-scroll. */
  const onScrollChrome = useAutoHideBar();
  /* The dock floats over the page, so the scroll content must clear it. */
  const bottomBarHeight = useBottomBarHeight();
  const userId = useAppStore((s) => s.userId);
  /** Guest (no session): empty states must invite signup, not support. */
  const isGuest = userId === null;
  const addToCart = useAppStore((s) => s.addToCart);
  /** Order-again feedback (Blinkit/Instamart pattern) — per order card. */
  const [reorderNotice, setReorderNotice] = useState<{
    orderId: string;
    text: string;
    ok: boolean;
  } | null>(null);
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream

  const [orders, setOrders] = useState<OrderRecord[]>([]);

  const [loading, setLoading] = useState(true);
  /**
   * Two failures, two channels — see `useScreenLoad` for the reasoning.
   *
   * `loadErrorMsg` is written only by `loadOrders`. `actionErrorMsg` is written
   * by the order lifecycle (cancel/refund), the support-ticket hook and the
   * return-request hook, which is what their `setScreenError` prop is.
   *
   * Before this split, one string carried both: cancelling an order showed its
   * failure in the same banner as "orders could not load", and a successful
   * refresh wiped a failure the customer still needed to read.
   */
  const [loadErrorMsg, setLoadErrorMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);

  /*
   * Paging lives in `useOrderPaging` — the cursor, the exhausted flag and the
   * in-flight guard are correct in exactly one place or they are not correct, and
   * two of the three are invisible until someone scrolls fast.
   */
  const paging = useOrderPaging<OrderRow, OrderRecord>({
    select: ORDERS_SELECT,
    userId,
    pageSize: ORDERS_PAGE_SIZE,
    mapRow: mapOrderRow,
    onError: setActionErrorMsg,
  });
  /*
   * Destructured because `paging` is a fresh object every render: depending on it
   * in a `useCallback` would rebuild `loadOrders` on every keystroke elsewhere on
   * the screen and re-fetch the whole first page. `reset` is the only member these
   * callbacks need, and the hook memoises it.
   */
  const resetPaging = paging.reset;
  const setErrorMsg = setActionErrorMsg;
  // Session phone first (instant, offline-safe); profile fetch only refines it.
  const [billCustomer, setBillCustomer] = useState<BillCustomer>(() => ({
    name: null,
    phone: useAppStore.getState().phone,
  }));
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Support Ticket Modal

  // Returns & Disputes (048): item-level return flow on delivered orders
  const [openReturns, setOpenReturns] = useState<
    Record<string, { status: string; createdAt: string }>
  >({});
  // CR fix: when the returns lookup fails we must NOT pretend "no open
  // return" — distinguish unavailable from absent.
  const [returnsUnavailable, setReturnsUnavailable] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setLoadErrorMsg(null);

    if (!isSupabaseConfigured() || userId === null) {
      // Honest empty state. This used to load FALLBACK_ORDERS (invented
      // orders like ZAF-MK-1001) for every visitor — with guest browsing that
      // meant a first-time visitor saw somebody else's order history.
      setOrders([]);
      setOpenReturns({});
      setReturnsUnavailable(false);
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('orders')
        .select(ORDERS_SELECT)
        // AUDIT B3: demo/dev ids must never reach uuid-filtered queries —
        // an impossible uuid returns an empty (honest) result set instead of
        // a 400 invalid-input error.
        .eq(
          'customer_id',
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
            ? userId
            : '00000000-0000-0000-0000-000000000000',
        )
        .order('created_at', { ascending: false })
        /*
         * Ordered by time, then by id, so the keyset cursor below is a total order.
         * Without the second key two orders created in the same millisecond have no
         * defined order and `lt(created_at)` can drop whichever sits on a boundary.
         */
        .order('id', { ascending: false })
        // One extra row: its presence is how `readPage` knows there is another page
        // without paying for a `count: 'exact'` on every request.
        .limit(nextPageRequest(0, null, ORDERS_PAGE_SIZE, false).fetchLimit);

      if (error) {
        setLoadErrorMsg(error.message);
        // No fabricated rows on failure — the banner already says what broke.
        setOrders([]);
      } else if (data && data.length > 0) {
        // One mapper for both pages — see `mapOrderRow`.
        const mapped: OrderRecord[] = (data as unknown[]).map((r) => mapOrderRow(r as OrderRow));
        setOrders(mapped);
        /*
         * A fresh load is a new list. Resetting here — and not on every render — is
         * what makes pull-to-refresh safe: without it, refreshing after paging would
         * keep an old cursor and append page four of the previous list.
         */
        resetPaging(mapped);

        // Invoice slip enrichment (wave 6): payment ref + customer block.
        // Fire-and-forget — invoice works without these, they only decorate it.
        const orderIds = mapped.map((o) => o.id);
        void (async () => {
          try {
            const { data: payRows } = await supabase
              .from('payments')
              .select('order_id, razorpay_payment_id, status')
              .in('order_id', orderIds)
              .not('razorpay_payment_id', 'is', null)
              // failed payments are not a bill reference
              .not('status', 'in', '("failed")');
            const payMap: Record<string, string> = {};
            for (const pr of (payRows ?? []) as Array<{
              order_id: string;
              razorpay_payment_id: string | null;
            }>) {
              if (pr.razorpay_payment_id && !payMap[pr.order_id]) {
                payMap[pr.order_id] = pr.razorpay_payment_id;
              }
            }
            if (Object.keys(payMap).length > 0) {
              setOrders((prev) =>
                prev.map((o) => (payMap[o.id] ? { ...o, payment_id: payMap[o.id] } : o)),
              );
              // open invoice modal ko bhi live enrich karo (same order only)
              setSelectedOrder((cur) =>
                cur && payMap[cur.id] ? { ...cur, payment_id: payMap[cur.id] } : cur,
              );
            }
          } catch {
            // invoice still renders — payment ref is decorative
          }
          try {
            const { data: prof } = await supabase
              .from('profiles')
              .select('full_name, phone')
              .eq('id', userId)
              .maybeSingle();
            if (prof) {
              setBillCustomer((prev) => ({
                name: (prof as { full_name?: string | null }).full_name ?? prev.name,
                phone:
                  (prof as { phone?: string | null }).phone ??
                  prev.phone ??
                  useAppStore.getState().phone,
              }));
            }
          } catch {
            // bill-to block falls back to session phone
          }
        })();

        // Returns & Disputes: attach open return state for delivered orders
        const refundableIds = mapped
          .filter((o) => o.status === 'delivered' || o.status === 'refunded')
          .map((o) => o.id);
        if (refundableIds.length > 0) {
          const { data: returnRows, error: returnErr } = await supabase
            .from('return_requests')
            .select('id, order_id, status, created_at')
            .in('order_id', refundableIds)
            // rejected only — completed/refunded returns still show their chip (truth)
            .not('status', 'in', '("rejected")')
            .order('created_at', { ascending: false });
          if (returnErr) {
            // Failed lookup ≠ no returns: hide the return CTA rather than
            // risk a duplicate/open-return conflict.
            setReturnsUnavailable(true);
          } else {
            const rmap: Record<string, { status: string; createdAt: string }> = {};
            for (const r of (returnRows ?? []) as Array<{
              order_id: string;
              status: string;
              created_at: string;
            }>) {
              // newest return per order wins (rows already created_at desc)
              if (!rmap[r.order_id])
                rmap[r.order_id] = { status: r.status, createdAt: r.created_at };
            }
            setOpenReturns(rmap);
            setReturnsUnavailable(false);
          }
        } else {
          setOpenReturns({});
          setReturnsUnavailable(false);
        }
      } else {
        setOrders([]);
        setOpenReturns({});
      }
    } catch {
      setLoadErrorMsg('Unable to fetch your orders. Please try again.');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [resetPaging, userId]);

  /*
   * The screen's half of paging: ask the hook, then append.
   *
   * The dedupe is here rather than in the hook because only the screen knows what
   * is already rendered. React keys on `id`, so a duplicate page would surface as a
   * duplicate-key warning in production rather than as a visible bug — worth one
   * `Set` to close.
   */
  const loadMoreFromHook = paging.loadMore;
  const loadMore = useCallback(async () => {
    const page = await loadMoreFromHook();
    if (page === null || page.length === 0) return;
    setOrders((prev) => {
      const seen = new Set(prev.map((o) => o.id));
      return [...prev, ...page.filter((o) => !seen.has(o.id))];
    });
  }, [loadMoreFromHook]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Cancel / refund lives in its own module; the screen only says where the
  // resolved status goes.
  const orderLifecycle = useOrderLifecycle({
    onStatusResolved: (orderId, status) => {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
      setSelectedOrder((prev) =>
        prev !== null && prev.id === orderId ? { ...prev, status } : prev,
      );
    },
    onError: setErrorMsg,
    onNotice: setStatusNotice,
  });

  const openSupportForOrder = (orderId: string | null) => supportTicket.open(orderId);

  const orderReturn = useOrderReturn({
    userId,
    onRequested: (orderId) =>
      setOpenReturns((prev) => ({
        ...prev,
        [orderId]: { status: 'requested', createdAt: new Date().toISOString() },
      })),
    onNotice: setStatusNotice,
  });

  const supportTicket = useSupportTicket({
    userId,
    setScreenError: setErrorMsg,
    onNotice: setStatusNotice,
  });

  // One-tap order again: rebuilds the basket from the order's own snapshot.
  // Honest by design — items without a product id are skipped, never faked.
  const handleReorderOrder = useCallback(
    (order: OrderRecord) => {
      const storeId =
        typeof order.store_id === 'string' && order.store_id.length > 0 ? order.store_id : null;
      const lines = order.items.filter(
        (item): item is OrderItemSummary & { product_id: string } =>
          typeof item.product_id === 'string' && item.product_id.length > 0,
      );

      if (storeId === null || lines.length === 0) {
        setReorderNotice({
          orderId: order.id,
          ok: false,
          text: 'Items from this order are no longer in the catalogue, so they could not be added again.',
        });
        return;
      }

      let added = 0;
      for (const line of lines) {
        const qty = Math.min(Math.max(Math.trunc(line.qty), 1), 20);
        const unitPricePaise = Math.trunc(line.unit_price_paise);
        for (let i = 0; i < qty; i += 1) {
          const result = addToCart({
            productId: line.product_id,
            storeId,
            storeName: order.store_name,
            name: line.product_name_snapshot,
            unitLabel: line.unit_label_snapshot,
            unitPricePaise,
            mrpPaise: Math.trunc(line.mrp_paise ?? unitPricePaise),
          });
          if (result.switchedStore) {
            setReorderNotice({
              orderId: order.id,
              ok: false,
              text:
                added > 0
                  ? `${added} items are in your cart. The rest are from another store — clear the cart first.`
                  : 'Your cart has items from another store. Clear the cart, then use Order again.',
            });
            return;
          }
          added += 1;
        }
      }

      setReorderNotice({
        orderId: order.id,
        ok: true,
        text: `${added} items added to your cart.`,
      });
    },
    [addToCart],
  );

  const openReturnForOrder = (order: OrderRecord) => orderReturn.openFor(order);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <View style={styles.headerRow}>
          {navigation.canGoBack() ? (
            <Pressable
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={[styles.iconBtn, { borderColor: surface.border }]}
            >
              <Ionicons name="arrow-back" size={20} color={surface.textPrimary} />
            </Pressable>
          ) : null}
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
              Orders & Support
            </Text>
            <Text style={[styles.headerSub, { color: surface.textMuted }]}>
              Invoices, cancellations & help desk
            </Text>
          </View>
          <Pressable
            onPress={() => openSupportForOrder(null)}
            accessibilityRole="button"
            accessibilityLabel="Create support ticket"
            style={styles.supportTopBtn}
          >
            <Ionicons name="help-buoy-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.supportTopText}>Help</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomBarHeight }]}
        onScroll={(e) => {
          // Existing chrome hide/show behaviour runs first and unchanged.
          onScrollChrome(e);
          /*
           * End-reach. `onEndReached` is a FlatList prop and this list is a
           * ScrollView, so the distance is measured directly — with 400px of
           * runway, so the next page is usually already in hand by the time the
           * customer reaches the bottom rather than appearing after it.
           */
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          const distanceFromEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
          if (distanceFromEnd < 400) void loadMore();
        }}
        scrollEventThrottle={16}
      >
        {statusNotice !== null ? (
          <View style={[styles.noticeBanner, { backgroundColor: STATUS_COLORS.successBgLight }]}>
            <Ionicons name="checkmark-circle" size={18} color={STATUS_COLORS.successTextLight} />
            <Text style={[styles.noticeText, { color: STATUS_COLORS.successTextLight }]}>
              {statusNotice}
            </Text>
          </View>
        ) : null}

        {/*
          Load failure: explains why the list is empty, so it carries the retry.
          Action failure: something the customer tapped did not go through; it
          does not make the (possibly fine) list wrong and must not offer
          "Retry" as if re-reading orders would fix a failed cancellation.
        */}
        {loadErrorMsg !== null ? (
          <ErrorRetryBanner
            message={loadErrorMsg}
            retryLabel="Retry"
            onRetry={loadOrders}
            mode="light"
          />
        ) : null}

        {actionErrorMsg !== null ? (
          <ErrorRetryBanner
            message={actionErrorMsg}
            retryLabel="Dismiss"
            onRetry={() => setActionErrorMsg(null)}
            mode="light"
          />
        ) : null}

        {loading ? (
          <LoadingSkeleton rows={3} mode="light" />
        ) : orders.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title={isGuest ? t.guestOrdersEmptyTitle : 'No orders yet'}
            subtitle={
              isGuest
                ? t.guestOrdersEmptySubtitle
                : 'Your Makrana quick-commerce orders and receipts will appear here.'
            }
            ctaLabel={isGuest ? t.guestOrdersEmptyCta : 'Raise a Support Ticket'}
            onCtaPress={() => {
              if (isGuest) {
                // Founder rule: any guest tap that needs an account starts signup.
                (navigation as { navigate?: (n: string) => void }).navigate?.('LoginOtp');
                return;
              }
              openSupportForOrder(null);
            }}
            mode="light"
          />
        ) : (
          orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              reorderNotice={reorderNotice}
              openReturn={openReturns[order.id] ?? null}
              returnsUnavailable={returnsUnavailable && openReturns[order.id] === undefined}
              onInvoice={() => setSelectedOrder(order)}
              onReorder={() => handleReorderOrder(order)}
              onSupport={() => openSupportForOrder(order.id)}
              onReturn={() => openReturnForOrder(order)}
            />
          ))
        )}

        {/* Paging status: spinner / retry / "that's everything". See the component. */}
        <PagingFooter
          loading={paging.loadingMore}
          failed={paging.failed}
          exhausted={paging.exhausted}
          hasRows={orders.length > 0}
          onRetry={() => void loadMore()}
        />
      </ScrollView>

      <SupportTicketModal state={supportTicket} />
      <ReturnRequestModal state={orderReturn} />

      <InvoiceModal
        order={selectedOrder}
        billCustomer={billCustomer}
        onClose={() => setSelectedOrder(null)}
        footer={
          selectedOrder ? (
            <>
              {canCancelOrder(selectedOrder.status) ? (
                <PrimaryButton
                  label="Cancel Order"
                  onPress={() => orderLifecycle.trigger(selectedOrder, 'cancel')}
                  loading={orderLifecycle.busy}
                  variant="danger"
                  icon="close-circle-outline"
                  mode="light"
                />
              ) : null}
              {canRequestRefund(selectedOrder.status) ? (
                <PrimaryButton
                  label="Request Refund"
                  onPress={() => orderLifecycle.trigger(selectedOrder, 'request_refund')}
                  loading={orderLifecycle.busy}
                  variant="outline"
                  icon="refresh-circle-outline"
                  mode="light"
                />
              ) : null}
            </>
          ) : null
        }
      />
    </SafeAreaView>
  );
};
