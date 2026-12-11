/**
 * Recent searches, on the device.
 *
 * ## Why AsyncStorage and not the account
 *
 * A search history is a convenience, not a profile: it has to work for a guest who
 * has not signed in, it must not need a round-trip before the suggestion panel can
 * paint, and nobody wants their grocery queries in a server table. So it lives on
 * the device, keyed by nothing, capped at eight, newest first.
 *
 * ## Failure is silent, deliberately
 *
 * Storage can be unavailable (a locked-down web build, a corrupt value). None of
 * those cases is worth telling a customer about, and none of them may break the
 * search field — a bar that throws because history could not be read is worse than
 * a bar with no history. Every call is guarded and a bad payload is treated as
 * empty.
 *
 * Extracted from `SearchBar` so the *behaviour* can change without touching the
 * capsule or the pills, and so the cap and the key are one definition each.
 */
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Storage key. Exported for the test that pins the migration-free format. */
export const SEARCH_HISTORY_KEY = '@zaff_search_history';

/** Eight is what fits the panel before "Recent" becomes a second screen. */
export const MAX_SEARCH_HISTORY = 8;

export interface SearchHistory {
  recent: string[];
  /** Records a query at the front, de-duplicated, capped. Fire and forget. */
  remember: (value: string) => void;
  /** Empties the list and the store. */
  clear: () => void;
}

function parse(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

export function useSearchHistory(): SearchHistory {
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SEARCH_HISTORY_KEY)
      .then((raw) => {
        if (alive) setRecent(parse(raw));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const remember = useCallback((value: string) => {
    const clean = value.trim();
    if (!clean) return;
    setRecent((current) => {
      const next = [clean, ...current.filter((entry) => entry !== clean)].slice(
        0,
        MAX_SEARCH_HISTORY,
      );
      AsyncStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setRecent([]);
    AsyncStorage.removeItem(SEARCH_HISTORY_KEY).catch(() => undefined);
  }, []);

  return { recent, remember, clear };
}
