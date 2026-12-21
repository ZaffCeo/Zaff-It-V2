/**
 * Adding a combo to the basket — shared by the home combos rail and the food
 * screen so both do it the same way.
 *
 * A combo resolves to ONE store (that is what `resolveCombo` guarantees), so
 * every line goes in through the ordinary `addToCart` with that store's ids:
 * the cart's own "single shop" rule already covers what a combo needs, and the
 * customer can remove any line they do not want — a bundle that locks the basket
 * would be worse than no bundle.
 */
import type { ComboView } from './comboRail';
import { useAppStore } from '@/store/useAppStore';

export function addComboToCart(view: ComboView): void {
  const add = useAppStore.getState().addToCart;
  for (const item of view.items) {
    if (!item.listing) continue;
    add({
      productId: item.listing.product_id,
      storeId: item.listing.store_id,
      storeName: item.listing.store_name,
      name: item.dish.name,
      unitLabel: item.listing.unit_label,
      unitPricePaise: item.listing.selling_price_paise,
      mrpPaise: item.listing.mrp_paise,
      imageUrl: item.listing.image_url ?? item.dish.image_url,
    });
  }
}
