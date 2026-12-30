/**
 * The basket pill's rules, tested as rules.
 *
 * The brief asks for a test per visibility rule — empty basket, unavailable items,
 * offline, navigation, rapid cart changes — and for the pill never to promise a
 * checkout the basket cannot deliver. Every one of those is a decision over plain
 * data, so they are asserted here without mounting a navigator: a component test
 * can only prove that *a* pill is or is not on screen in *one* configuration, and
 * the bugs worth preventing live in the combinations (a modal opening while the
 * keyboard closes and the last item is removed).
 *
 * Three modules are covered:
 *
 *   - `cartPillRules`   — may the pill exist, and what may it claim?
 *   - `cartValidity`    — can this basket be checked out at all?
 *   - `cartQuote`/`pillCopy` — what exactly does it say, and is the number real?
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const SRC = join(import.meta.dirname, '..', 'src');

/** Bundle one module of pure TypeScript so the test can import it. */
async function loadModule(
  relativePath: string,
  name: string,
): Promise<Record<string, (...args: never[]) => unknown>> {
  const tmp = mkdtempSync(join(tmpdir(), `pill-${name}-`));
  const outfile = join(tmp, `${name}.mjs`);
  await build({
    entryPoints: [join(SRC, relativePath)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  /* The bundle is plain ESM; the cast names the shape the tests use without
     reaching for `any` (which the lint gate rejects). */
  return (await import(outfile)) as Record<string, (...args: never[]) => unknown>;
}

const rules = await loadModule('core/cart/visibility/cartPillRules.ts', 'rules');
const validity = await loadModule('core/cart/validity/cartValidity.ts', 'validity');
const quote = await loadModule('core/cart/quote/cartQuote.ts', 'quote');
const copy = await loadModule('core/cart/pill/pillCopy.ts', 'copy');

/* ─────────────────────────── visibility ─────────────────────────── */

const shown = { routeName: undefined, keyboardOpen: false, overlayCount: 0, purchasableItems: 3 };
const decide = (overrides: Record<string, unknown>) =>
  rules.resolveCartPillVisibility({ ...shown, ...overrides });

test('a basket with something buyable is visible on a browsing screen', () => {
  assert.deepEqual(decide({}), { visible: true, reason: 'shown' });
});

test('an empty basket never shows the pill, whatever the screen is doing', () => {
  assert.deepEqual(decide({ purchasableItems: 0 }), { visible: false, reason: 'empty' });
  // Empty wins over every other reason — there is nothing to summarise.
  assert.deepEqual(decide({ purchasableItems: 0, keyboardOpen: true, overlayCount: 2 }), {
    visible: false,
    reason: 'empty',
  });
});

test('every screen that owns its own bottom of the display hides the pill', () => {
  for (const routeName of [
    'CartTab',
    'Cart',
    'Checkout',
    'RazorpayCheckout',
    'Payment',
    'LoginOtp',
    'Auth',
    'SignUp',
    'OrderSuccess',
    'OrderTracking',
    'ZaffyChat',
    'ProductDetail',
  ]) {
    assert.deepEqual(decide({ routeName }), { visible: false, reason: 'route' }, routeName);
  }
});

test('the product sheet hides the pill because it carries its own add-to-cart bar', () => {
  /* The rule is by name, so the sheet cannot be shown without the CTA that makes
     the pill redundant — and two add controls for one product is how a quantity
     gets doubled. */
  assert.equal(rules.isCartPillRouteAllowed('ProductDetail'), false);
});

test('unknown and tab routes are allowed: hiding needs a reason, showing does not', () => {
  for (const routeName of [undefined, null, '', 'HomeTab', 'ExploreTab', 'StoreDetail', 'Search']) {
    assert.equal(rules.isCartPillRouteAllowed(routeName), true, String(routeName));
  }
});

test('the keyboard hides the pill, and closing it brings the pill back', () => {
  assert.deepEqual(decide({ keyboardOpen: true }), { visible: false, reason: 'keyboard' });
  assert.deepEqual(decide({ keyboardOpen: false }), { visible: true, reason: 'shown' });
});

test('a full-screen dialog hides the pill, and dismissing it restores it', () => {
  assert.deepEqual(decide({ overlayCount: 1 }), { visible: false, reason: 'overlay' });
  // Nested overlays: still hidden, and closing one of two does not reveal it.
  assert.deepEqual(decide({ overlayCount: 2 }), { visible: false, reason: 'overlay' });
  assert.deepEqual(decide({ overlayCount: 0 }), { visible: true, reason: 'shown' });
});

test('route beats keyboard beats overlay — the reason reported is the stable one', () => {
  assert.equal(
    decide({ routeName: 'Checkout', keyboardOpen: true, overlayCount: 1 }).reason,
    'route',
  );
  assert.equal(decide({ keyboardOpen: true, overlayCount: 1 }).reason, 'keyboard');
});

test('rapid cart changes end in the state the last change implies', () => {
  /* The reported bug class: add, add, remove, remove, remove faster than the
     animations settle. Every step is a pure decision, so the sequence must be
     monotonic in the direction of the basket. */
  const sequence = [1, 2, 3, 2, 1, 0].map(
    (purchasableItems) => decide({ purchasableItems }).visible,
  );
  assert.deepEqual(sequence, [true, true, true, true, true, false]);
});

test('navigation does not leak state into the decision', () => {
  /* Checkout → back to Home → Explore → ProductDetail → back. The pill must be
     gone on exactly the two screens that own the bottom of the display. */
  const journey = ['Checkout', undefined, 'ExploreTab', 'ProductDetail', undefined].map(
    (routeName) => decide({ routeName }).visible,
  );
  assert.deepEqual(journey, [false, true, true, false, true]);
});

test('what the pill may claim: offline beats ready, and a blocked basket is not ready', () => {
  assert.equal(rules.resolveCartPillMode({ offline: false, checkoutReady: true }), 'ready');
  assert.equal(rules.resolveCartPillMode({ offline: false, checkoutReady: false }), 'blocked');
  // A cached total is never a ready checkout, however valid the basket looks.
  assert.equal(rules.resolveCartPillMode({ offline: true, checkoutReady: true }), 'offline');
});

test('scrolling forward compacts the pill but never hides it', () => {
  assert.equal(rules.resolveCartPillDensity({ barHidden: true, itemCount: 4 }), 'compact');
  assert.equal(rules.resolveCartPillDensity({ barHidden: false, itemCount: 4 }), 'full');
  // An empty basket is handled by visibility, not by density.
  assert.equal(rules.resolveCartPillDensity({ barHidden: true, itemCount: 0 }), 'compact');
});

/* ──────────────────────────── validity ──────────────────────────── */

const line = (overrides: Record<string, unknown> = {}) => ({
  productId: 'p1',
  storeId: 's1',
  unitPricePaise: 5000,
  quantity: 2,
  ...overrides,
});

test('an empty basket is not checkout-ready', () => {
  const result = validity.deriveCartValidity([]);
  assert.equal(result.checkoutReady, false);
  assert.equal(result.items, 0);
  assert.equal(result.subtotalPaise, 0);
  assert.deepEqual(result.problems, []);
});

test('a plain basket is ready, priced in integer paise', () => {
  const result = validity.deriveCartValidity([line(), line({ productId: 'p2', quantity: 1 })]);
  assert.equal(result.items, 3);
  assert.equal(result.subtotalPaise, 15000);
  assert.equal(result.checkoutReady, true);
  // No server facts ⇒ nothing is verified.
  assert.equal(result.verified, false);
});

test('an item the shop cannot sell is not silently deleted — it is reported', () => {
  const result = validity.deriveCartValidity([line(), line({ productId: 'p2', inStock: false })]);
  assert.deepEqual(result.problems, ['unavailable']);
  assert.equal(result.checkoutReady, false);
  // The buyable line still counts, so the pill can say "1 Item, 1 unavailable".
  assert.equal(result.items, 2);
});

test('asking for more than the shop can sell is a problem, not a discount', () => {
  const result = validity.deriveCartValidity([line({ quantity: 9, availableToSell: 3 })]);
  assert.deepEqual(result.problems, ['over-limit']);
  assert.equal(result.items, 0);
  assert.equal(result.checkoutReady, false);
});

test('a basket below the shop minimum is visible but not checkout-ready', () => {
  const result = validity.deriveCartValidity([line({ quantity: 1 })], { minOrderPaise: 9900 });
  assert.equal(result.belowMinimum, true);
  assert.equal(result.shortfallPaise, 4900);
  assert.equal(result.checkoutReady, false);
});

test('an unknown minimum never blocks the CTA', () => {
  const result = validity.deriveCartValidity([line({ quantity: 1 })], { minOrderPaise: 0 });
  assert.equal(result.belowMinimum, false);
  assert.equal(result.checkoutReady, true);
});

test('broken lines are excluded from the total instead of priced at zero', () => {
  const result = validity.deriveCartValidity([
    line(),
    line({ productId: 'p2', quantity: 0 }),
    line({ productId: 'p3', unitPricePaise: 0 }),
    line({ productId: 'p4', quantity: 1.5 }),
  ]);
  assert.deepEqual(result.problems, ['bad-quantity', 'bad-price']);
  assert.equal(result.subtotalPaise, 10000);
  assert.equal(result.checkoutReady, false);
});

test('a basket spanning two shops is placeable — one order per shop', () => {
  const result = validity.deriveCartValidity([line(), line({ productId: 'p2', storeId: 's2' })]);
  assert.deepEqual(result.problems, []);
  assert.equal(result.subtotalPaise, 20000);
  assert.equal(result.checkoutReady, true);
  // The pill must not paint a valid multi-shop basket red: the backend places
  // one order per shop (migration 244 + placeBasketFlow).
  assert.equal(
    rules.resolveCartPillMode({ offline: false, checkoutReady: result.checkoutReady }),
    'ready',
  );
});

test('verified means the server answered for every line, and nothing less', () => {
  const fully = validity.deriveCartValidity([line({ inStock: true, availableToSell: 5 })]);
  assert.equal(fully.verified, true);

  const partly = validity.deriveCartValidity([
    line({ inStock: true, availableToSell: 5 }),
    line({ productId: 'p2' }),
  ]);
  assert.equal(partly.verified, false);
});

/* ───────────────────────────── quote ───────────────────────────── */

test('the basket signature is stable under reordering and ignores emptied lines', () => {
  const a = quote.cartSignature('s1', [
    { productId: 'p1', quantity: 2 },
    { productId: 'p2', quantity: 1 },
  ]);
  const b = quote.cartSignature('s1', [
    { productId: 'p2', quantity: 1 },
    { productId: 'p1', quantity: 2 },
  ]);
  assert.equal(a, b);
  assert.notEqual(a, quote.cartSignature('s1', [{ productId: 'p1', quantity: 3 }]));
  assert.notEqual(
    a,
    quote.cartSignature('s2', [
      { productId: 'p1', quantity: 2 },
      { productId: 'p2', quantity: 1 },
    ]),
  );
  assert.equal(quote.cartSignature('s1', []), '');
  assert.equal(quote.cartSignature(null, [{ productId: 'p1', quantity: 1 }]), '');
});

test('a quote only describes the basket it was asked about', () => {
  const signature = quote.cartSignature('s1', [{ productId: 'p1', quantity: 2 }]);
  const mapped = quote.mapCartPreviewResponse(
    { subtotal_paise: 10000, grand_total_paise: 12000, items: [] },
    { storeId: 's1', signature, syncedAt: 1 },
  );
  assert.equal(quote.quoteMatches(mapped, signature), true);
  assert.equal(
    quote.quoteMatches(mapped, quote.cartSignature('s1', [{ productId: 'p1', quantity: 3 }])),
    false,
  );
  assert.equal(quote.quoteMatches(null, signature), false);
  assert.equal(quote.quoteMatches(mapped, ''), false);
});

test('the mapping prefers the payable total and never invents a fee', () => {
  const mapped = quote.mapCartPreviewResponse(
    {
      subtotal_paise: 10000,
      delivery_fee_paise: 2000,
      handling_fee_paise: 500,
      discount_paise: 300,
      grand_total_paise: 12200,
      total_paise: 12500,
      min_order_paise: 9900,
      all_items_available: false,
      meets_min_order: true,
      items: [
        {
          product_id: 'p1',
          quantity: 2,
          unit_price_paise: 5000,
          in_stock: true,
          available_to_sell: 4,
          max_qty_per_order: 10,
        },
      ],
    },
    { storeId: 's1', signature: 'sig', syncedAt: 42 },
  );
  assert.equal(mapped.totalPaise, 12200);
  assert.equal(mapped.allItemsAvailable, false);
  assert.equal(mapped.minOrderPaise, 9900);
  assert.equal(mapped.syncedAt, 42);
  assert.equal(mapped.lines.length, 1);
  assert.equal(mapped.lines[0].availableToSell, 4);
});

test('a body with no totals falls back to the parts, not to a guess', () => {
  const mapped = quote.mapCartPreviewResponse(
    { subtotal_paise: 10000, delivery_fee_paise: 2000, handling_fee_paise: 500 },
    { storeId: 's1', signature: 'sig', syncedAt: 1 },
  );
  assert.equal(mapped.totalPaise, 12500);
  assert.equal(mapped.discountPaise, 0);
  assert.equal(mapped.minOrderPaise, null);
});

test('an unreadable body is not a quote', () => {
  assert.equal(
    quote.mapCartPreviewResponse(null, { storeId: 's', signature: 'x', syncedAt: 0 }),
    null,
  );
  assert.equal(
    quote.mapCartPreviewResponse('nope', { storeId: 's', signature: 'x', syncedAt: 0 }),
    null,
  );
  // An `[]` from a misrouted endpoint must not become a ₹0 "checked" basket.
  assert.equal(
    quote.mapCartPreviewResponse([], { storeId: 's', signature: 'x', syncedAt: 0 }),
    null,
  );
});

test('unavailable lines are counted once each, whether out of stock or over the limit', () => {
  const mapped = quote.mapCartPreviewResponse(
    {
      items: [
        { product_id: 'p1', quantity: 1, in_stock: false },
        { product_id: 'p2', quantity: 9, in_stock: true, available_to_sell: 3 },
        { product_id: 'p3', quantity: 1, in_stock: true, available_to_sell: 9 },
      ],
    },
    { storeId: 's', signature: 'x', syncedAt: 0 },
  );
  assert.equal(quote.unavailableLineCount(mapped), 2);
  assert.equal(quote.unavailableLineCount(null), 0);
});

test('the request carries the shop, the lines and an address or a point — never neither', () => {
  const withAddress = quote.buildCartPreviewRequest({
    storeId: 's1',
    items: [
      { productId: 'p1', quantity: 2 },
      { productId: 'p2', quantity: 0 },
    ],
    addressId: 'a1',
    latitude: 27.1,
    longitude: 74.7,
  });
  assert.equal(withAddress.store_id, 's1');
  assert.equal(withAddress.address_id, 'a1');
  assert.equal(withAddress.lat, undefined);
  assert.deepEqual(withAddress.items, [{ product_id: 'p1', quantity: 2 }]);

  const withPoint = quote.buildCartPreviewRequest({
    storeId: 's1',
    items: [{ productId: 'p1', quantity: 1 }],
    latitude: 27.1,
    longitude: 74.7,
  });
  assert.equal(withPoint.address_id, undefined);
  assert.equal(withPoint.lat, 27.1);
  assert.equal(withPoint.lng, 74.7);
});

/* ────────────────────────────── copy ────────────────────────────── */

const T = {
  itemsInCart: 'Items',
  itemsInCartOne: 'Item',
  navBasket: 'Basket',
  cartPillVerified: 'Prices checked',
  cartPillSyncing: 'Checking prices…',
  cartPillOffline: 'Saved basket · offline',
  cartPillUnavailable: '{n} unavailable',
  cartPillFreeDelivery: 'Free delivery unlocked',
  cartPillAddForFree: 'Add {amount} for free delivery',
  cartPillMinShort: 'Add {amount} for minimum order',
  cartPillReview: 'Tap to review basket',
  a11yOpenBasket: 'Open basket',
};

/*
 * Free delivery sits in the same slot as "prices checked", so its precedence is a
 * rule, not a coincidence: it may replace a *confirmed* price line, and nothing else.
 */
test('free delivery replaces the verified line only when the total is confirmed', () => {
  const unlocked = copy.buildPillLabels({
    copy: T,
    itemCount: 3,
    totalLabel: '₹420',
    status: 'verified',
    freeDelivery: { unlocked: true },
  });
  assert.equal(unlocked.statusLabel, 'Free delivery unlocked');
  assert.equal(unlocked.status, 'verified');

  const short = copy.buildPillLabels({
    copy: T,
    itemCount: 2,
    totalLabel: '₹180',
    status: 'verified',
    freeDelivery: { unlocked: false, remainingLabel: '₹70' },
  });
  assert.equal(short.statusLabel, 'Add ₹70 for free delivery');
});

test('offline and sold-out baskets keep saying the more urgent thing', () => {
  const offline = copy.buildPillLabels({
    copy: T,
    itemCount: 2,
    totalLabel: '₹180',
    status: 'offline',
    freeDelivery: { unlocked: true },
  });
  assert.equal(offline.statusLabel, 'Saved basket · offline');

  const blocked = copy.buildPillLabels({
    copy: T,
    itemCount: 2,
    totalLabel: '₹180',
    status: 'verified',
    unavailableCount: 2,
    freeDelivery: { unlocked: true },
  });
  assert.equal(blocked.statusLabel, '2 unavailable');
});

/*
 * `blocked` is the basket the customer has to fix — under the shop's minimum, a
 * dead line, or a shut shop. It used to print "Checking prices…": a wait message
 * for a state that will not resolve by waiting, on a pill whose dot was already
 * the warning ink. Measured on the export, a basket that never reaches
 * `verified` sat on "Checking…" indefinitely, which is the same trap.
 */
test('a blocked basket says what to do, never "checking"', () => {
  const short = copy.buildPillLabels({
    copy: T,
    itemCount: 1,
    totalLabel: '₹30',
    status: 'blocked',
    minShortfallLabel: '₹69',
  });
  assert.equal(short.statusLabel, 'Add ₹69 for minimum order');
  assert.equal(short.status, 'blocked');
  assert.notEqual(short.statusLabel, T.cartPillSyncing);

  const closed = copy.buildPillLabels({
    copy: T,
    itemCount: 2,
    totalLabel: '₹180',
    status: 'blocked',
  });
  assert.equal(closed.statusLabel, 'Tap to review basket');
  assert.equal(closed.status, 'blocked');
  assert.notEqual(closed.statusLabel, T.cartPillSyncing);
});

test('sold-out lines outrank the minimum-order shortfall', () => {
  const both = copy.buildPillLabels({
    copy: T,
    itemCount: 2,
    totalLabel: '₹60',
    status: 'blocked',
    minShortfallLabel: '₹39',
    unavailableCount: 1,
  });
  assert.equal(both.statusLabel, '1 unavailable');
});

/*
 * The disc beside the status line is a claim in colour: a green tick says "the
 * server priced this". Measured on the export, a basket whose quote was still in
 * flight showed the tick over "Checking…".
 */
test('the status disc never claims more than the status line', () => {
  assert.equal(copy.pillStatusGlyph('verified'), 'checkmark');
  assert.equal(copy.pillStatusGlyph('syncing'), 'time-outline');
  assert.equal(copy.pillStatusGlyph('offline'), 'cloud-offline-outline');
  assert.equal(copy.pillStatusGlyph('blocked'), 'alert');
  for (const status of ['syncing', 'offline', 'blocked'] as const) {
    assert.notEqual(copy.pillStatusGlyph(status), 'checkmark', `${status} must not tick`);
  }
});

test('a zone with no threshold says nothing about delivery', () => {
  const plain = copy.buildPillLabels({
    copy: T,
    itemCount: 1,
    totalLabel: '₹99',
    status: 'verified',
  });
  assert.equal(plain.statusLabel, 'Prices checked');
});

test('the count uses the singular form for exactly one unit', () => {
  assert.equal(
    copy.buildPillLabels({ copy: T, itemCount: 1, totalLabel: '₹99', status: 'verified' })
      .countLabel,
    '1 Item',
  );
  assert.equal(
    copy.buildPillLabels({ copy: T, itemCount: 2, totalLabel: '₹99', status: 'verified' })
      .countLabel,
    '2 Items',
  );
  assert.equal(
    copy.buildPillLabels({ copy: T, itemCount: 0, totalLabel: '₹0', status: 'syncing' }).countLabel,
    '0 Items',
  );
});

test('each trust state says exactly what it can vouch for', () => {
  const at = (status: string, extra: Record<string, unknown> = {}) =>
    copy.buildPillLabels({ copy: T, itemCount: 2, totalLabel: '₹250', status, ...extra });
  assert.equal(at('verified').statusLabel, 'Prices checked');
  assert.equal(at('syncing').statusLabel, 'Checking prices…');
  assert.equal(at('offline').statusLabel, 'Saved basket · offline');
});

test('an unavailable item outranks the network state — it is a fact about the basket', () => {
  const labels = copy.buildPillLabels({
    copy: T,
    itemCount: 3,
    totalLabel: '₹250',
    status: 'offline',
    unavailableCount: 2,
  });
  assert.equal(labels.status, 'blocked');
  assert.equal(labels.statusLabel, '2 unavailable');
  // The count still reports the whole basket: nothing was deleted.
  assert.equal(labels.countLabel, '3 Items');
});

test('the pill reads out as one sentence, with the money and the trust state', () => {
  const labels = copy.buildPillLabels({
    copy: T,
    itemCount: 3,
    totalLabel: '₹324',
    status: 'syncing',
  });
  assert.equal(labels.a11yLabel, '3 Items, ₹324. Checking prices…');
  assert.equal(labels.ctaLabel, 'Basket');
  assert.equal(labels.ctaA11yLabel, 'Open basket');
});

/* ─────────────────────── overlay presence ─────────────────────── */

/*
 * The count behind "a dialog is open". It is exercised here because the whole
 * point of a *counter* rather than a boolean is the nested case, and because the
 * failure is silent: an under-count leaves the pill floating over a dialog, an
 * over-count leaves it hidden until the app restarts.
 *
 * The module is a plain store plus two React hooks; only the store is called, so
 * no renderer is needed. Bundling pulls `react` in, which is how the real bundle
 * sees it too.
 */
const overlays = await loadModule('core/overlays/overlayPresence.ts', 'overlays');

test('overlay count tracks pushes and pops, including nesting', () => {
  overlays.resetOverlays();
  assert.equal(overlays.overlayCount(), 0);
  overlays.pushOverlay();
  assert.equal(overlays.overlayCount(), 1);
  overlays.pushOverlay();
  assert.equal(overlays.overlayCount(), 2);
  overlays.popOverlay();
  // One of two closed: still an overlay on screen.
  assert.equal(overlays.overlayCount(), 1);
  overlays.popOverlay();
  assert.equal(overlays.overlayCount(), 0);
});

test('the count can never go negative, so one stray unmount cannot hide the pill forever', () => {
  overlays.resetOverlays();
  overlays.popOverlay();
  overlays.popOverlay();
  assert.equal(overlays.overlayCount(), 0);
});

test('a dialog opening and closing leaves the pill visible again', () => {
  overlays.resetOverlays();
  const withDialog = () => decide({ overlayCount: overlays.overlayCount() }).visible;
  assert.equal(withDialog(), true);
  overlays.pushOverlay();
  assert.equal(withDialog(), false);
  overlays.popOverlay();
  assert.equal(withDialog(), true);
  overlays.resetOverlays();
});

/* ────────────────────── the route is the deepest route ───────────────────── */

/*
 * The bug this pins: the pill asked the parent stack what was focused, and the
 * parent stack only ever answers `CustomerTabs`. So `CartTab` was in the hidden
 * list and still never matched — the pill sat over the basket and over the
 * checkout steps inside it, permanently, once anything was in the basket.
 */

const tabsRoute = (selected: string) => ({
  name: 'CustomerTabs',
  state: { index: 0, routes: [{ name: selected }] },
});

test('the basket tab is recognised through the tab navigator, not as CustomerTabs', () => {
  assert.equal(rules.deepestFocusedRouteName(tabsRoute('CartTab')), 'CartTab');
  assert.equal(decide({ routeName: 'CartTab' }).visible, false);
});

test('shopping tabs still get the pill, because they are still shopping', () => {
  for (const tab of ['HomeTab', 'ExploreTab', 'AccountTab', 'OrdersTab']) {
    assert.equal(rules.deepestFocusedRouteName(tabsRoute(tab)), tab);
    assert.equal(decide({ routeName: tab }).visible, true, `${tab} should keep the pill`);
  }
});

test('a screen pushed over the tabs wins over the tab underneath it', () => {
  const overTabs = { name: 'RazorpayCheckout', state: undefined };
  assert.equal(rules.deepestFocusedRouteName(overTabs), 'RazorpayCheckout');
  assert.equal(decide({ routeName: 'RazorpayCheckout' }).visible, false);
});

test('a tab navigator that has not rendered yet reports its own name, and stays allowed', () => {
  // No nested state: nothing to look into, and the pill is not hidden for it.
  assert.equal(rules.deepestFocusedRouteName({ name: 'CustomerTabs' }), 'CustomerTabs');
  assert.equal(decide({ routeName: 'CustomerTabs' }).visible, true);
});

test('a self-referencing state object cannot recurse forever', () => {
  const loop: { name: string; state?: { index: number; routes: unknown[] } } = { name: 'Loop' };
  loop.state = { index: 0, routes: [loop] };
  assert.equal(typeof rules.deepestFocusedRouteName(loop), 'string');
});
