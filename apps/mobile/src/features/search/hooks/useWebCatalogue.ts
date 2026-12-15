/**
 * The other half of a search: what the internet knows, when we don't.
 *
 * Called only when our own catalogue came back empty, and only after the customer
 * stops typing — a request per keystroke would be a request per keystroke on OFF's
 * servers and a flicker on our screen. The result is a *candidate*, never a product:
 * it has no price, no stock and no shop, and the screen it lands on offers one
 * action — ask us to stock it.
 *
 * Every failure path is silent on purpose. A dead lookup must look exactly like a
 * lookup that found nothing, because both mean the same thing to the customer: we
 * don't have it yet.
 */
import { useEffect, useRef, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

export interface WebCatalogueItem {
  name: string;
  brand: string | null;
  unit: string | null;
  imageUrl: string;
}

const DEBOUNCE_MS = 450;
const MIN_QUERY = 3;

export function useWebCatalogue(
  query: string,
  enabled: boolean,
): { items: WebCatalogueItem[]; checking: boolean } {
  /* The answer is stored *with the phrase it answers*. That makes "is this result
   * still current?" a comparison instead of a setState inside the effect, which is
   * both cheaper and the only way this hook stays honest while the customer keeps
   * typing. */
  const [result, setResult] = useState<{ key: string; items: WebCatalogueItem[] }>({
    key: '',
    items: [],
  });
  const seq = useRef(0);

  const phrase = query.trim();
  const usable = enabled && phrase.length >= MIN_QUERY && isSupabaseConfigured();
  const key = usable ? phrase.toLowerCase() : '';

  useEffect(() => {
    if (key.length === 0) return;
    const run = ++seq.current;
    const timer = setTimeout(() => {
      void supabase.functions
        .invoke('catalog-lookup', { body: { query: key } })
        .then(({ data }) => {
          /* A superseded lookup must not overwrite the newer answer. */
          if (run !== seq.current) return;
          const rows = (data as { items?: WebCatalogueItem[] } | null)?.items ?? [];
          setResult({
            key,
            items: rows.filter((row) => typeof row.imageUrl === 'string' && row.imageUrl),
          });
        })
        /* A failed lookup is a clean "nothing found", not an error to retry. */
        .catch(() => {
          if (run === seq.current) setResult({ key, items: [] });
        });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [key]);

  const items = result.key === key ? result.items : [];
  return { items, checking: key.length > 0 && result.key !== key };
}
