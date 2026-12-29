/**
 * One basket, whoever the shop is.
 *
 * The old rule was mechanical: `addToCart` refused an item from a second shop and
 * returned `switchedStore`, five screens opened a "Replace Basket?" dialog, and
 * the cart printed the shop's name at the top. Every one of those is a sentence a
 * customer should never be shown — they are shopping a marketplace, not a row of
 * shops.
 *
 * What can be tested without a browser: the store has no lock, the dialogs are
 * gone, the copy is gone, and the only place shops still exist — the split that
 * turns a basket into per-shop packs — groups correctly and deterministically.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { groupCartByStore } from '../src/features/cart/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src');
const read = (path: string): string => readFileSync(join(SRC, path), 'utf8');

const line = (storeId: string, productId: string, unitPricePaise: number, quantity = 1) => ({
  productId,
  storeId,
  storeName: `store-${storeId}`,
  name: productId,
  unitLabel: '1 pc',
  unitPricePaise,
  mrpPaise: unitPricePaise,
  quantity,
  imageUrl: null,
});

test('addToCart has no single-store lock and no switch flag', () => {
  const store = read('store/useAppStore.ts');
  const action = store.slice(store.indexOf('addToCart: (incoming) => {'));
  const body = action.slice(0, action.indexOf('removeCartItems') + 1 || undefined);
  assert.ok(!body.includes('switchedStore'), 'addToCart still answers with a switch flag');
  assert.ok(
    !/cartStoreId\s*!==\s*safeItem\.storeId/.test(body),
    'addToCart still refuses an item from a second shop',
  );
  assert.ok(body.includes('cartItems: nextItems'), 'addToCart no longer writes the basket');
});

test('the replace-basket question does not exist anywhere', () => {
  assert.ok(
    !existsSync(join(SRC, 'screens/customer/home/ReplaceBasketModal.tsx')),
    'ReplaceBasketModal is back',
  );
  assert.ok(
    !existsSync(join(SRC, 'features/cart/components/BasketReplaceDialog.tsx')),
    'BasketReplaceDialog is back',
  );
  for (const locale of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const dictionary = read(`i18n/locales/${locale}.ts`);
    assert.ok(
      !/homeReplaceBasket|pdReplace|Replace basket|Replace Basket/i.test(dictionary),
      `${locale} still carries replace-basket copy`,
    );
  }
});

test('the basket screen prints no shop name', () => {
  const screen = read('screens/customer/cart/CartCheckoutScreen.tsx');
  assert.ok(
    !/cartStoreName/.test(screen),
    'the cart screen reads cartStoreName again — the shop name is back on screen',
  );
  assert.ok(screen.includes('t.cartDeliveryPromise'), 'the cart lost its single delivery promise');
  assert.ok(
    screen.includes('formatPaise(payableTotalPaise)'),
    'the place-order button no longer carries the amount',
  );
});

test('a basket groups back into per-shop packs, in the order added', () => {
  const groups = groupCartByStore([
    line('a', 'atta', 4500),
    line('b', 'milk', 6600),
    line('a', 'dal', 12000, 2),
  ]);
  assert.deepEqual(
    groups.map((g) => g.storeId),
    ['a', 'b'],
  );
  assert.deepEqual(
    groups.map((g) => g.items.length),
    [2, 1],
  );
  assert.equal(groups[0].subtotalPaise, 4500 + 24000);
  assert.equal(groups[1].subtotalPaise, 6600);
});

test('one shop in the basket is one pack, not a special case', () => {
  const groups = groupCartByStore([line('a', 'atta', 4500), line('a', 'dal', 12000)]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].subtotalPaise, 16500);
});

test('an empty basket has no packs', () => {
  assert.deepEqual(groupCartByStore([]), []);
});

test('a seller product keeps its seller store from card to cart to checkout', () => {
  const HOUSE = 'c8c61c83-c84b-4522-a6e4-ddd8361b0137';
  const SELLER = '13000000-0000-4000-8000-000000000002';

  /* The card hands the cart the catalogue row's own store_id and store_name. */
  const home = read('screens/customer/home/CustomerHomeScreen.tsx');
  const addItem = home.slice(home.indexOf('const handleAddItem'));
  const addBody = addItem.slice(0, addItem.indexOf('const toggleWishlist'));
  assert.ok(addBody.includes('storeId: item.store_id'), 'the cart line lost the card store id');
  assert.ok(
    addBody.includes('storeName: item.store_name'),
    'the cart line lost the card store name',
  );

  /* The cart groups by that id and the checkout places each pack with its own store. */
  const cart = read('screens/customer/cart/CartCheckoutScreen.tsx');
  assert.ok(cart.includes('storeId: group.storeId'), 'checkout no longer places the pack store');
  assert.ok(cart.includes('p_store_id: cartStoreId'), 'preview no longer quotes the cart store');
  assert.ok(cart.includes('store_id: cartStoreId'), 'preview payload lost the cart store id');

  /* Pure split: seller alone is one pack; seller + house is two packs, each its own store. */
  const single = groupCartByStore([line(SELLER, 'abaya', 149000)]);
  assert.deepEqual(
    single.map((g) => g.storeId),
    [SELLER],
  );
  const split = groupCartByStore([line(SELLER, 'abaya', 149000), line(HOUSE, 'atta', 4500)]);
  assert.deepEqual(
    split.map((g) => g.storeId),
    [SELLER, HOUSE],
  );
});
