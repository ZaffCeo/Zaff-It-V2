export const WISHLIST_KEY = 'zaff.wishlist.v1';

export type WishlistMap = Record<string, boolean>;

export function parseWishlistStorage(raw: string | null): WishlistMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    const next: WishlistMap = {};
    for (const id of parsed) {
      if (typeof id === 'string' && id.length > 0) {
        next[id] = true;
      }
    }
    return next;
  } catch {
    return {};
  }
}

export function serializeWishlistMap(map: WishlistMap): string {
  return JSON.stringify(Object.keys(map).filter((id) => Boolean(map[id])));
}

export function toggleWishlistMap(map: WishlistMap, productId: string): WishlistMap {
  if (!productId) return map;
  if (map[productId]) {
    const { [productId]: _removed, ...rest } = map;
    return rest;
  }
  return { ...map, [productId]: true };
}
