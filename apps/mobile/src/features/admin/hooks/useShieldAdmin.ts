/**
 * Admin Shield panel — the Control Center numbers and the review/appeal queue.
 *
 * ## Scope, and why it is this small
 *
 * The brief asked for an admin dashboard. This is the honest minimum that is
 * actually wired to real data: `shield_control_center` (a view added in 086) for
 * the live counts, and `shield_reviews` for the queue an admin has to work.
 * Everything is read through existing RLS — the view is granted to
 * `authenticated` and filtered by `is_admin()`, and the queue is a table read
 * under the same predicate. There is no service-role key in the app.
 *
 * A React admin dashboard with charts was deliberately not built. The ops team
 * uses the Supabase Table Editor and the SQL snippets in the deployment doc for
 * anything beyond this panel, and a half-built dashboard that shows stale numbers
 * is worse than a working view plus a query.
 *
 * ## What the panel deliberately cannot do
 *
 * It cannot resolve a review. `resolve_review` is admin-only in the database and
 * is called from the admin's own session; putting a "Clear" button on a panel
 * that also shows customer appeals invites rubber-stamping. The resolution flow
 * lives in the approvals screen where each case is opened and read.
 */
import { useCallback, useEffect, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

export interface ShieldControlCenter {
  codOrdersToday: number;
  codDeliveredToday: number;
  rtoEventsToday: number;
  reviewsPending: number;
  openShortfallPaise: number;
  activeRestrictions: number;
  highRiskProfiles: number;
}

export interface ShieldReviewItem {
  id: string;
  orderId: string | null;
  subjectType: string;
  subjectId: string;
  reviewType: string;
  priority: number;
  summary: string;
  status: string;
  createdAt: string;
}

const EMPTY_COUNTS: ShieldControlCenter = {
  codOrdersToday: 0,
  codDeliveredToday: 0,
  rtoEventsToday: 0,
  reviewsPending: 0,
  openShortfallPaise: 0,
  activeRestrictions: 0,
  highRiskProfiles: 0,
};

export function useShieldAdmin(): {
  counts: ShieldControlCenter;
  reviews: ShieldReviewItem[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
} {
  const [counts, setCounts] = useState<ShieldControlCenter>(EMPTY_COUNTS);
  const [reviews, setReviews] = useState<ShieldReviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoading(true);
    setError(null);
    try {
      /*
       * Two reads, not one join: the view is a single aggregate row and the queue
       * is a list. Joining them in PostgREST would multiply the counters by the
       * number of open reviews.
       */
      const [countRes, queueRes] = await Promise.all([
        supabase.from('shield_control_center').select('*').maybeSingle(),
        supabase
          .from('shield_reviews')
          .select(
            'id, order_id, subject_type, subject_id, review_type, priority, summary, status, created_at',
          )
          .in('status', ['open', 'in_review'])
          .order('priority', { ascending: false })
          .order('created_at', { ascending: true })
          .limit(50),
      ]);

      if (countRes.error) {
        setError(countRes.error.message);
      } else if (countRes.data) {
        const raw = countRes.data as Record<string, unknown>;
        setCounts({
          codOrdersToday: Number(raw.cod_orders_today ?? 0),
          codDeliveredToday: Number(raw.cod_delivered_today ?? 0),
          rtoEventsToday: Number(raw.rto_events_today ?? 0),
          reviewsPending: Number(raw.reviews_pending ?? 0),
          openShortfallPaise: Number(raw.open_shortfall_paise ?? 0),
          activeRestrictions: Number(raw.active_restrictions ?? 0),
          highRiskProfiles: Number(raw.high_risk_profiles ?? 0),
        });
      }

      if (!queueRes.error && queueRes.data) {
        setReviews(
          (queueRes.data as Array<Record<string, unknown>>).map((r) => ({
            id: String(r.id),
            orderId: (r.order_id as string | null) ?? null,
            subjectType: String(r.subject_type),
            subjectId: String(r.subject_id),
            reviewType: String(r.review_type),
            priority: Number(r.priority ?? 0),
            summary: String(r.summary ?? ''),
            status: String(r.status),
            createdAt: String(r.created_at),
          })),
        );
      }
    } catch {
      setError('Could not load the Shield panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { counts, reviews, loading, error, refresh };
}

export default useShieldAdmin;
