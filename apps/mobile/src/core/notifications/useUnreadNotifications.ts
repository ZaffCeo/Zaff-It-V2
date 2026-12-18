/**
 * The bell's number.
 *
 * ## Why this exists at all
 *
 * `NotificationCenterScreen` has been able to read notifications since round 40, and
 * nothing in the app linked to it: the screen was registered, correct, and unreachable.
 * The founder's mock (2026-12-18) put a bell in the home header, which is also the only
 * honest way to make ReUse messages visible — migration 195 writes them into
 * `public.notifications`, and this is what tells the customer there is one.
 *
 * ## Three decisions
 *
 *  * **Count, not list.** The badge needs one integer; the feed loads its own rows when it
 *    opens. A `head: true` count query transfers no rows at all.
 *  * **Refetch on event, not on a timer.** A 60-second poll on a marketplace is 1,440
 *    queries a day per phone for a number that changes twice. A realtime subscription on
 *    the customer's own rows costs one socket and is exact; when realtime is unavailable
 *    the count still loads once on mount, which is the pre-bell behaviour.
 *  * **Never throw.** A failed count leaves the badge hidden, not the screen broken: the
 *    bell is a convenience, and a header that cannot render because a badge query failed is
 *    a worse app than one whose bell has no dot.
 */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

async function fetchUnread(userId: string | null): Promise<number> {
  if (!isSupabaseConfigured() || !userId) return 0;
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null);
  if (error) return 0;
  return Math.max(0, count ?? 0);
}

export function useUnreadNotifications(): number {
  const userId = useAppStore((s) => s.userId);
  const setCount = useAppStore((s) => s.setUnreadNotificationCount);
  const [local, setLocal] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const n = await fetchUnread(userId);
      if (!alive) return;
      setLocal(n);
      setCount(n);
    })();

    /* A new row for this customer — a ReUse message, an offer, an order update — moves the
     * badge without a poll. The channel is torn down with the component that mounted it. */
    const channel =
      isSupabaseConfigured() && userId
        ? supabase
            .channel(`notifications:${userId}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'notifications',
                filter: `user_id=eq.${userId}`,
              },
              () => {
                void fetchUnread(userId).then((n) => {
                  if (!alive) return;
                  setLocal(n);
                  setCount(n);
                });
              },
            )
            .subscribe()
        : null;

    return () => {
      alive = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [setCount, userId]);

  /* `local` is this hook's own view, refreshed by the fetch and by the subscription; the
   * store copy exists so the centre screen and this badge agree without passing props. */
  return local;
}
