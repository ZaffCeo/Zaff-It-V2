/**
 * `useHeldRoles` — ask the database which personas this person may use.
 *
 * ## The bug this closes
 *
 * `user_roles` has been the real answer to "what may this user do" since
 * migration 001 (`UNIQUE (user_id, role)`, one row per granted role). The app
 * never read it. It read `user.app_metadata.role` instead — a single JWT claim
 * that **nothing in this repository ever writes**: no SQL, no edge function, no
 * seed. So a merchant approved by an admin got their row, got their store, and
 * the app kept calling them a customer forever.
 *
 * The visible symptom was the seller door: `SellerApp` gates on
 * `role === 'merchant'`, and that value could not occur. The deeper problem is
 * that the app had one role where the schema has many, which is exactly what
 * "a shop owner can also be a customer" needs.
 *
 * ## Why `my_roles()` and not a table read
 *
 * `my_roles()` is `SECURITY DEFINER`, revoked from `anon`, granted to
 * `authenticated` only, and returns the caller's own active roles. A direct
 * `select` on `user_roles` from the client would need a SELECT policy wide
 * enough to leak other people's roles, so it would be a step backwards in a
 * database that has been carefully fenced (see migration 008).
 *
 * ## When it runs
 *
 * - on mount (cold start with a restored session)
 * - whenever `userId` changes (sign-in, sign-out, account switch)
 *
 * Not on every navigation: roles change when an admin acts, which is rare, and
 * the persona is re-validated on the next launch. `refresh()` is exported for
 * the one screen that must not wait — the persona switcher, right after a
 * merchant registration completes.
 */
import { log } from '../../core/logging/logger.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { useAppStore, type UserRole } from '@/store/useAppStore';

const VALID: ReadonlySet<string> = new Set(['customer', 'merchant', 'rider', 'admin']);

/**
 * `my_roles()` returns `[{ role, granted_at }, …]` (jsonb_agg of
 * jsonb_build_object('role', …)). Tolerate both the array and a null/error.
 */
const parseRoles = (data: unknown): UserRole[] => {
  if (!Array.isArray(data)) return [];
  const out: UserRole[] = [];
  for (const row of data) {
    const raw = typeof row === 'string' ? row : (row as { role?: unknown } | null)?.role;
    if (typeof raw === 'string' && VALID.has(raw) && !out.includes(raw as UserRole)) {
      out.push(raw as UserRole);
    }
  }
  /*
   * Being signed in is the customer role: no policy in this database asks for
   * `has_role('customer')`, and 31 key off `auth.uid()` instead. So a signed-in
   * person always has the customer persona, even with an empty `user_roles`
   * row — which is the normal state of every customer account.
   */
  if (!out.includes('customer')) out.unshift('customer');
  return out;
};

export interface HeldRoles {
  /** Re-ask the database now. Safe to call concurrently. */
  refresh: () => Promise<void>;
  loading: boolean;
}

export function useHeldRoles(): HeldRoles {
  const userId = useAppStore((s) => s.userId);
  const setRoles = useAppStore((s) => s.setRoles);
  /*
   * Two pieces of the same fact, on purpose.
   *
   * `loadingRef` is the re-entrancy guard and must be synchronous: two calls in
   * the same tick both see the updated ref, whereas two `setLoading(true)` calls
   * would not commit in time to stop the second request. `loading` is the state
   * the caller renders, because reading a ref during render is exactly what the
   * compiler's `refs` rule forbids — the render is memoised and the ref is not.
   */
  const loadingRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchRoles = useCallback(
    async (forUser: string | null) => {
      if (loadingRef.current) return;
      if (forUser === null) {
        /* Signed out: no personas, no stale list. */
        setRoles([]);
        return;
      }
      loadingRef.current = true;
      setLoading(true);
      try {
        const { data, error } = await withTimeout(supabase.rpc('my_roles')).catch(() => ({
          data: null,
          error: new Error('timeout'),
        }));
        if (!mountedRef.current) return;
        /*
         * An RPC *error* must not be read as "no roles" silently — that is the
         * mistake migration 078 records for the rate limiter. Here it is
         * recoverable (the persona falls back to customer, which is safe
         * because every merchant screen is RLS-gated anyway), but it is worth a
         * line in the log rather than a mystery.
         */
        if (error) {
          log.warn('[persona] my_roles failed:', error.message);
          return;
        }
        setRoles(parseRoles(data));
      } catch (e) {
        if (mountedRef.current) {
          log.warn('[persona] my_roles threw:', e instanceof Error ? e.message : String(e));
        }
      } finally {
        loadingRef.current = false;
        if (mountedRef.current) setLoading(false);
      }
    },
    [setRoles],
  );

  useEffect(() => {
    void fetchRoles(userId);
  }, [userId, fetchRoles]);

  return {
    loading,
    refresh: useCallback(() => fetchRoles(useAppStore.getState().userId), [fetchRoles]),
  };
}

export default useHeldRoles;
