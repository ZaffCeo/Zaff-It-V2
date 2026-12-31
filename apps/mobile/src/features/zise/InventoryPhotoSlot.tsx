/**
 * The photo slot as it appears in a stock row.
 *
 * A row cannot call a hook, so this wrapper exists: one hook per product, and
 * the screen only learns about finished uploads through `onUploaded`. That keeps
 * re-renders to the row that changed instead of the whole list.
 */
import { useCallback } from 'react';

import { useProductPhoto } from './useProductPhoto';
import { ProductPhotoTile } from './ProductPhotoTile';

export interface InventoryPhotoSlotProps {
  /** The `inventory` row id — the key the screen uses for session state. */
  productId: string;
  /**
   * The `store_products` row id, when the row is a real catalogue product.
   *
   * Not used by the upload itself — the attachment is made by the screen after a
   * successful confirm, because that is where the row is known. It is accepted
   * here so the caller does not have to branch, and documented so nobody "fixes"
   * the missing use into sending it as `entity_id` (see below).
   */
  storeProductId?: string | null;
  productName: string;
  size?: number;
  /** Last uploaded URL for this product, from the screen's map. */
  existingUrl?: string | null;
  onUploaded?: (productId: string, url: string | null, assetId: string) => void;
}

export function InventoryPhotoSlot({
  productId,
  // Intentionally unused: see the prop's comment.
  storeProductId: _storeProductId,
  productName,
  size = 56,
  existingUrl,
  onUploaded,
}: InventoryPhotoSlotProps) {
  const { phase, progress, failure, photo, pickAndUpload, retry } = useProductPhoto();

  const handlePress = useCallback(async () => {
    if (phase === 'error') {
      const again = await retry();
      if (again) onUploaded?.(productId, again.url, again.assetId);
      return;
    }
    const uploaded = await pickAndUpload({
      purpose: 'product_image',
      entityType: 'product',
      /*
       * Deliberately no `entity_id`. The registry's `entity_id` names the
       * *catalogue* product (`products.id`), and the guard in 097 compares it
       * against that — while this row knows only the store product and the
       * inventory id. Sending the store-product id here would either be rejected
       * as a mismatch or, worse, silently accepted if the guard were ever
       * loosened, attributing a photo to the wrong product. The attachment is
       * recorded by the RPC instead, which is the link that actually renders.
       */
      entityId: undefined,
    });
    if (uploaded) onUploaded?.(productId, uploaded.url, uploaded.assetId);
  }, [onUploaded, phase, pickAndUpload, productId, retry]);

  return (
    <ProductPhotoTile
      size={size}
      phase={phase}
      progress={progress}
      uri={photo?.url ?? existingUrl ?? null}
      failure={failure}
      tone="dark"
      onPress={handlePress}
      accessibilityLabel={
        photo?.url || existingUrl
          ? `Change photo for ${productName}`
          : `Add a photo for ${productName}`
      }
    />
  );
}
