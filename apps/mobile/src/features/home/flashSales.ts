import type { CatalogueProduct } from '@zaff-it/shared/types';

export interface FlashSaleWindow {
  id: string;
  title: string;
  discount_percent: number;
  store_product_ids: string[];
  starts_at: string;
  ends_at: string;
}

export interface FlashSaleItem {
  windowId: string;
  windowTitle: string;
  discountPercent: number;
  endsAt: string;
  product: CatalogueProduct;
}

export function parseFlashSaleWindows(raw: unknown): FlashSaleWindow[] {
  if (!Array.isArray(raw)) return [];
  const out: FlashSaleWindow[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id : '';
    const title = typeof r.title === 'string' ? r.title.trim() : '';
    const discountPercent = Math.trunc(Number(r.discount_percent ?? 0));
    const storeProductIds = Array.isArray(r.store_product_ids)
      ? r.store_product_ids.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [];
    if (!id || !title || discountPercent <= 0 || storeProductIds.length === 0) continue;
    out.push({
      id,
      title,
      discount_percent: discountPercent,
      store_product_ids: storeProductIds,
      starts_at: typeof r.starts_at === 'string' ? r.starts_at : '',
      ends_at: typeof r.ends_at === 'string' ? r.ends_at : '',
    });
  }
  return out;
}

export function collectFlashStoreProductIds(windows: readonly FlashSaleWindow[]): string[] {
  const seen = new Set<string>();
  for (const w of windows) {
    for (const spId of w.store_product_ids) seen.add(spId);
  }
  return [...seen];
}

export function matchFlashSaleProducts(
  windows: readonly FlashSaleWindow[],
  products: readonly CatalogueProduct[],
  storeProductToProductId?: ReadonlyMap<string, string>,
): FlashSaleItem[] {
  if (windows.length === 0 || products.length === 0) return [];
  const byProductId = new Map<string, CatalogueProduct>();
  for (const product of products) {
    if (product.available_to_sell > 0 && !byProductId.has(product.product_id)) {
      byProductId.set(product.product_id, product);
    }
  }

  const matched = new Map<string, FlashSaleItem>();
  for (const win of windows) {
    for (const spId of win.store_product_ids) {
      const targetProductId = storeProductToProductId?.get(spId) ?? spId;
      const product = byProductId.get(targetProductId);
      if (!product) continue;
      const existing = matched.get(product.product_id);
      if (!existing || win.discount_percent > existing.discountPercent) {
        matched.set(product.product_id, {
          windowId: win.id,
          windowTitle: win.title,
          discountPercent: win.discount_percent,
          endsAt: win.ends_at,
          product,
        });
      }
    }
  }
  return [...matched.values()].slice(0, 10);
}
