/**
 * The digital bill (parchi): an HTML invoice for PDF/print and a plain-text
 * fallback for share/clipboard.
 *
 * Extracted from `OrdersAndSupportScreen`, where 114 lines of string building
 * sat in the middle of the order list. It is pure: given an order and a
 * customer, it returns a string. That means the escaping can be tested — and it
 * must be, because every interpolated value is customer- or merchant-supplied
 * and this output is written into a print window.
 *
 * The order shape below is deliberately structural: the screen's `OrderRecord`
 * satisfies it, and so does any fixture a test wants to build.
 */
// Relative, not `@/shared/...`: this module is exercised by `node --test`, which
// does not know the bundler's path alias, and a type-only import would not help
// because escHtml is called at runtime.
import { escHtml } from '../../../shared/utils/escapeHtml.ts';
const identity = (text: string) => text;
import { BRAND_COLORS } from '../../../../../../packages/shared/src/tokens.ts';
import { formatPaise } from '@zaff-it/shared/money';

/** The order fields the bill reads. Structural, so callers need not import it. */
export type InvoiceOrder = {
  order_number: string;
  store_name: string;
  store_address?: string | null;
  payment_id?: string | null;
  payment_method: 'razorpay' | 'cod';
  subtotal_paise: number;
  delivery_fee_paise: number;
  handling_fee_paise: number;
  discount_paise: number;
  tax_paise: number;
  total_paise: number;
  created_at: string;
  delivered_at: string | null;
  items: ReadonlyArray<{
    product_name_snapshot: string;
    unit_label_snapshot: string;
    qty: number;
    unit_price_paise: number;
    line_total_paise: number;
  }>;
};

export const fmtBillDate = (iso: string) => {
  const d = new Date(iso);
  // W32: IST-pinned — order history reads the same for every user/device
  return `${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })} · ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`;
};

// Invoice-slip HTML (PDF on native via expo-print; print window on web)
// Order text is customer/merchant-supplied — escape every interpolated value
// before it enters the invoice HTML.
export interface BillCustomer {
  name: string | null;
  phone: string | null;
}

export const buildInvoiceHtml = (
  o: InvoiceOrder,
  customer: BillCustomer,
  translate: (text: string) => string = identity,
) => {
  /*
   * The bill leaves the app — it is shared as a PDF and copied to the clipboard —
   * so its labels follow the customer's language. The translator is injected
   * rather than imported so this module stays pure and its unit test can run it
   * without the app's path aliases; `InvoiceModal` passes the real one.
   */
  const tr = translate;
  const rs = (paise: number) => formatPaise(paise, { fixed: true });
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
    o.tax_paise > 0 ? `<tr><td>Tax (GST)</td><td class="c">${rs(o.tax_paise)}</td></tr>` : '';
  return `<!doctype html><html><head><meta charset="utf-8" />
<style>
body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; color: #121416; margin: 24px; }
.band { background: ${BRAND_COLORS.goldenYellow}; padding: 14px 18px; border-radius: 12px; display: flex; justify-content: space-between; align-items: center; }
.band h1 { margin: 0; font-size: 18px; letter-spacing: 1px; }
.band span { font-size: 11px; color: ${BRAND_COLORS.goldInkDeep}; }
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
  <div><b>${tr('Invoice No')}</b>${escHtml(o.order_number)}</div>
  <div><b>${tr('Order Date')}</b>${fmtBillDate(o.created_at)}</div>
  <div><b>${tr('Delivered')}</b>${o.delivered_at ? fmtBillDate(o.delivered_at) : '—'}</div>
  <div><b>${tr('Payment')}</b>${o.payment_method === 'cod' ? tr('Cash on Delivery') : tr('Prepaid · Online')}${o.payment_id ? ` · ${escHtml(o.payment_id)}` : ''}</div>
  <div><b>${tr('Billed To')}</b>${escHtml(customer.name ?? tr('Customer'))}${customer.phone ? ` · ${escHtml(customer.phone)}` : ''}</div>
</div>
<table>
  <tr><th>ITEM</th><th style="text-align:right">QTY</th><th style="text-align:right">RATE</th><th style="text-align:right">AMOUNT</th></tr>
  ${itemRows}
</table>
<table class="totals">
  <tr><td>${tr('Subtotal')}</td><td class="c">${rs(o.subtotal_paise)}</td></tr>
  <tr><td>${tr('Delivery Fee')}</td><td class="c">${o.delivery_fee_paise === 0 ? tr('FREE') : rs(o.delivery_fee_paise)}</td></tr>
  ${o.handling_fee_paise > 0 ? `<tr><td>${tr('Handling Fee')}</td><td class="c">${rs(o.handling_fee_paise)}</td></tr>` : ''}
  ${o.discount_paise > 0 ? `<tr><td>${tr('Promo Discount')}</td><td class="c">-${rs(o.discount_paise)}</td></tr>` : ''}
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
export const buildInvoiceText = (
  o: InvoiceOrder,
  customer: BillCustomer,
  translate: (text: string) => string = identity,
) => {
  const tr = translate;
  const rs = (paise: number) => formatPaise(paise, { fixed: true });
  const lines: string[] = [
    tr('ZAFF-IT — TAX INVOICE (Digital Bill)'),
    `${tr('Invoice No')}: ${o.order_number}`,
    `${tr('Seller')}: ${o.store_name}${o.store_address ? `, ${o.store_address}` : ''}`,
    `${tr('Billed To')}: ${customer.name ?? tr('Customer')}${customer.phone ? ` (${customer.phone})` : ''}`,
    `${tr('Order Date')}: ${fmtBillDate(o.created_at)}`,
    o.delivered_at ? `${tr('Delivered')}: ${fmtBillDate(o.delivered_at)}` : `${tr('Delivered')}: —`,
    `${tr('Payment')}: ${o.payment_method === 'cod' ? tr('Cash on Delivery') : tr('Prepaid (online)')}${o.payment_id ? ` [${o.payment_id}]` : ''}`,
    '',
    tr('— Items —'),
  ];
  for (const it of o.items) {
    lines.push(
      `${it.product_name_snapshot} (${it.unit_label_snapshot}) × ${it.qty} = ${rs(it.line_total_paise)}`,
    );
  }
  lines.push('');
  lines.push(`${tr('Subtotal')}: ${rs(o.subtotal_paise)}`);
  lines.push(
    `${tr('Delivery Fee')}: ${o.delivery_fee_paise === 0 ? tr('FREE') : rs(o.delivery_fee_paise)}`,
  );
  if (o.handling_fee_paise > 0) lines.push(`${tr('Handling Fee')}: ${rs(o.handling_fee_paise)}`);
  if (o.discount_paise > 0) lines.push(`${tr('Promo Discount')}: -${rs(o.discount_paise)}`);
  if (o.tax_paise > 0) lines.push(`${tr('Tax (GST)')}: ${rs(o.tax_paise)}`);
  else
    lines.push(tr('Note: a line-wise GST breakup arrives in Phase 2 — GST is included in prices.'));
  lines.push(`${tr('GRAND TOTAL')}: ${rs(o.total_paise)}`);
  lines.push('');
  lines.push(tr('Computer-generated invoice — signature not required. Zaff-It app.'));
  return lines.join('\n');
};
