/**
 * Pins the digital bill (parchi).
 *
 * 114 lines of invoice string building were extracted verbatim from the orders
 * screen. The reason to test it now rather than just trust the move: every value
 * below comes from a customer or a merchant, and the HTML goes straight into a
 * print window. A missed escape is an injection, not a cosmetic bug.
 *
 * The plain-text bill is pinned too — it is the fallback when PDF generation
 * fails, so it is the version a customer sees on the worst day.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildInvoiceHtml,
  buildInvoiceText,
  fmtBillDate,
  type InvoiceOrder,
} from '../src/screens/customer/orders/invoiceBill.ts';

const order = (over: Partial<InvoiceOrder> = {}): InvoiceOrder => ({
  order_number: 'ZF-1001',
  store_name: 'Zaff Fresh',
  store_address: 'Godown Road, Makrana',
  payment_id: null,
  payment_method: 'cod',
  subtotal_paise: 10_000,
  delivery_fee_paise: 2_500,
  handling_fee_paise: 900,
  discount_paise: 0,
  tax_paise: 0,
  total_paise: 13_400,
  created_at: '2026-11-26T06:30:00.000Z',
  delivered_at: '2026-11-26T07:10:00.000Z',
  items: [
    {
      product_name_snapshot: 'Robusta Banana',
      unit_label_snapshot: '12 pcs',
      qty: 2,
      unit_price_paise: 5_000,
      line_total_paise: 10_000,
    },
  ],
  ...over,
});

const customer = { name: 'Aasha', phone: '+919999999999' };

test('the HTML bill escapes merchant and customer text', () => {
  const html = buildInvoiceHtml(
    order({ store_name: '<script>alert(1)</script>', order_number: '"><img onerror=x>' }),
    { name: "' OR 1=1 --", phone: null },
  );
  assert.ok(!html.includes('<script>'), 'raw script tag reached the invoice html');
  assert.ok(!html.includes('"><img'), 'an unescaped quote reached an attribute boundary');
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&#39;|&quot;/, 'quotes must be escaped');
});

test('the HTML bill escapes item names too', () => {
  const html = buildInvoiceHtml(
    order({
      items: [
        {
          product_name_snapshot: '<b>bold</b> dal',
          unit_label_snapshot: '1 kg',
          qty: 1,
          unit_price_paise: 10_000,
          line_total_paise: 10_000,
        },
      ],
    }),
    customer,
  );
  assert.ok(!html.includes('<b>bold</b>'), 'item name was not escaped');
  assert.match(html, /&lt;b&gt;bold&lt;\/b&gt;/);
});

test('money is rendered from paise, never from a float', () => {
  const html = buildInvoiceHtml(order(), customer);
  assert.match(html, /₹100\.00/, 'subtotal should be ₹100.00');
  assert.match(html, /₹25\.00/, 'delivery should be ₹25.00');
  assert.match(html, /₹134\.00/, 'grand total should be ₹134.00');
});

test('free delivery says FREE, not ₹0.00', () => {
  const html = buildInvoiceHtml(order({ delivery_fee_paise: 0 }), customer);
  assert.match(html, /FREE/);
  assert.ok(!/₹0\.00/.test(html), 'a zero delivery fee must read FREE');
});

test('conditional lines appear only when they have a value', () => {
  const bare = buildInvoiceHtml(
    order({ handling_fee_paise: 0, discount_paise: 0, store_address: null, payment_id: null }),
    customer,
  );
  assert.ok(!bare.includes('Handling Fee'), 'a zero handling fee must not print a row');
  assert.ok(!bare.includes('Promo Discount'), 'a zero discount must not print a row');

  const rich = buildInvoiceHtml(
    order({
      handling_fee_paise: 900,
      discount_paise: 1_500,
      payment_method: 'razorpay',
      payment_id: 'pay_ABC123',
    }),
    customer,
  );
  assert.match(rich, /Handling Fee/);
  assert.match(rich, /Promo Discount/);
  assert.match(rich, /-₹15\.00/, 'the discount must print negative');
  assert.match(rich, /pay_ABC123/);
});

test('the text bill carries the same numbers and no markup', () => {
  const text = buildInvoiceText(order(), customer);
  assert.match(text, /ZF-1001/);
  assert.match(text, /Robusta Banana \(12 pcs\) × 2 = ₹100\.00/);
  assert.match(text, /Subtotal: ₹100\.00/);
  assert.match(text, /GRAND TOTAL: ₹134\.00/);
  assert.ok(!text.includes('<'), 'the plain-text bill must not contain markup');
});

test('a missing customer name degrades to "Customer"', () => {
  const text = buildInvoiceText(order(), { name: null, phone: null });
  assert.match(text, /Billed To: Customer/);
});

test('the bill date is IST-pinned regardless of the machine timezone', () => {
  assert.equal(fmtBillDate('2026-11-26T06:30:00.000Z'), '26 Nov 2026 · 12:00 pm');
  // 20:30 UTC is the next day in IST — the pin must not drift.
  assert.match(fmtBillDate('2026-11-26T20:30:00.000Z'), /^27 Nov 2026/);
});

test('every label on the bill goes through the injected translator', () => {
  /*
   * The bill is shared and printed, so its labels follow the customer's language — but
   * five of them (`Invoice No`, `Order Date`, `Delivered`, `Handling Fee`,
   * `Promo Discount`) were literals in the template for months, and `Subtotal` had no
   * catalogue entry at all. A bill that says "बिल नंबर" in one row and "Handling Fee" in
   * the next reads as a machine half-finished, on the one document a customer keeps.
   *
   * The fake translator records every string it is handed, so a label that silently
   * reverts to a literal fails here rather than in a customer's PDF.
   */
  const asked: string[] = [];
  const mark = (text: string) => {
    asked.push(text);
    return `«${text}»`;
  };
  const html = buildInvoiceHtml(order({ discount_paise: 1_000 }), customer, mark);
  const text = buildInvoiceText(order({ discount_paise: 1_000 }), customer, mark);

  for (const label of [
    'Invoice No',
    'Order Date',
    'Delivered',
    'Handling Fee',
    'Promo Discount',
    'Subtotal',
  ]) {
    assert.ok(asked.includes(label), `${label} never reached the translator`);
    assert.ok(html.includes(`«${label}»`), `${label} is still a literal in the HTML bill`);
    assert.ok(text.includes(`«${label}»`), `${label} is still a literal in the text bill`);
  }
});
