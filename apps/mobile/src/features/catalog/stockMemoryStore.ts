/**
 * The persistence half of stock memory: one AsyncStorage key, read once per app
 * session into memory, written back on a debounce.
 *
 * Kept out of `stockMemory.ts` so that file stays pure and testable without a
 * device: the rules (TTL, cap, recall) are the part worth testing, and they do not
 * need a filesystem to be right.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { pruneStockMemory, type StockMemory } from './stockMemory';

const KEY = 'zaff-stock-memory-v1';

/** In-process copy, so a screen render does not await storage. */
let cache: StockMemory | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

export async function loadStockMemory(now = Date.now()): Promise<StockMemory> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = pruneStockMemory(raw ? (JSON.parse(raw) as StockMemory) : {}, now);
  } catch {
    /* Corrupt or unavailable storage is the same as no memory. */
    cache = {};
  }
  return cache;
}

/** Synchronous read for render paths; empty until `loadStockMemory` has run. */
export function peekStockMemory(): StockMemory {
  return cache ?? {};
}

export function writeStockMemory(next: StockMemory): void {
  cache = next;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
  }, 800);
}

/** Tests and logout. */
export function resetStockMemoryCache(): void {
  cache = null;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
}
