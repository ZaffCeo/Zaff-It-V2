/**
 * "Rate what you got" — the write side of `public.reviews`.
 *
 * The policy in migration 182 is the authority: it will refuse a review whose
 * order is not the caller's, is not `delivered`, or does not contain that
 * store_product. This hook never re-implements those rules; it only carries the
 * draft to the database and reports what came back.
 *
 * Upsert, not insert: a customer who already rated one line and comes back for
 * the second must not lose the first, and re-rating the same line corrects it
 * instead of failing on `unique (order_id, store_product_id)`.
 */
import { useCallback, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  alreadyReviewedKeys,
  draftIsEmpty,
  toInsertRows,
  type ReviewDraftState,
  type ReviewLineDraft,
} from './reviewDraft';

export type RateTarget = {
  id: string;
  order_number: string;
  lines: ReviewLineDraft[];
} | null;

export type ItemReviewState = {
  order: RateTarget;
  modalOpen: boolean;
  draft: ReviewDraftState;
  reviewed: Set<string>;
  submitting: boolean;
  /** True once at least one row was written for this order in this session. */
  saved: boolean;
  error: string | null;
  openFor: (order: NonNullable<RateTarget>) => void;
  close: () => void;
  setRating: (storeProductId: string, rating: number) => void;
  setNote: (storeProductId: string, note: string) => void;
  submit: () => Promise<void>;
};

const EMPTY_DRAFT: ReviewDraftState = { ratings: {}, notes: {} };

export function useItemReviews(): ItemReviewState {
  const [order, setOrder] = useState<RateTarget>(null);
  const [draft, setDraft] = useState<ReviewDraftState>(EMPTY_DRAFT);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openFor = useCallback((target: NonNullable<RateTarget>) => {
    setOrder(target);
    setDraft(EMPTY_DRAFT);
    setError(null);
    setSaved(false);

    /* Existing reviews for this order: the form shows them as done rather than
     * letting the customer write a second opinion the database would replace. */
    if (!isSupabaseConfigured() || target.lines.length === 0) {
      setReviewed(new Set());
      return;
    }
    void supabase
      .from('reviews')
      .select('store_product_id')
      .eq('order_id', target.id)
      .then(({ data, error: readError }) => {
        if (readError) {
          setReviewed(new Set());
          return;
        }
        const ids = ((data ?? []) as Array<{ store_product_id?: string | null }>)
          .map((row) => row.store_product_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0);
        setReviewed(alreadyReviewedKeys(ids));
      });
  }, []);

  const close = useCallback(() => {
    setOrder(null);
    setError(null);
    setSubmitting(false);
  }, []);

  const setRating = useCallback((storeProductId: string, rating: number) => {
    setDraft((current) => ({
      ...current,
      ratings: { ...current.ratings, [storeProductId]: rating },
    }));
  }, []);

  const setNote = useCallback((storeProductId: string, note: string) => {
    setDraft((current) => ({ ...current, notes: { ...current.notes, [storeProductId]: note } }));
  }, []);

  const submit = useCallback(async () => {
    if (!order || submitting) return;
    if (draftIsEmpty(draft)) {
      setError('empty');
      return;
    }
    if (!isSupabaseConfigured()) {
      setError('offline');
      return;
    }

    setSubmitting(true);
    setError(null);
    /*
     * `finally`, not a `setSubmitting(false)` after each await. The reviews write
     * can reject (offline, DNS, a thrown fetch); the un-wrapped shape skipped the
     * idle write and left the Submit button spinning for the rest of the sheet.
     * A rejection lands on the existing `offline` copy — the request never
     * completed, which is exactly what that code says.
     */
    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData?.user?.id ?? null;
      if (!userId) {
        setError('signin');
        return;
      }

      const rows = toInsertRows(order.id, userId, order.lines, draft);
      if (rows.length === 0) {
        setError('empty');
        return;
      }

      const { error: writeError } = await supabase
        .from('reviews')
        .upsert(rows, { onConflict: 'order_id,store_product_id' });

      if (writeError) {
        setError(writeError.message);
        return;
      }
      setReviewed(new Set([...reviewed, ...rows.map((row) => row.store_product_id)]));
      setSaved(true);
      setDraft(EMPTY_DRAFT);
    } catch {
      setError('offline');
    } finally {
      setSubmitting(false);
    }
  }, [draft, order, reviewed, submitting]);

  return {
    order,
    modalOpen: order !== null,
    draft,
    reviewed,
    submitting,
    saved,
    error,
    openFor,
    close,
    setRating,
    setNote,
    submit,
  };
}
