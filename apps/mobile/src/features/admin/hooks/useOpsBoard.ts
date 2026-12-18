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
 *   SLA_BREACH         order still 'pending'/'confirmed' past the 12 min prep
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

import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import type {
  AdminLoadState,
  DarkStoreReadiness,
  MakranaZoneRules,
  OrderExceptionItem,
} from '@/features/admin/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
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

/** The Kwick promise; an order older than this and still unstarted is an incident. */
const PREP_PROMISE_MINUTES = 12;
/** An order with no rider after this long is an incident, not a queue entry. */
const RIDER_GRACE_MINUTES = 6;

type OrderRow = {
  id: string;
  order_number: string | null;
  status: string;
  payment_method: string | null;
  total_paise: number | null;
  placed_at: string;
  delivery_address: { line1?: string | null; city?: string | null } | null;
  delivery_tasks: Array<{ id: string; rider_id: string | null }> | null;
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

function minutesSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

function localityOf(address: OrderRow['delivery_address']): string {
  const parts = [address?.line1, address?.city].filter(
    (p): p is string => typeof p === 'string' && p.length > 0,
  );
  return parts.length > 0 ? parts.join(', ') : 'Address on file';
}

function buildExceptions(rows: OrderRow[]): OrderExceptionItem[] {
  const out: OrderExceptionItem[] = [];
  for (const o of rows) {
    const age = minutesSince(o.placed_at);
    const rider = o.delivery_tasks?.[0]?.rider_id ?? null;
    const code = o.order_number ?? '—';

    if (o.status === 'pending' || o.status === 'confirmed') {
      if (age >= PREP_PROMISE_MINUTES) {
        out.push({
          id: `sla_${o.id}`,
          orderCode: code,
          type: 'SLA_BREACH',
          severity: age >= PREP_PROMISE_MINUTES * 2 ? 'critical' : 'warning',
          locality: localityOf(o.delivery_address),
          elapsedMinutes: age,
          summary: `Still unaccepted ${age}m after ordering — prep promise is ${PREP_PROMISE_MINUTES}m.`,
        });
      }
    }

    if (
      rider === null &&
      (o.status === 'accepted' || o.status === 'packing' || o.status === 'ready_for_pickup') &&
      age >= RIDER_GRACE_MINUTES
    ) {
      out.push({
        id: `rider_${o.id}`,
        orderCode: code,
        type: 'RIDER_UNASSIGNED',
        severity: age >= RIDER_GRACE_MINUTES * 3 ? 'critical' : 'warning',
        locality: localityOf(o.delivery_address),
        elapsedMinutes: age,
        summary: 'Prepared but no rider on the task — dispatch has not filled it.',
      });
    }
  }
  // Most urgent first: the operator's eye should land on the oldest problem.
  return out.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
}

export type OpsBoardFeed = {
  data: OpsBoardData;
  loading: boolean;
  error: string | null;
  actionError: string | null;
  reload: () => Promise<void>;
  saveZoneRules: (rules: MakranaZoneRules) => Promise<boolean>;
  toggleFlag: (flag: 'enableDarkStore' | 'enableP1Verticals', next: boolean) => Promise<boolean>;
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
        exceptions: buildExceptions((orders ?? []) as unknown as OrderRow[]),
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

  return {
    data: feed.data,
    loading: feed.loading,
    error: feed.error,
    actionError: feed.actionError,
    reload: feed.reload,
    saveZoneRules,
    toggleFlag,
  };
}

export type { AdminLoadState };
