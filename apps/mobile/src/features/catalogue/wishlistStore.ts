import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  WISHLIST_KEY,
  parseWishlistStorage,
  serializeWishlistMap,
  toggleWishlistMap,
  type WishlistMap,
} from './wishlist';

let memoryMap: WishlistMap = {};
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const listeners = new Set<(next: WishlistMap) => void>();

function emit(next: WishlistMap): void {
  memoryMap = next;
  for (const listener of listeners) {
    listener(next);
  }
}

async function ensureHydrated(): Promise<void> {
  if (hydrated) return;
  if (!hydratePromise) {
    hydratePromise = AsyncStorage.getItem(WISHLIST_KEY)
      .then((raw) => {
        const stored = parseWishlistStorage(raw);
        /* Merge rather than overwrite any toggles made while AsyncStorage read ran. */
        hydrated = true;
        emit({ ...stored, ...memoryMap });
      })
      .catch(() => {
        hydrated = true;
      });
  }
  await hydratePromise;
}

export function toggleSharedWishlist(productId: string): void {
  const next = toggleWishlistMap(memoryMap, productId);
  emit(next);
  void AsyncStorage.setItem(WISHLIST_KEY, serializeWishlistMap(next)).catch(() => undefined);
}

export function useWishlist(): {
  wishlistIds: WishlistMap;
  toggleWishlist: (productId: string) => void;
} {
  const [wishlistIds, setWishlistIds] = useState<WishlistMap>(memoryMap);

  useEffect(() => {
    listeners.add(setWishlistIds);
    setWishlistIds(memoryMap);
    void ensureHydrated();
    return () => {
      listeners.delete(setWishlistIds);
    };
  }, []);

  const toggleWishlist = useCallback((productId: string) => {
    toggleSharedWishlist(productId);
  }, []);

  return { wishlistIds, toggleWishlist };
}
