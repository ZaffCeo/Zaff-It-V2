/**
 * Customer-facing side of the Shield appeal flow.
 *
 * ## Why this exists
 *
 * `shield_reviews` and `file_appeal` were built into the database in migration
 * 086 and proven end to end: a restricted customer files an appeal, an admin
 * clears it, and COD comes back. The whole loop was invisible to the customer
 * because no screen ever called it — so a restricted customer saw "Cash on
 * Delivery is unavailable" with no path out except guessing that support
 * existed.
 *
 * This hook is that path. It is deliberately small: read the verdict, file the
 * appeal, report what happened. It never decides whether a customer *deserves*
 * COD back — that is `resolve_review`, which is admin-only in the database.
 *
 * ## What it will not do
 *
 * It does not surface a risk score or a signal list. `my_cod_status` returns a
 * plain-language `explanation` written server-side precisely so the app cannot
 * leak detection internals: telling a customer "you scored 42 because of
 * unverified_unreachable" would hand a fraudster a tuning dial and humiliate an
 * honest customer who simply missed a call.
 */
import { useCallback, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export interface CodStatus {
  codAvailable: boolean;
  /** Server-authored, customer-safe prose. Never a score. */
  explanation: string;
  activeCodOrders: number;
  maxCodOrders: number;
  restrictedUntil: string | null;
  openAppeals: number;
  /** From `shield_config`; used to decide whether to mention confirmation. */
  highValueThresholdPaise: number | null;
}

export interface AppealResult {
  ok: boolean;
  message: string;
  /** True when an identical open appeal already existed. */
  deduplicated: boolean;
}

const DEFAULT_STATUS: CodStatus = {
  codAvailable: true,
  explanation: 'Cash on Delivery is available.',
  activeCodOrders: 0,
  maxCodOrders: 2,
  restrictedUntil: null,
  openAppeals: 0,
  highValueThresholdPaise: null,
};

export function useShieldCodStatus(): {
  status: CodStatus | null;
  loading: boolean;
  refresh: () => Promise<void>;
  fileAppeal: (orderId: string | null, message: string) => Promise<AppealResult>;
} {
  const t = getTranslation(useAppStore((st) => st.language));
  const [status, setStatus] = useState<CodStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.access_token) return;
      const { data, error } = await withTimeout(supabase.rpc('my_cod_status')).catch(() => ({
        data: null,
        error: new Error('timeout'),
      }));
      if (error || !data) {
        /*
         * A failed probe leaves `status` null rather than pretending COD is fine.
         * The checkout screen treats null as "no opinion yet" and keeps COD
         * selectable; `create_checkout_order` is the authority either way, and it
         * refuses at the point of ordering.
         */
        return;
      }
      const raw = data as {
        cod_available?: boolean;
        explanation?: string;
        active_cod_orders?: number;
        max_cod_orders?: number;
        restricted_until?: string | null;
        open_appeals?: number;
        high_value_threshold_paise?: number;
      };
      setStatus({
        codAvailable: raw.cod_available !== false,
        explanation: raw.explanation ?? DEFAULT_STATUS.explanation,
        activeCodOrders: raw.active_cod_orders ?? 0,
        maxCodOrders: raw.max_cod_orders ?? 2,
        restrictedUntil: raw.restricted_until ?? null,
        openAppeals: raw.open_appeals ?? 0,
        highValueThresholdPaise: raw.high_value_threshold_paise ?? null,
      });
    } catch {
      /* Network failure: leave the previous verdict in place. */
    } finally {
      setLoading(false);
    }
  }, []);

  const fileAppeal = useCallback(
    async (orderId: string | null, message: string): Promise<AppealResult> => {
      if (!isSupabaseConfigured()) {
        return { ok: false, message: t.ccaNoBackend, deduplicated: false };
      }
      if (message.trim().length < 10) {
        return { ok: false, message: t.ccaMessageTooShort, deduplicated: false };
      }

      try {
        const { data, error } = await supabase.rpc('file_appeal', {
          p_order_id: orderId,
          p_message: message.trim(),
        });

        if (error) {
          /*
           * The database raises for a foreign order id and for a too-short
           * message. Its wording is already written for a person, so it is
           * passed through rather than replaced with a generic failure.
           */
          return { ok: false, message: error.message, deduplicated: false };
        }

        const raw = (data ?? {}) as {
          ok?: boolean;
          deduplicated?: boolean;
          message?: string;
          review_id?: string;
        };

        await refresh();

        return {
          ok: raw.ok !== false,
          message: raw.message ?? (raw.deduplicated ? t.ccaAppealDuplicate : t.ccaAppealReceived),
          deduplicated: raw.deduplicated === true,
        };
      } catch {
        return { ok: false, message: t.ccaSendFailed, deduplicated: false };
      }
    },
    [refresh, t],
  );

  return { status, loading, refresh, fileAppeal };
}

export default useShieldCodStatus;
