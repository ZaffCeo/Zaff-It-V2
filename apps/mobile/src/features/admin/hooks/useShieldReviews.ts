/**
 * Live Shield reviews — the ops half of the appeal the customer was promised.
 *
 * `file_appeal()` tells the customer "our team will review this". This is that team:
 * `shield_reviews` rows at `open`/`in_review`, oldest-and-most-urgent first, settled
 * through `resolve_review()` — which is the only path that both closes the ticket and
 * applies the consequence (lift the pause, uphold it, or change nothing).
 *
 * `resolve_review` also writes the audit log and is idempotent on an already-resolved
 * row, so a double tap is harmless; the UI still disables the row while it is in
 * flight because a second tap would also reload the list mid-action.
 */
import { useCallback, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import {
  parseShieldReviews,
  reviewChoices,
  type ReviewAction,
  type ShieldReview,
} from '@/features/admin/shieldReviews';

const QUEUE_LIMIT = 50;

export type ShieldReviewFeed = {
  reviews: ShieldReview[];
  loading: boolean;
  error: string | null;
  actionError: string | null;
  busyId: string | null;
  reload: () => Promise<void>;
  resolve: (review: ShieldReview, action: ReviewAction) => Promise<boolean>;
};

export function useShieldReviews(): ShieldReviewFeed {
  const [busyId, setBusyId] = useState<string | null>(null);

  const feed = useScreenLoad<ShieldReview[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) throw new Error(OFFLINE_MESSAGE);

      /* Customer subjects only: this screen is the COD console, and every action it
       * offers is a COD-restriction decision. Merchant and rider reviews land on
       * `subject_type` values whose consequence is not a payment method. */
      const { data, error } = await supabase
        .from('shield_reviews')
        .select('id, subject_id, order_id, review_type, priority, summary, created_at, status')
        .eq('subject_type', 'customer')
        .in('status', ['open', 'in_review'])
        .order('priority', { ascending: true })
        .order('created_at', { ascending: true })
        .limit(QUEUE_LIMIT);
      if (error) throw new Error(error.message);

      const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      if (rows.length === 0) return [];

      const ids = rows
        .map((r) => r['subject_id'])
        .filter((id): id is string => typeof id === 'string');
      const names: Record<string, string | null> = {};
      if (ids.length > 0) {
        const { data: people } = await supabase
          .from('profiles')
          .select('id, full_name, phone')
          .in('id', ids);
        for (const p of (people ?? []) as Array<{
          id: string;
          full_name: string | null;
          phone: string | null;
        }>) {
          names[p.id] = p.full_name ?? p.phone ?? null;
        }
      }

      return parseShieldReviews(rows, names);
    }, []),
  });

  const resolve = useCallback(
    async (review: ShieldReview, action: ReviewAction): Promise<boolean> => {
      /* Checked against the row's own choices, not just a type: this hook is the only
       * caller, and offering `shortfall_waived` on a COD pause would be a bug that the
       * server accepts (it validates the enum, not the fit). */
      const allowed = reviewChoices(review).some((c) => c.action === action);
      if (!allowed) return false;

      setBusyId(review.id);
      try {
        const result = await feed.run(async () => {
          const { error } = await supabase.rpc('resolve_review', {
            p_review_id: review.id,
            p_action: action,
            p_resolution: `Settled from COD Vault: ${action}`,
          });
          if (error) throw new Error(error.message);
        });
        if (result.ok) await feed.reload();
        return result.ok;
      } finally {
        setBusyId(null);
      }
    },
    [feed],
  );

  return {
    reviews: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    busyId,
    reload: feed.reload,
    resolve,
  };
}
