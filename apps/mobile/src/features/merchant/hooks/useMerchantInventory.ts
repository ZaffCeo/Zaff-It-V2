/**
 * Merchant inventory — the live half of MerchantInventoryScreen.
 *
 * The screen rendered `DEFAULT_PRODUCTS`: eight shelves' worth of real-looking
 * SKUs (Amul Taaza 500ml at ₹27, Aashirvaad Atta 5kg at ₹245, expiry dates,
 * barcodes) under a "Demo data — live inventory sync is coming" banner. A shop
 * owner could tap the +/− stepper, watch the number change, and believe it.
 * Nothing was ever saved, and because `inventory` was never read, the numbers
 * shown were not even the shop's own.
 *
 * ## What "stock" actually means here
 *
 * Three numbers, and confusing them is how shops oversell:
 *
 *   on_hand_qty       physical units in the shop
 *   reserved_qty      units promised to orders not yet picked up
 *   available_to_sell on_hand − reserved (a generated column)
 *
 * The screen shows on-hand and reserved. Stepping stock changes on_hand only.
 * The server clamps nothing: `handleStepStock` already refuses to go below
 * reserved, and the RPC-level helpers (reserve_inventory / release_inventory)
 * own the reserved side so a checkout can never be silently oversold.
 *
 * ## Audit trail
 *
 * Every adjustment writes an `inventory_movements` row with the delta, the
 * resulting on-hand, the actor and a reason. A shop that says "the app ate my
 * stock" needs a ledger, not an apology — and a ledger is also what makes the
 * async difference between two devices reconcilable.
 */
import { useCallback } from 'react';

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type { StoreProductItem } from '@/features/merchant/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { mediaPublicUrl } from '@/features/zise/photoUrls';

type InventoryRow = {
  id: string;
  on_hand_qty: number | null;
  reserved_qty: number | null;
  low_stock_threshold: number | null;
  store_product_id: string;
  store_products: {
    id: string;
    product_id: string | null;
    primary_image_asset_id?: string | null;
    mrp_paise: number | null;
    selling_price_paise: number | null;
    is_available: boolean | null;
    products: {
      name: string | null;
      sku: string | null;
      unit_label: string | null;
    } | null;
  } | null;
};

function mapRow(row: InventoryRow): StoreProductItem | null {
  const sp = row.store_products;
  if (sp === null) return null;
  return {
    // The *inventory* id, not the store_product id: stock moves address the
    // inventory row, and mixing the two was how the first version of this hook
    // would have written to the wrong table.
    id: row.id,
    storeProductId: sp.id,
    productId: sp.product_id ?? null,
    imageAssetId: sp.primary_image_asset_id ?? null,
    sku: sp.products?.sku ?? '—',
    name: sp.products?.name ?? 'Unnamed product',
    unitLabel: sp.products?.unit_label ?? '',
    pricePaise: Math.trunc(sp.selling_price_paise ?? sp.mrp_paise ?? 0),
    on_hand: Math.trunc(row.on_hand_qty ?? 0),
    reserved: Math.trunc(row.reserved_qty ?? 0),
    lowStockThreshold: Math.trunc(row.low_stock_threshold ?? 5),
  };
}

export type InventoryFeed = {
  products: StoreProductItem[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  reload: () => Promise<void>;
  adjustStock: (inventoryId: string, nextOnHand: number) => Promise<boolean>;
  /**
   * Persist an uploaded photo against a store product.
   *
   * Returns false (and leaves `actionError` set) when the database refused it —
   * the RPC's own error codes are precise on purpose: `ASSET_NOT_READY`,
   * `ASSET_NOT_STORE_OWNERS`, `NOT_STORE_OWNER`. The screen shows that message
   * rather than a generic failure, because "the photo saved but is not on the
   * card" is a support call nobody can answer.
   */
  attachPhoto: (storeProductId: string, assetId: string) => Promise<boolean>;
  detachPhoto: (storeProductId: string) => Promise<boolean>;
};

export function useMerchantInventory(): InventoryFeed {
  const feed = useScreenLoad<StoreProductItem[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      // The inventory read policy is PUBLIC for active stores (customers need
      // availability), so RLS does NOT scope this list to the shop — unlike
      // orders. Resolve the signed-in merchant's own stores and filter to
      // them explicitly, or the Stock screen lists every shop's items
      // (row 19 of the 2026-12-22 scan).
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) throw new Error(OFFLINE_MESSAGE);
      const { data: merchantRows } = await supabase
        .from('merchants')
        .select('id')
        .eq('owner_user_id', uid)
        .throwOnError();
      const merchantIds = ((merchantRows ?? []) as { id: string }[]).map((m) => m.id);
      if (merchantIds.length === 0) return [];
      const { data: storeRows } = await supabase
        .from('stores')
        .select('id')
        .in('merchant_id', merchantIds)
        .throwOnError();
      const storeIds = ((storeRows ?? []) as { id: string }[]).map((s) => s.id);
      if (storeIds.length === 0) return [];

      const { data } = await supabase
        .from('inventory')
        .select(
          `
          id,
          on_hand_qty,
          reserved_qty,
          low_stock_threshold,
          store_product_id,
          store_products (
            id,
            product_id,
            primary_image_asset_id,
            mrp_paise,
            selling_price_paise,
            is_available,
            products ( name, sku, unit_label )
          )
        `,
        )
        .in('store_id', storeIds)
        .order('updated_at', { ascending: false })
        .limit(200)
        .throwOnError();

      const rows = ((data ?? []) as unknown as InventoryRow[])
        .map(mapRow)
        .filter((p): p is StoreProductItem => p !== null);

      /*
       * Photo pointers come from the view, not from a URL column: the view filters
       * on `status = 'ready'`, so a purged photo simply has no row here and the
       * card falls back to bundled pack art. One extra query for at most 200 ids,
       * and only the ids that actually have a photo are asked for.
       */
      const withPhoto = rows.filter((r) => r.imageAssetId !== null && r.imageAssetId !== undefined);
      if (withPhoto.length > 0) {
        const { data: photos } = await supabase
          .from('store_product_photos')
          .select('store_product_id, asset_id, object_key')
          .in(
            'store_product_id',
            withPhoto.map((r) => r.storeProductId as string),
          );

        const byStoreProduct = new Map<string, { assetId: string; objectKey: string }>();
        for (const p of (photos ?? []) as {
          store_product_id: string;
          asset_id: string;
          object_key: string;
        }[]) {
          byStoreProduct.set(p.store_product_id, { assetId: p.asset_id, objectKey: p.object_key });
        }
        for (const row of rows) {
          const photo = row.storeProductId ? byStoreProduct.get(row.storeProductId) : undefined;
          if (photo) row.imageUrl = mediaPublicUrl(photo.objectKey);
        }
      }

      return rows;
    }, []),
  });

  const attachPhoto = useCallback(
    async (storeProductId: string, assetId: string): Promise<boolean> => {
      const result = await feed.run(async () => {
        const { error } = await supabase.rpc('attach_store_product_photo', {
          p_store_product_id: storeProductId,
          p_asset_id: assetId,
        });
        if (error) throw new Error(error.message);
      });
      if (result.ok) await feed.reload();
      return result.ok;
    },
    [feed],
  );

  const detachPhoto = useCallback(
    async (storeProductId: string): Promise<boolean> => {
      const result = await feed.run(async () => {
        const { error } = await supabase.rpc('detach_store_product_photo', {
          p_store_product_id: storeProductId,
        });
        if (error) throw new Error(error.message);
      });
      if (result.ok) await feed.reload();
      return result.ok;
    },
    [feed],
  );

  const adjustStock = useCallback(
    async (inventoryId: string, nextOnHand: number): Promise<boolean> => {
      const target = Math.max(0, Math.trunc(nextOnHand));
      let previous: StoreProductItem | undefined;

      feed.setData((rows) => {
        previous = rows.find((r) => r.id === inventoryId);
        return rows.map((r) => (r.id === inventoryId ? { ...r, on_hand: target } : r));
      });

      const row = previous;
      if (row === undefined) {
        // Nothing to adjust: the row disappeared between render and tap (another
        // device deleted it). Refreshing is the honest response, not a write.
        await feed.reload();
        return false;
      }

      const result = await feed.run(async () => {
        const { data: sess } = await supabase.auth.getSession();
        const actorId = sess.session?.user.id ?? null;
        const delta = target - row.on_hand;

        const { data: updated } = await supabase
          .from('inventory')
          .update({ on_hand_qty: target, updated_at: new Date().toISOString() })
          .eq('id', inventoryId)
          .select('store_product_id')
          .throwOnError();

        // The ledger row is written after the update. If it fails the stock is
        // still correct, so it must not undo the adjustment — but it must be
        // visible, because an unlogged adjustment is what makes "the app ate my
        // stock" unanswerable.
        const storeProductId = (updated?.[0] as { store_product_id?: string } | undefined)
          ?.store_product_id;
        const { error: moveErr } = await supabase.from('inventory_movements').insert({
          inventory_id: inventoryId,
          store_product_id: storeProductId ?? null,
          movement_type: 'adjustment',
          qty_delta: delta,
          on_hand_after: target,
          reserved_after: row.reserved,
          reason: 'merchant_manual_adjustment',
          actor_id: actorId,
        });
        if (moveErr) {
          throw new Error(`Stock saved, but the ledger entry failed: ${moveErr.message}`);
        }
      });

      if (!result.ok) {
        if (previous) {
          const restore = previous;
          feed.setData((rows) => rows.map((r) => (r.id === inventoryId ? restore : r)));
        }
        return false;
      }
      return true;
    },
    [feed],
  );

  return {
    products: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    reload: feed.reload,
    adjustStock,
    attachPhoto,
    detachPhoto,
  };
}
