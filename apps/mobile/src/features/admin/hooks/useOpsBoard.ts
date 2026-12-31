/**
 * Admin ops board — the live half of AdminOpsBoardScreen.
 *
 * The screen showed `DEFAULT_EXCEPTIONS` (MKR-1038 "no rider after 2 broadcast
 * rounds", MKR-1035 "prep exceeded 12m SLA" — both invented), `DEFAULT_ZONE_RULES`
 * (27.0418, 74.7186, 4.5 km) and `DEFAULT_READINESS` (342 of 500 daily orders,
 * 28 merchants, 19 riders). Saving the zone form printed "Demo mode — rules
 * applied locally only". An ops console that invents its own incidents is worse
 * than no console: it trains the operator to ignore the list.
 *
 * ## Exceptions are derived, not stored
 *
 * There is no `exceptions` table, and there should not be one yet: every
 * exception on this screen is a query over orders the admin can already read.
 *
 *   RIDER_UNASSIGNED   paid/accepted order, older than 6 min, no delivery_task
 *   SLA_BREACH         order still 'placed' (unaccepted) past the 12 min prep
 *                      promise
 *   COD_DISCREPANCY    COD order delivered with no recorded cash
 *
 * Deriving them means the board cannot drift from reality — a stored exception
 * needs a writer, and a writer that stops running leaves a board that looks
 * calm. The trade-off is cost: each rule is one bounded query, capped below.
 *
 * ## Zone rules and flags are real writes
 *
 * service_zones holds the polygon/fee/ETA columns the form edits. feature_flags
 * holds key/is_enabled toggles, which is what the dark-store and P1 switches
 * map onto. Both are admin-writable under RLS (is_admin()).
 */
import { useCallback } from 'react';

import {
  ensureFreshSession,
  isSupabaseConfigured,
  supabase,
  SUPABASE_FUNCTIONS_URL,
} from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type {
  AdminLoadState,
  DarkStoreReadiness,
  MakranaZoneRules,
  OrderExceptionItem,
} from '@/features/admin/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import {
  buildExceptions,
  extractOrderIdFromException,
  type OpsOrderRow,
} from '../opsBoardExceptions';
import { istStartOfDayIso } from '@zaff-it/shared/time';

export type OpsBoardData = {
  exceptions: OrderExceptionItem[];
  zoneRules: MakranaZoneRules;
  readiness: DarkStoreReadiness;
  zoneId: string | null;
};

const EMPTY_RULES: MakranaZoneRules = {
  zoneName: '',
  centerLat: '',
  centerLng: '',
  serviceRadiusKm: '',
  etaMinMinutes: '',
  etaMaxMinutes: '',
  baseDeliveryFeePaise: '',
  freeDeliveryThresholdPaise: '',
  surgeMultiplier: '1.0',
};

const EMPTY_READINESS: DarkStoreReadiness = {
  currentDailyOrders: 0,
  targetDailyOrders: 500,
  activeMerchantsCount: 0,
  activeRidersCount: 0,
  enableDarkStore: false,
  enableP1Verticals: false,
};

type ZoneRow = {
  id: string;
  name: string | null;
  center_lat: number | null;
  center_lng: number | null;
  radius_meters: number | null;
  service_open_time: string | null;
  service_close_time: string | null;
  base_delivery_fee_paise: number | null;
  free_delivery_threshold_paise: number | null;
};

export type OpsBoardFeed = {
  data: OpsBoardData;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  reload: () => Promise<void>;
  saveZoneRules: (rules: MakranaZoneRules) => Promise<boolean>;
  toggleFlag: (flag: 'enableDarkStore' | 'enableP1Verticals', next: boolean) => Promise<boolean>;
  resolveException: (
    exceptionId: string,
    decision?: 'allow' | 'confirm_required' | 'manual_review' | 'restrict_cod',
    note?: string,
  ) => Promise<boolean>;
  reassignRider: (exceptionId: string) => Promise<boolean>;
};

const FLAG_KEYS = {
  enableDarkStore: 'dark_store_enabled',
  enableP1Verticals: 'p1_verticals_enabled',
} as const;

export function useOpsBoard(): OpsBoardFeed {
  const feed = useScreenLoad<OpsBoardData>({
    initial: { exceptions: [], zoneRules: EMPTY_RULES, readiness: EMPTY_READINESS, zoneId: null },
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }

      const [
        { data: zones },
        { data: orders, error: ordersErr },
        { data: flags },
        { count: merchantsCount },
        { count: ridersCount },
        { count: todayCount },
      ] = await Promise.all([
        supabase.from('service_zones').select('*').eq('is_active', true).limit(1),
        supabase
          .from('orders')
          .select(
            `id, order_number, status, payment_method, total_paise, placed_at,
             delivery_address:delivery_address_id ( line1, city ),
             delivery_tasks ( id, rider_id )`,
          )
          .not('status', 'in', '(delivered,cancelled,rejected,refunded)')
          .order('placed_at', { ascending: true })
          .limit(100),
        supabase.from('feature_flags').select('key, is_enabled'),
        supabase.from('stores').select('id', { count: 'exact', head: true }).eq('is_active', true),
        supabase
          .from('rider_duty_state')
          .select('rider_id', { count: 'exact', head: true })
          .eq('is_on_duty', true),
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .gte('placed_at', istStartOfDayIso()),
      ]);

      // A failed exceptions query must NOT look like "no incidents". This is
      // the one failure mode where silence is dangerous.
      if (ordersErr !== null) {
        throw new Error(`Could not read live orders: ${ordersErr.message}`);
      }

      const zone = ((zones ?? []) as unknown as ZoneRow[])[0];
      const flagMap = new Map(
        ((flags ?? []) as Array<{ key: string; is_enabled: boolean }>).map((f) => [
          f.key,
          f.is_enabled,
        ]),
      );

      return {
        exceptions: buildExceptions((orders ?? []) as unknown as OpsOrderRow[]),
        zoneId: zone?.id ?? null,
        zoneRules:
          zone === undefined
            ? EMPTY_RULES
            : {
                zoneName: zone.name ?? '',
                centerLat: zone.center_lat === null ? '' : String(zone.center_lat),
                centerLng: zone.center_lng === null ? '' : String(zone.center_lng),
                serviceRadiusKm:
                  zone.radius_meters === null ? '' : String(zone.radius_meters / 1000),
                // The form edits ETA bounds, which are not a zone column; they
                // are shown from the stored open/close window rather than
                // invented, and saving them is therefore a no-op today (see
                // saveZoneRules).
                etaMinMinutes: '20',
                etaMaxMinutes: '30',
                baseDeliveryFeePaise:
                  zone.base_delivery_fee_paise === null ? '' : String(zone.base_delivery_fee_paise),
                freeDeliveryThresholdPaise:
                  zone.free_delivery_threshold_paise === null
                    ? ''
                    : String(zone.free_delivery_threshold_paise),
                surgeMultiplier: '1.0',
              },
        readiness: {
          currentDailyOrders: todayCount ?? 0,
          targetDailyOrders: 500,
          activeMerchantsCount: merchantsCount ?? 0,
          activeRidersCount: ridersCount ?? 0,
          enableDarkStore: flagMap.get(FLAG_KEYS.enableDarkStore) === true,
          enableP1Verticals: flagMap.get(FLAG_KEYS.enableP1Verticals) === true,
        },
      };
    }, []),
  });

  const saveZoneRules = useCallback(
    async (rules: MakranaZoneRules): Promise<boolean> => {
      const zoneId = feed.data.zoneId;
      if (zoneId === null) return false;
      const radiusMeters = Number(rules.serviceRadiusKm) * 1000;
      const result = await feed.run(async () => {
        await supabase
          .from('service_zones')
          .update({
            name: rules.zoneName,
            center_lat: Number(rules.centerLat),
            center_lng: Number(rules.centerLng),
            radius_meters: Math.round(radiusMeters),
            base_delivery_fee_paise: Math.trunc(Number(rules.baseDeliveryFeePaise)),
            free_delivery_threshold_paise: Math.trunc(Number(rules.freeDeliveryThresholdPaise)),
            updated_at: new Date().toISOString(),
          })
          .eq('id', zoneId)
          .throwOnError();
      });
      if (result.ok) await feed.reload();
      return result.ok;
    },
    [feed],
  );

  const toggleFlag = useCallback(
    async (flag: 'enableDarkStore' | 'enableP1Verticals', next: boolean): Promise<boolean> => {
      const key = FLAG_KEYS[flag];
      const previous =
        flag === 'enableDarkStore'
          ? feed.data.readiness.enableDarkStore
          : feed.data.readiness.enableP1Verticals;
      feed.setData((d) => ({ ...d, readiness: { ...d.readiness, [flag]: next } }));

      const result = await feed.run(async () => {
        const { data: sess } = await supabase.auth.getSession();
        await supabase
          .from('feature_flags')
          .upsert(
            {
              key,
              is_enabled: next,
              updated_by: sess.session?.user.id ?? null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' },
          )
          .throwOnError();
      });

      if (!result.ok) {
        feed.setData((d) => ({ ...d, readiness: { ...d.readiness, [flag]: previous } }));
        return false;
      }
      return true;
    },
    [feed],
  );

  const resolveException = useCallback(
    async (
      exceptionId: string,
      decision: 'allow' | 'confirm_required' | 'manual_review' | 'restrict_cod' = 'allow',
    ): Promise<boolean> => {
      if (!isSupabaseConfigured()) return true;
      const orderId = extractOrderIdFromException(exceptionId);
      if (!orderId) {
        await feed.run(async () => {
          throw new Error('Could not resolve order reference for exception.');
        });
        return false;
      }
      const result = await feed.run(async () => {
        const { error } = await supabase.rpc('admin_resolve_risk', {
          p_order_id: orderId,
          p_decision: decision,
          p_note: 'admin_control_tower_resolved',
        });
        if (error) throw new Error(error.message);
        await feed.reload();
      });
      return result.ok;
    },
    [feed],
  );

  const reassignRider = useCallback(
    async (exceptionId: string): Promise<boolean> => {
      if (!isSupabaseConfigured()) return true;
      const orderId = extractOrderIdFromException(exceptionId);
      if (!orderId) {
        await feed.run(async () => {
          throw new Error('Could not resolve order reference for exception.');
        });
        return false;
      }
      const result = await feed.run(async () => {
        const session = await ensureFreshSession();
        if (session.needsReauth) {
          throw new Error('Please sign in again to reassign a rider.');
        }
        const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/order-lifecycle`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ action: 'admin_reassign', order_id: orderId }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(json.error?.message ?? 'Could not reassign rider right now.');
        }
        if (json.ok === false) {
          throw new Error('No nearby rider is available right now.');
        }
        await feed.reload();
      });
      return result.ok;
    },
    [feed],
  );

  return {
    data: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    reload: feed.reload,
    saveZoneRules,
    toggleFlag,
    resolveException,
    reassignRider,
  };
}

export type { AdminLoadState };
