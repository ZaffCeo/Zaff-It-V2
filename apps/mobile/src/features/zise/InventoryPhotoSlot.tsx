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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface InventoryPhotoSlotProps {
  productId: string;
  productName: string;
  size?: number;
  /** Last uploaded URL for this product, from the screen's map. */
  existingUrl?: string | null;
  onUploaded?: (productId: string, url: string | null, assetId: string) => void;
}

export function InventoryPhotoSlot({
  productId,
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
      // A scanned-but-unsaved product has a synthetic id. The gateway stores the
      // entity as text and never joins on it, but sending an obviously fake key
      // would still be a lie in the audit trail — so only real ids are recorded.
      entityId: UUID.test(productId) ? productId : undefined,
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
      onPress={handlePress}
      accessibilityLabel={
        photo?.url || existingUrl
          ? `Change photo for ${productName}`
          : `Add a photo for ${productName}`
      }
    />
  );
}
