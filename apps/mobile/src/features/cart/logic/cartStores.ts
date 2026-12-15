/**
 * A basket is a list of things the customer wants. It is not a list of shops.
 *
 * For years the app treated the shop as the unit of a basket — `carts.store_id`,
 * a "Replace Basket?" dialog, a header printing the shop's name — because each
 * order was one shop's pack. That is a *fulfilment* fact, and fulfilment is the
 * platform's job. This module is the only place that turns a flat basket back
 * into per-shop packs, so that nothing above it has to know shops exist.
 *
 * Order is preserved: the shop whose line was added first comes first, which is
 * what makes the split deterministic (same basket, same packs) and lets the cart
 * bill one delivery fee instead of one per pack.
 */
import type { CartItem } from '@/store/useAppStore';

export interface CartStoreGroup {
  storeId: string;
  /** Only used for the server's request; never printed in the customer UI. */
  storeName: string;
  items: CartItem[];
  subtotalPaise: number;
}

export function groupCartByStore(items: ReadonlyArray<CartItem>): CartStoreGroup[] {
  const groups = new Map<string, CartStoreGroup>();
  for (const item of items) {
    const existing = groups.get(item.storeId);
    const line = item.unitPricePaise * item.quantity;
    if (existing) {
      existing.items.push(item);
      existing.subtotalPaise += line;
      continue;
    }
    groups.set(item.storeId, {
      storeId: item.storeId,
      storeName: item.storeName,
      items: [item],
      subtotalPaise: line,
    });
  }
  return [...groups.values()];
}
