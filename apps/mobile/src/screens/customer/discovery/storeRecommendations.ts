export interface RecommendedRpcRow {
  product_id: string;
  product_name_snapshot?: string;
  unit_label?: string;
  score?: number;
  repeat_purchase?: boolean;
}

export interface StoreCatalogItemLike {
  product_id: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
}

export interface MergedRecommendedItem<T extends StoreCatalogItemLike> {
  item: T;
  repeatPurchase: boolean;
}

export function mergeRecommendedCatalogue<T extends StoreCatalogItemLike>(
  rpcRows: unknown,
  catalogRows: readonly T[],
  limit = 6,
): Array<MergedRecommendedItem<T>> {
  if (!Array.isArray(rpcRows) || catalogRows.length === 0) return [];
  const byId = new Map<string, T>();
  for (const row of catalogRows) {
    if (row.available_to_sell > 0 && !byId.has(row.product_id)) {
      byId.set(row.product_id, row);
    }
  }

  const out: Array<MergedRecommendedItem<T>> = [];
  const seen = new Set<string>();
  for (const raw of rpcRows) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as RecommendedRpcRow;
    const id = typeof rec.product_id === 'string' ? rec.product_id : '';
    if (!id || seen.has(id)) continue;
    const match = byId.get(id);
    if (!match) continue;
    seen.add(id);
    out.push({ item: match, repeatPurchase: rec.repeat_purchase === true });
    if (out.length >= limit) break;
  }
  return out;
}
