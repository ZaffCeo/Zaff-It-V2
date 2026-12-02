import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share as RNShare,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import type { OrderStatus, TicketCategory } from '@zaff-it/shared/types';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import {
  isSupabaseConfigured,
  supabase,
  SUPABASE_FUNCTIONS_URL,
} from '@/services/supabase';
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

interface OrderRecord {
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

const FALLBACK_ORDERS: OrderRecord[] = [
  {
    id: 'ord_makrana_1001',
    order_number: 'ZAF-MK-1001',
    store_name: 'Marwar Kirana & General Store',
    status: 'delivered',
    payment_method: 'razorpay',
    subtotal_paise: 48400,
    delivery_fee_paise: 0,
    handling_fee_paise: 0,
    discount_paise: 2500,
    tax_paise: 0,
    total_paise: 45900,
    created_at: '2026-11-29T06:15:00Z',
    delivered_at: '2026-11-29T06:40:00Z',
    items: [
      {
        id: 'oi_1',
        product_name_snapshot: 'India Gate Basmati Rice',
        unit_label_snapshot: '5 kg',
        qty: 1,
        unit_price_paise: 45900,
        line_total_paise: 45900,
      },
      {
        id: 'oi_2',
        product_name_snapshot: 'Fresh Hybrid Tomatoes',
        unit_label_snapshot: '500 g',
        qty: 1,
        unit_price_paise: 2500,
        line_total_paise: 2500,
      },
    ],
  },
  {
    id: 'ord_makrana_1002',
    order_number: 'ZAF-MK-1002',
    store_name: 'Makrana Dairy & Fresh',
    status: 'placed',
    payment_method: 'cod',
    subtotal_paise: 14500,
    delivery_fee_paise: 1500,
    handling_fee_paise: 500,
    discount_paise: 0,
    tax_paise: 0,
    total_paise: 16000,
    created_at: '2026-11-29T05:30:00Z',
    delivered_at: null,
    items: [
      {
        id: 'oi_3',
        product_name_snapshot: 'Saras Gold Full Cream Milk',
        unit_label_snapshot: '1 L',
        qty: 2,
        unit_price_paise: 6600,
        line_total_paise: 13200,
      },
    ],
  },
];

type ReturnReason =
  | 'damaged'
  | 'wrong_item'
  | 'missing_item'
  | 'quality'
  | 'not_as_described'
  | 'late'
  | 'other';

const RETURN_REASONS: Array<{ id: ReturnReason; label: string }> = [
  { id: 'damaged', label: 'Damaged / broken' },
  { id: 'wrong_item', label: 'Wrong item' },
  { id: 'missing_item', label: 'Item missing' },
  { id: 'quality', label: 'Poor quality' },
  { id: 'not_as_described', label: 'Not as described' },
  { id: 'late', label: 'Very late' },
  { id: 'other', label: 'Other' },
];

const RETURN_WINDOW_MS = 48 * 60 * 60 * 1000;

const TICKET_CATEGORIES: Array<{ id: TicketCategory; label: string }> = [
  { id: 'order_issue', label: 'Order Issue' },
  { id: 'missing_item', label: 'Missing Item' },
  { id: 'payment_refund', label: 'Payment / Refund' },
  { id: 'delivery_delay', label: 'Delivery Delay' },
  { id: 'other', label: 'Other' },
];

function getStatusPillStyle(status: OrderStatus): {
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

const fmtBillDate = (iso: string) => {
  const d = new Date(iso);
  // W32: IST-pinned — order history reads the same for every user/device
  return `${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })} · ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`;
};

// Invoice-slip HTML (PDF on native via expo-print; print window on web)
// Order text is customer/merchant-supplied — escape every interpolated value
// before it enters the invoice HTML.
const escHtml = (v: string) =>
  v.replace(/&/g, '&').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface BillCustomer {
  name: string | null;
  phone: string | null;
}

const buildInvoiceHtml = (o: OrderRecord, customer: BillCustomer) => {
  const rs = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
  const itemRows = o.items
    .map(
      (it, i) => `<tr>
        <td>${i + 1}. ${escHtml(it.product_name_snapshot)}<div class="u">${escHtml(it.unit_label_snapshot)}</div></td>
        <td class="c">${it.qty}</td>
        <td class="c">${rs(it.unit_price_paise)}</td>
        <td class="c">${rs(it.line_total_paise)}</td>
      </tr>`,
    )
    .join('');
  // Tax (GST) row only when tax_paise > 0 — otherwise the honest Phase-2 note.
  const taxNote =
    o.tax_paise > 0
      ? `<tr><td>Tax (GST)</td><td class="c">${rs(o.tax_paise)}</td></tr>`
      : '';
  return `<!doctype html><html><head><meta charset="utf-8" />
<style>
body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; color: #121416; margin: 24px; }
.band { background: #FFC703; padding: 14px 18px; border-radius: 12px; display: flex; justify-content: space-between; align-items: center; }
.band h1 { margin: 0; font-size: 18px; letter-spacing: 1px; }
.band span { font-size: 11px; color: #5c4a00; }
.block { margin-top: 14px; }
.store { font-size: 15px; font-weight: 800; }
.addr { font-size: 11px; color: #6a6f75; }
.meta { display: flex; flex-wrap: wrap; gap: 8px 22px; margin-top: 10px; font-size: 11px; }
.meta b { display: block; color: #6a6f75; font-weight: 600; text-transform: uppercase; font-size: 9px; letter-spacing: 0.6px; }
table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12px; }
th { background: #F1F3F5; text-align: left; padding: 7px 9px; font-size: 9.5px; letter-spacing: 0.8px; color: #6a6f75; }
td { padding: 7px 9px; border-bottom: 1px solid #ECEEF1; vertical-align: top; }
td.c { text-align: right; white-space: nowrap; }
.u { color: #8a8f96; font-size: 10px; }
.totals { margin-top: 10px; font-size: 12.5px; }
.totals td { border-bottom: none; padding: 3px 9px; }
.grand td { font-weight: 900; font-size: 15px; border-top: 2px solid #121416; padding-top: 8px; }
.taxnote { color: #8a8f96; font-size: 10px; }
.foot { margin-top: 18px; font-size: 10px; color: #8a8f96; text-align: center; border-top: 1px dashed #D8DBDF; padding-top: 10px; }
</style></head><body>
<div class="band"><h1>TAX INVOICE</h1><span>ZAFF-IT · DIGITAL BILL / PARACHI</span></div>
<div class="block">
  <div class="store">${escHtml(o.store_name)}</div>
  ${o.store_address ? `<div class="addr">${escHtml(o.store_address)}</div>` : ''}
</div>
<div class="meta">
  <div><b>Invoice No</b>${escHtml(o.order_number)}</div>
  <div><b>Order Date</b>${fmtBillDate(o.created_at)}</div>
  <div><b>Delivered</b>${o.delivered_at ? fmtBillDate(o.delivered_at) : '—'}</div>
  <div><b>Payment</b>${o.payment_method === 'cod' ? 'Cash on Delivery' : 'Prepaid · Razorpay'}${o.payment_id ? ` · ${escHtml(o.payment_id)}` : ''}</div>
  <div><b>Billed To</b>${escHtml(customer.name ?? 'Customer')}${customer.phone ? ` · ${escHtml(customer.phone)}` : ''}</div>
</div>
<table>
  <tr><th>ITEM</th><th style="text-align:right">QTY</th><th style="text-align:right">RATE</th><th style="text-align:right">AMOUNT</th></tr>
  ${itemRows}
</table>
<table class="totals">
  <tr><td>Subtotal</td><td class="c">${rs(o.subtotal_paise)}</td></tr>
  <tr><td>Delivery Fee</td><td class="c">${o.delivery_fee_paise === 0 ? 'FREE' : rs(o.delivery_fee_paise)}</td></tr>
  ${o.handling_fee_paise > 0 ? `<tr><td>Handling Fee</td><td class="c">${rs(o.handling_fee_paise)}</td></tr>` : ''}
  ${o.discount_paise > 0 ? `<tr><td>Promo Discount</td><td class="c">-${rs(o.discount_paise)}</td></tr>` : ''}
  ${taxNote}
  ${o.tax_paise === 0 ? `<tr><td class="taxnote" colspan="2">A line-wise GST breakup arrives in Phase 2 — GST is currently included in prices.</td></tr>` : ''}
  <tr class="grand"><td>GRAND TOTAL</td><td class="c">${rs(o.total_paise)}</td></tr>
</table>
<div class="foot">
  Computer-generated invoice — signature not required.<br/>
  This is the Zaff-It digital bill. Support: the Zaff-It app · Orders and Support.
</div>
</body></html>`;
};

// Plain-text bill (share/clipboard fallback)
const buildInvoiceText = (o: OrderRecord, customer: BillCustomer) => {
  const rs = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
  const lines: string[] = [
    'ZAFF-IT — TAX INVOICE (Digital Bill)',
    `Invoice No: ${o.order_number}`,
    `Seller: ${o.store_name}${o.store_address ? `, ${o.store_address}` : ''}`,
    `Billed To: ${customer.name ?? 'Customer'}${customer.phone ? ` (${customer.phone})` : ''}`,
    `Order Date: ${fmtBillDate(o.created_at)}`,
    o.delivered_at ? `Delivered: ${fmtBillDate(o.delivered_at)}` : 'Delivered: —',
    `Payment: ${o.payment_method === 'cod' ? 'Cash on Delivery' : 'Prepaid (Razorpay)'}${o.payment_id ? ` [${o.payment_id}]` : ''}`,
    '',
    '— Items —',
  ];
  for (const it of o.items) {
    lines.push(`${it.product_name_snapshot} (${it.unit_label_snapshot}) × ${it.qty} = ${rs(it.line_total_paise)}`);
  }
  lines.push('');
  lines.push(`Subtotal: ${rs(o.subtotal_paise)}`);
  lines.push(`Delivery: ${o.delivery_fee_paise === 0 ? 'FREE' : rs(o.delivery_fee_paise)}`);
  if (o.handling_fee_paise > 0) lines.push(`Handling: ${rs(o.handling_fee_paise)}`);
  if (o.discount_paise > 0) lines.push(`Discount: -${rs(o.discount_paise)}`);
  if (o.tax_paise > 0) lines.push(`Tax (GST): ${rs(o.tax_paise)}`);
  else lines.push('Note: a line-wise GST breakup arrives in Phase 2 — GST is included in prices.');
  lines.push(`GRAND TOTAL: ${rs(o.total_paise)}`);
  lines.push('');
  lines.push('Computer-generated invoice — signature not required. Zaff-It app.');
  return lines.join('\n');
};


export const OrdersAndSupportScreen: React.FC = () => {
  const navigation = useNavigation();
  const userId = useAppStore((s) => s.userId);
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Session phone first (instant, offline-safe); profile fetch only refines it.
  const [billCustomer, setBillCustomer] = useState<BillCustomer>({
    name: null,
    phone: useAppStore.getState().phone,
  });
  const [billErr, setBillErr] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Invoice Modal
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  // Support Ticket Modal
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [ticketOrderId, setTicketOrderId] = useState<string | null>(null);
  const [ticketCategory, setTicketCategory] =
    useState<TicketCategory>('order_issue');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDescription, setTicketDescription] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  // Returns & Disputes (048): item-level return flow on delivered orders
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnOrder, setReturnOrder] = useState<OrderRecord | null>(null);
  const [returnReason, setReturnReason] = useState<ReturnReason>('damaged');
  const [returnDesc, setReturnDesc] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [openReturns, setOpenReturns] = useState<
    Record<string, { status: string; createdAt: string }>
  >({});
  // CR fix: when the returns lookup fails we must NOT pretend "no open
  // return" — distinguish unavailable from absent.
  const [returnsUnavailable, setReturnsUnavailable] = useState(false);

  const shareInvoicePdf = useCallback(async () => {
    if (!selectedOrder) return;
    setBillErr(null);
    try {
      if (Platform.OS === 'web') {
        const w = window.open('', '_blank');
        if (!w) throw new Error('Popup blocked');
        w.document.write(buildInvoiceHtml(selectedOrder, billCustomer));
        w.document.close();
        w.focus();
        w.print();
        return;
      }
      const { uri } = await Print.printToFileAsync({
        html: buildInvoiceHtml(selectedOrder, billCustomer),
      });
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Sharing is not available on this device');
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Invoice ${selectedOrder.order_number}`,
        UTI: 'com.adobe.pdf',
      });
    } catch (e) {
      // honest fallback: plain-text bill share (native) / clipboard (web)
      const text = buildInvoiceText(selectedOrder, billCustomer);
      try {
        if (Platform.OS === 'web') {
          await navigator.clipboard.writeText(text);
          setBillErr('PDF failed — the bill text was copied to your clipboard. Retry or paste it directly.');
        } else {
          await RNShare.share({ message: text });
        }
      } catch {
        setBillErr(
          `Could not share the PDF: ${e instanceof Error ? e.message : 'unknown'} . The bill text was not shared either.`,
        );
      }
    }
  }, [selectedOrder, billCustomer]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    if (!isSupabaseConfigured() || userId === null) {
      setOrders(FALLBACK_ORDERS);
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('orders')
        .select(
          `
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
        `,
        )
        // AUDIT B3: demo/dev ids must never reach uuid-filtered queries —
        // an impossible uuid returns an empty (honest) result set instead of
        // a 400 invalid-input error.
        .eq('customer_id', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) ? userId : '00000000-0000-0000-0000-000000000000')
        .order('created_at', { ascending: false })
        .limit(25);

      if (error) {
        setErrorMsg(error.message);
        setOrders(FALLBACK_ORDERS);
      } else if (data && data.length > 0) {
        const mapped: OrderRecord[] = data.map((row) => {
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
            store_id:
              typeof row.store_id === 'string' ? row.store_id : null,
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
            items: Array.isArray(row.order_items)
              ? (row.order_items as OrderItemSummary[])
              : [],
          };
        });
        setOrders(mapped);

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
                prev.map((o) =>
                  payMap[o.id] ? { ...o, payment_id: payMap[o.id] } : o,
                ),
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
              if (!rmap[r.order_id]) rmap[r.order_id] = { status: r.status, createdAt: r.created_at };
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
      setErrorMsg('Unable to fetch orders. Showing recent Makrana sample orders.');
      setOrders(FALLBACK_ORDERS);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const triggerOrderLifecycle = async (
    order: OrderRecord,
    action: 'cancel' | 'request_refund',
  ) => {
    setLifecycleBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);

    const nextStatus: OrderStatus =
      action === 'cancel' ? 'cancelled' : 'refund_pending';

    if (!isSupabaseConfigured()) {
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)),
      );
      setSelectedOrder((prev) =>
        prev !== null && prev.id === order.id ? { ...prev, status: nextStatus } : prev,
      );
      setStatusNotice(
        action === 'cancel'
          ? `Order ${order.order_number} cancelled.`
          : `Refund requested for ${order.order_number}.`,
      );
      setLifecycleBusy(false);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/order-lifecycle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          order_id: order.id,
          action,
          reason:
            action === 'cancel'
              ? 'Customer requested cancellation'
              : 'Customer requested refund',
        }),
      });
      const json = (await res.json()) as {
        status?: OrderStatus;
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMsg(json.error?.message ?? 'Could not update order status.');
        return;
      }

      const resolvedStatus = json.status ?? nextStatus;
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, status: resolvedStatus } : o,
        ),
      );
      setSelectedOrder((prev) =>
        prev !== null && prev.id === order.id
          ? { ...prev, status: resolvedStatus }
          : prev,
      );
      setStatusNotice(
        action === 'cancel'
          ? `Order ${order.order_number} cancelled.`
          : `Refund initiated for ${order.order_number}.`,
      );
    } catch {
      setErrorMsg('Network error calling order-lifecycle.');
    } finally {
      setLifecycleBusy(false);
    }
  };

  const openSupportForOrder = (orderId: string | null) => {
    setTicketOrderId(orderId);
    setSupportModalOpen(true);
  };

  const handleCreateSupportTicket = async () => {
    if (ticketSubject.trim().length < 4 || ticketDescription.trim().length < 8) {
      setErrorMsg('Please enter a subject and brief description for your ticket.');
      return;
    }
    setSubmittingTicket(true);
    setErrorMsg(null);

    try {
      if (isSupabaseConfigured() && userId !== null) {
        const { error } = await supabase.from('support_tickets').insert({
          ticket_number: `TKT-SUP-${Date.now().toString(36).toUpperCase()}`,
          user_id: userId,
          order_id: ticketOrderId,
          category: ticketCategory,
          subject: ticketSubject.trim(),
          description: ticketDescription.trim(),
          priority: 'normal',
        });
        if (error) {
          setErrorMsg(error.message);
          setSubmittingTicket(false);
          return;
        }
      }

      setStatusNotice('Support ticket submitted. Our Makrana desk will respond shortly.');
      setSupportModalOpen(false);
      setTicketSubject('');
      setTicketDescription('');
      setTicketOrderId(null);
    } catch {
      setErrorMsg('Failed to submit support ticket.');
    } finally {
      setSubmittingTicket(false);
    }
  };

  // One-tap order again: rebuilds the basket from the order's own snapshot.
  // Honest by design — items without a product id are skipped, never faked.
  const handleReorderOrder = useCallback(
    (order: OrderRecord) => {
      const storeId =
        typeof order.store_id === 'string' && order.store_id.length > 0
          ? order.store_id
          : null;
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

  const openReturnForOrder = (order: OrderRecord) => {
    setReturnOrder(order);
    setReturnReason('damaged');
    setReturnDesc('');
    setReturnError(null);
    setReturnModalOpen(true);
  };

  const handleRequestReturn = async () => {
    if (returnOrder === null) return;
    setSubmittingReturn(true);
    setReturnError(null);
    try {
      if (isSupabaseConfigured() && userId !== null) {
        const { data, error } = await supabase.rpc('request_order_return', {
          p_order_id: returnOrder.id,
          p_reason: returnReason,
          p_description: returnDesc.trim() || null,
        });
        if (error) {
          // 048 RPC messages are user-facing Hinglish already — surface them.
          setReturnError(error.message);
          return;
        }
        const res = (data ?? {}) as { ok?: boolean };
        if (!res.ok) {
          setReturnError('Return request failed. Please try again.');
          return;
        }
      }
      setOpenReturns((prev) => ({
        ...prev,
        [returnOrder.id]: {
          status: 'requested',
          createdAt: new Date().toISOString(),
        },
      }));
      setStatusNotice(
        `Return request bhej diya — ${returnOrder.order_number}. Merchant/admin jald decide karega.`,
      );
      setReturnModalOpen(false);
      setReturnOrder(null);
      setReturnDesc('');
    } catch {
      setReturnError('Network error. Please try again.');
    } finally {
      setSubmittingReturn(false);
    }
  };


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

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {statusNotice !== null ? (
          <View
            style={[
              styles.noticeBanner,
              { backgroundColor: STATUS_COLORS.successBgLight },
            ]}
          >
            <Ionicons
              name="checkmark-circle"
              size={18}
              color={STATUS_COLORS.successTextLight}
            />
            <Text
              style={[styles.noticeText, { color: STATUS_COLORS.successTextLight }]}
            >
              {statusNotice}
            </Text>
          </View>
        ) : null}

        {errorMsg !== null ? (
          <ErrorRetryBanner
            message={errorMsg}
            retryLabel="Retry"
            onRetry={loadOrders}
            mode="light"
          />
        ) : null}

        {loading ? (
          <LoadingSkeleton rows={3} mode="light" />
        ) : orders.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="No orders yet"
            subtitle="Your Makrana quick-commerce orders and receipts will appear here."
            ctaLabel="Raise a Support Ticket"
            onCtaPress={() => openSupportForOrder(null)}
            mode="light"
          />
        ) : (
          orders.map((order) => {
            const pill = getStatusPillStyle(order.status);
            return (
              <View
                key={order.id}
                style={[
                  styles.card,
                  { backgroundColor: surface.surface1, borderColor: surface.border },
                ]}
              >
                <View style={styles.orderTopRow}>
                  <View style={styles.orderTitleWrap}>
                    <Text style={[styles.orderNum, { color: surface.textPrimary }]}>
                      {order.order_number}
                    </Text>
                    <Text style={[styles.storeName, { color: surface.textMuted }]}>
                      {order.store_name}
                    </Text>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
                    <Text style={[styles.statusPillText, { color: pill.fg }]}>
                      {pill.label}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.orderMeta, { color: surface.textSecondary }]}>
                  {order.items.length} item(s) •{' '}
                  {order.payment_method === 'cod' ? 'Cash on Delivery' : 'Razorpay UPI/Card'} •{' '}
                  {formatPaise(order.total_paise)}
                </Text>

                {reorderNotice !== null && reorderNotice.orderId === order.id ? (
                  <Text
                    style={[
                      styles.orderMeta,
                      {
                        color: reorderNotice.ok
                          ? STATUS_COLORS.success
                          : STATUS_COLORS.warning,
                      },
                    ]}
                  >
                    {reorderNotice.text}
                  </Text>
                ) : null}

                <View style={styles.actionRow}>
                  <Pressable
                    onPress={() => handleReorderOrder(order)}
                    accessibilityRole="button"
                    accessibilityLabel={`Order again from ${order.order_number}`}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: BRAND_COLORS.goldenYellow,
                        borderColor: BRAND_COLORS.goldenYellow,
                      },
                    ]}
                  >
                    <Ionicons
                      name="repeat"
                      size={16}
                      color={BRAND_COLORS.charcoalBlack}
                    />
                    <Text
                      style={[
                        styles.secondaryBtnText,
                        { color: BRAND_COLORS.charcoalBlack },
                      ]}
                    >
                      Order again
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setBillErr(null);
                      setSelectedOrder(order);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`View invoice for ${order.order_number}`}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: surface.surface2,
                        borderColor: surface.borderStrong,
                      },
                    ]}
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={16}
                      color={surface.textPrimary}
                    />
                    <Text style={[styles.secondaryBtnText, { color: surface.textPrimary }]}>
                      Invoice
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => openSupportForOrder(order.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Get help for ${order.order_number}`}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: surface.surface2,
                        borderColor: surface.borderStrong,
                      },
                    ]}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={16}
                      color={surface.textPrimary}
                    />
                    <Text style={[styles.secondaryBtnText, { color: surface.textPrimary }]}>
                      Support
                    </Text>
                  </Pressable>

                  {order.status === 'delivered' && returnsUnavailable ? (
                    <View
                      style={[
                        styles.secondaryBtn,
                        {
                          backgroundColor: surface.surface2,
                          borderColor: surface.borderStrong,
                        },
                      ]}
                      accessibilityLabel="Return status unavailable"
                    >
                      <Ionicons
                        name="cloud-offline-outline"
                        size={16}
                        color={surface.textMuted}
                      />
                      <Text style={[styles.secondaryBtnText, { color: surface.textMuted }]}>
                        Return state?
                      </Text>
                    </View>
                  ) : (order.status === 'delivered' || order.status === 'refunded') && openReturns[order.id] ? (
                    <View
                      style={[
                        styles.secondaryBtn,
                        {
                          backgroundColor: 'rgba(255,199,3,0.14)',
                          borderColor: BRAND_COLORS.goldenYellow,
                        },
                      ]}
                      accessibilityLabel={`Return ${openReturns[order.id].status} for ${order.order_number}`}
                    >
                      <Ionicons
                        name="return-down-back"
                        size={16}
                        color="#8A6D00"
                      />
                      <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.goldPressedText }]}>
                        RETURN: {openReturns[order.id].status.toUpperCase()}
                      </Text>
                    </View>
                  ) : order.status === 'delivered' &&
                    order.delivered_at !== null &&
                    Date.now() - new Date(order.delivered_at).getTime() <
                      RETURN_WINDOW_MS ? (
                    <Pressable
                      onPress={() => openReturnForOrder(order)}
                      accessibilityRole="button"
                      accessibilityLabel={`Request return for ${order.order_number}`}
                      style={[
                        styles.secondaryBtn,
                        {
                          backgroundColor: 'rgba(255,199,3,0.10)',
                          borderColor: BRAND_COLORS.goldenYellow,
                        },
                      ]}
                    >
                      <Ionicons
                        name="return-down-back"
                        size={16}
                        color="#8A6D00"
                      />
                      <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.goldPressedText }]}>
                        Return
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Itemized Invoice / Receipt Modal */}
      <Modal
        visible={selectedOrder !== null}
        animationType="slide"
        onRequestClose={() => {
          setBillErr(null);
          setSelectedOrder(null);
        }}
      >
        <SafeAreaView
          style={[styles.safe, { backgroundColor: surface.background }]}
          edges={['top', 'bottom', 'left', 'right']}
        >
          <View style={[styles.header, { borderBottomColor: surface.border }]}>
            <View style={styles.headerRow}>
              <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
                Tax Invoice
              </Text>
              <Pressable
                onPress={() => {
                  setBillErr(null);
                  setSelectedOrder(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Close invoice modal"
                style={[styles.iconBtn, { borderColor: surface.border }]}
              >
                <Ionicons name="close" size={22} color={surface.textPrimary} />
              </Pressable>
            </View>
          </View>

          {selectedOrder !== null ? (
            <ScrollView contentContainerStyle={styles.scrollContent}>
              <View
                style={[
                  styles.card,
                  { backgroundColor: BRAND_COLORS.pureWhite, borderColor: surface.border }
                ]}
              >
                {/* invoice band */}
                <View style={[styles.billBand, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.billBandTitle}>TAX INVOICE</Text>
                    <Text style={styles.billBandSub}>Zaff-It · Digital bill</Text>
                  </View>
                  <Ionicons name="receipt" size={22} color={BRAND_COLORS.charcoalBlack} />
                </View>

                {/* seller block */}
                <View style={styles.billBlock}>
                  <Text style={[styles.billStoreName, { color: surface.textPrimary }]}>
                    {selectedOrder.store_name}
                  </Text>
                  {!!selectedOrder.store_address && (
                    <Text style={[styles.billStoreAddr, { color: surface.textMuted }]}>
                      {selectedOrder.store_address}
                    </Text>
                  )}
                </View>

                {/* invoice meta grid */}
                <View style={styles.billMetaGrid}>
                  {(
                    [
                      ['Invoice No', selectedOrder.order_number],
                      ['Order Date', fmtBillDate(selectedOrder.created_at)],
                      ['Delivered', selectedOrder.delivered_at ? fmtBillDate(selectedOrder.delivered_at) : '—'],
                      [
                        'Payment',
                        selectedOrder.payment_method === 'cod' ? 'Cash on Delivery' : 'Prepaid · Razorpay',
                      ],
                    ] as Array<[string, string]>
                  ).map(([label, value]) => (
                    <View key={label} style={styles.billMetaCell}>
                      <Text style={[styles.billMetaLabel, { color: surface.textMuted }]}>{label}</Text>
                      <Text style={[styles.billMetaValue, { color: surface.textPrimary }]} numberOfLines={2}>
                        {value}
                      </Text>
                    </View>
                  ))}
                </View>
                {!!selectedOrder.payment_id && (
                  <Text style={[styles.billStoreAddr, { color: surface.textMuted }]}>
                    Payment Ref: {selectedOrder.payment_id}
                  </Text>
                )}

                <View style={[styles.divider, { backgroundColor: surface.border }]} />

                {/* items table */}
                <View style={[styles.billTableHead, { backgroundColor: surface.surface2 }]}>
                  <Text style={[styles.billTableHeadCell, { color: surface.textMuted, flex: 1 }]}>ITEM</Text>
                  <Text style={[styles.billTableHeadCell, { color: surface.textMuted }]}>QTY</Text>
                  <Text style={[styles.billTableHeadCell, { color: surface.textMuted }]}>RATE</Text>
                  <Text style={[styles.billTableHeadCell, { color: surface.textMuted }]}>AMOUNT</Text>
                </View>
                {selectedOrder.items.map((item) => (
                  <View key={item.id} style={styles.billItemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.invoiceItem, { color: surface.textPrimary }]} numberOfLines={2}>
                        {item.product_name_snapshot}
                      </Text>
                      <Text style={[styles.billUnit, { color: surface.textMuted }]}>{item.unit_label_snapshot}</Text>
                    </View>
                    <Text style={[styles.billCellNum, { color: surface.textPrimary }]}>{item.qty}</Text>
                    <Text style={[styles.billCellNum, { color: surface.textPrimary }]}>
                      {formatPaise(item.unit_price_paise)}
                    </Text>
                    <Text style={[styles.billCellNum, { color: surface.textPrimary, fontWeight: '800' }]}>
                      {formatPaise(item.line_total_paise)}
                    </Text>
                  </View>
                ))}
                {selectedOrder.items.length === 0 && (
                  <Text style={[styles.billUnit, { color: surface.textMuted, paddingVertical: 8 }]}>
                    Item details were not saved for this older order.
                  </Text>
                )}

                <View style={[styles.divider, { backgroundColor: surface.border }]} />

                {/* totals */}
                <View style={styles.invoiceRow}>
                  <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>Subtotal</Text>
                  <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                    {formatPaise(selectedOrder.subtotal_paise)}
                  </Text>
                </View>
                <View style={styles.invoiceRow}>
                  <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>Delivery Fee</Text>
                  <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                    {selectedOrder.delivery_fee_paise === 0 ? 'FREE' : formatPaise(selectedOrder.delivery_fee_paise)}
                  </Text>
                </View>
                {selectedOrder.handling_fee_paise > 0 ? (
                  <View style={styles.invoiceRow}>
                    <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>Handling Fee</Text>
                    <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                      {formatPaise(selectedOrder.handling_fee_paise)}
                    </Text>
                  </View>
                ) : null}
                {selectedOrder.discount_paise > 0 ? (
                  <View style={styles.invoiceRow}>
                    <Text style={[styles.invoiceLabel, { color: BRAND_COLORS.electricGreen }]}>Promo Discount</Text>
                    <Text style={[styles.invoiceVal, { color: BRAND_COLORS.electricGreen }]}>
                      -{formatPaise(selectedOrder.discount_paise)}
                    </Text>
                  </View>
                ) : null}
                {selectedOrder.tax_paise > 0 ? (
                  <View style={styles.invoiceRow}>
                    <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>Tax (GST)</Text>
                    <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                      {formatPaise(selectedOrder.tax_paise)}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.billUnit, { color: surface.textMuted }]}>
                    A line-wise GST breakup arrives in Phase 2 — GST is currently included in prices.
                  </Text>
                )}
                <View style={[styles.billGrandRow, { borderTopColor: surface.border }]}>
                  <Text style={[styles.grandLabel, { color: surface.textPrimary }]}>GRAND TOTAL</Text>
                  <Text style={[styles.grandVal, { color: surface.textPrimary }]}>
                    {formatPaise(selectedOrder.total_paise)}
                  </Text>
                </View>

                <View style={[styles.divider, { backgroundColor: surface.border }]} />

                {/* bill-to */}
                <View style={styles.billBlock}>
                  <Text style={[styles.billMetaLabel, { color: surface.textMuted }]}>BILLED TO</Text>
                  <Text style={[styles.billStoreName, { color: surface.textPrimary }]}>
                    {billCustomer.name ?? 'Customer'}
                  </Text>
                  <Text style={[styles.billStoreAddr, { color: surface.textMuted }]}>
                    {billCustomer.phone ?? 'phone missing'}
                  </Text>
                </View>

                <Text style={[styles.billFootnote, { color: surface.textMuted, borderTopColor: surface.border }]}>
                  Computer-generated invoice — signature not required.{'\n'}
                  Support: Zaff-It app · Orders & Support.
                </Text>
              </View>

              {/* share as PDF (native share-sheet / web print window) */}
              <PrimaryButton
                label="Share bill PDF"
                onPress={() => void shareInvoicePdf()}
                accessibilityLabel={`Share PDF invoice for ${selectedOrder.order_number}`}
              />

              {!!billErr && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: '#FFF7F7', borderColor: surface.border },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="warning-outline" size={16} color={STATUS_COLORS.errorBright} />
                    <Text style={{ flex: 1, color: surface.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
                      {billErr}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    <Pressable
                      onPress={() => void shareInvoicePdf()}
                      accessibilityRole="button"
                      accessibilityLabel="Retry invoice share"
                      style={{
                        flex: 1,
                        alignItems: 'center',
                        paddingVertical: 9,
                        borderRadius: RADII.full,
                        backgroundColor: 'rgba(255,199,3,0.16)',
                        borderWidth: 1,
                        borderColor: BRAND_COLORS.goldenYellow,
                      }}
                    >
                      <Text style={{ color: surface.textPrimary, fontSize: 12.5, fontWeight: '800' }}>
                        Retry
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setBillErr(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss invoice share error"
                      style={{
                        flex: 1,
                        alignItems: 'center',
                        paddingVertical: 9,
                        borderRadius: RADII.full,
                        borderWidth: 1,
                        borderColor: surface.border,
                      }}
                    >
                      <Text style={{ color: surface.textMuted, fontSize: 12.5, fontWeight: '700' }}>
                        Okay
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {canCancelOrder(selectedOrder.status) ? (
                <PrimaryButton
                  label="Cancel Order"
                  onPress={() => triggerOrderLifecycle(selectedOrder, 'cancel')}
                  loading={lifecycleBusy}
                  variant="danger"
                  icon="close-circle-outline"
                  mode="light"
                />
              ) : null}

              {canRequestRefund(selectedOrder.status) ? (
                <PrimaryButton
                  label="Request Refund"
                  onPress={() =>
                    triggerOrderLifecycle(selectedOrder, 'request_refund')
                  }
                  loading={lifecycleBusy}
                  variant="outline"
                  icon="refresh-circle-outline"
                  mode="light"
                />
              ) : null}
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>

      {/* Support Ticket Creation Modal */}
      <Modal
        visible={supportModalOpen}
        animationType="slide"
        onRequestClose={() => setSupportModalOpen(false)}
      >
        <SafeAreaView
          style={[styles.safe, { backgroundColor: surface.background }]}
          edges={['top', 'bottom', 'left', 'right']}
        >
          <View style={[styles.header, { borderBottomColor: surface.border }]}>
            <View style={styles.headerRow}>
              <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
                Create Support Ticket
              </Text>
              <Pressable
                onPress={() => setSupportModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close support ticket modal"
                style={[styles.iconBtn, { borderColor: surface.border }]}
              >
                <Ionicons name="close" size={22} color={surface.textPrimary} />
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                Issue Category
              </Text>
              <View style={styles.chipWrap}>
                {TICKET_CATEGORIES.map((cat) => {
                  const selected = ticketCategory === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setTicketCategory(cat.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: selected
                            ? BRAND_COLORS.goldenYellow
                            : surface.surface2,
                          borderColor: selected
                            ? BRAND_COLORS.goldenYellowPressed
                            : surface.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          {
                            color: selected
                              ? BRAND_COLORS.charcoalBlack
                              : surface.textPrimary,
                          },
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                value={ticketSubject}
                onChangeText={setTicketSubject}
                placeholder="Subject (e.g. Missing item in ZAF-MK-1001)"
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={ticketDescription}
                onChangeText={setTicketDescription}
                placeholder="Describe what happened so our Makrana team can help quickly..."
                placeholderTextColor={surface.textMuted}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                style={[
                  styles.textArea,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
            </View>

            <PrimaryButton
              label="Submit Support Ticket"
              onPress={handleCreateSupportTicket}
              loading={submittingTicket}
              variant="success"
              icon="send-outline"
              mode="light"
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Return Request Modal */}
      <Modal
        visible={returnModalOpen}
        animationType="slide"
        onRequestClose={() => setReturnModalOpen(false)}
      >
        <SafeAreaView
          style={[styles.safe, { backgroundColor: surface.background }]}
          edges={['top', 'bottom', 'left', 'right']}
        >
          <View style={[styles.header, { borderBottomColor: surface.border }]}>
            <View style={styles.headerRow}>
              <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
                Return Request
              </Text>
              <Pressable
                onPress={() => setReturnModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close return modal"
                style={[styles.iconBtn, { borderColor: surface.border }]}
              >
                <Ionicons name="close" size={22} color={surface.textPrimary} />
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                {returnOrder?.order_number ?? ''} • {formatPaise(returnOrder?.total_paise ?? 0)}
              </Text>
              <Text style={[styles.storeName, { color: surface.textMuted }]}>
                You can request a return within 48 hours of delivery. The merchant or admin decides; approved refunds are settled with the store.
              </Text>

              <View style={[styles.divider, { backgroundColor: surface.border }]} />

              <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                Reason
              </Text>
              <View style={styles.chipWrap}>
                {RETURN_REASONS.map((r) => {
                  const selected = returnReason === r.id;
                  return (
                    <Pressable
                      key={r.id}
                      onPress={() => setReturnReason(r.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: selected
                            ? BRAND_COLORS.goldenYellow
                            : surface.surface2,
                          borderColor: selected
                            ? BRAND_COLORS.goldenYellowPressed
                            : surface.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          {
                            color: selected
                              ? BRAND_COLORS.charcoalBlack
                              : surface.textPrimary,
                          },
                        ]}
                      >
                        {r.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                value={returnDesc}
                onChangeText={setReturnDesc}
                placeholder="Add details (optional) — what went wrong?"
                placeholderTextColor={surface.textMuted}
                multiline
                maxLength={500}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                    marginTop: SPACING.md,
                  },
                ]}
              />

              {returnError !== null ? (
                <Text
                  style={{
                    color: STATUS_COLORS.error,
                    fontSize: TYPOGRAPHY.bodySm.fontSize,
                    marginTop: SPACING.sm,
                    fontWeight: '600',
                  }}
                >
                  {returnError}
                </Text>
              ) : null}

              <Pressable
                onPress={handleRequestReturn}
                disabled={submittingReturn}
                accessibilityRole="button"
                accessibilityLabel="Submit return request"
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    borderColor: BRAND_COLORS.goldenYellowPressed,
                    marginTop: SPACING.md,
                    opacity: submittingReturn ? 0.6 : 1,
                  },
                ]}
              >
                <Ionicons name="return-down-back" size={16} color={BRAND_COLORS.charcoalBlack} />
                <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.charcoalBlack }]}>
                  {submittingReturn ? 'Sending…' : 'Send return request'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  iconBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportTopBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  supportTopText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.charcoalBlack,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  noticeBanner: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  card: {
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: SPACING.sm,
  },
  orderTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  orderTitleWrap: {
    flex: 1,
  },
  orderNum: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  storeName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  statusPillText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
  },
  orderMeta: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  secondaryBtnText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: SPACING.xs,
  },
  invoiceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  invoiceItem: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  invoiceLabel: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  billBand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    margin: SPACING.md,
    marginBottom: 0,
  },
  billBandTitle: { fontSize: 16, fontWeight: '900', letterSpacing: 1.5, color: BRAND_COLORS.charcoalBlack },
  billBandSub: { fontSize: 9.5, fontWeight: '700', letterSpacing: 0.6, color: '#5C4A00' },
  billBlock: { paddingHorizontal: SPACING.md, paddingTop: SPACING.sm },
  billStoreName: { fontSize: 14.5, fontWeight: '800' },
  billStoreAddr: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  billMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  billMetaCell: { width: '47%' },
  billMetaLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  billMetaValue: { fontSize: 11.5, fontWeight: '700', marginTop: 2 },
  billTableHead: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    marginHorizontal: SPACING.md,
    borderRadius: RADII.sm,
  },
  billTableHeadCell: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8, width: 62, textAlign: 'right' },
  billItemRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: SPACING.md, paddingVertical: 7, gap: 8 },
  billUnit: { fontSize: 10, marginTop: 1 },
  billCellNum: { fontSize: 12, width: 62, textAlign: 'right' },
  billGrandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderTopWidth: 2,
  },
  billFootnote: {
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 15,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    paddingTop: 10,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  invoiceVal: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
  },
  grandLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  grandVal: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
  },
  sectionLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  catChip: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catChipText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  input: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  textArea: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
});
