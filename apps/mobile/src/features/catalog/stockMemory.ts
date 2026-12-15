/**
 * What the shelf said, last time we looked.
 *
 * The detail screen refetches stock on every open. When that refetch fails — a
 * flaky train, a pinned phone, a Supabase wobble — the screen currently has one
 * honest-looking answer and one wrong one, and it picks the wrong one: it zeroes
 * the quantity, so a shop that has twelve packets tells the customer "Out of
 * Stock". The customer does not retry; they assume we are out.
 *
 * So the last *successful* answer is kept, with the time it was taken, per
 * (product, store). A failed refresh may then say "Out of Stock — last checked 12
 * minutes ago" instead of a bare, confident, wrong "Out of Stock". The age is part
 * of the value on purpose: memory without a timestamp is a lie with extra steps.
 *
 * What this is NOT: an offline catalogue. Prices, offers and the cart still come
 * from the network; nothing here lets an item be added from stale data.
 */

export interface StockMemoryEntry {
  /** Units available when we last looked. */
  qty: number;
  /** Whether the shop had it listed as available at all. */
  available: boolean;
  /** Epoch ms of that successful read. */
  at: number;
}

export type StockMemory = Record<string, StockMemoryEntry>;

/** Older than this and the memory is not offered at all — silence beats a guess. */
export const STOCK_MEMORY_TTL_MS = 45 * 60 * 1000;

/** A phone that browses a market can touch hundreds of products; keep it bounded. */
export const STOCK_MEMORY_MAX = 400;

export const stockKey = (productId: string, storeId: string): string => `${storeId}:${productId}`;

/** Drop stale entries and keep the most recently seen `STOCK_MEMORY_MAX`. */
export function pruneStockMemory(memory: StockMemory, now: number): StockMemory {
  const fresh = Object.entries(memory).filter(([, entry]) => now - entry.at < STOCK_MEMORY_TTL_MS);
  if (fresh.length <= STOCK_MEMORY_MAX) return Object.fromEntries(fresh);
  fresh.sort((a, b) => b[1].at - a[1].at);
  return Object.fromEntries(fresh.slice(0, STOCK_MEMORY_MAX));
}

/** Record a successful read. Never mutates the input. */
export function rememberStock(
  memory: StockMemory,
  key: string,
  qty: number,
  available: boolean,
  now: number,
): StockMemory {
  return pruneStockMemory(
    { ...memory, [key]: { qty: Math.max(0, Math.trunc(qty)), available, at: now } },
    now,
  );
}

/**
 * The remembered read, or null when it is missing or too old to be worth saying.
 * Returns the age too, because the caller has to show it.
 */
export function recallStock(
  memory: StockMemory,
  key: string,
  now: number,
): { entry: StockMemoryEntry; ageMinutes: number } | null {
  const entry = memory[key];
  if (!entry) return null;
  const age = now - entry.at;
  if (age < 0 || age >= STOCK_MEMORY_TTL_MS) return null;
  return { entry, ageMinutes: Math.max(0, Math.round(age / 60_000)) };
}
