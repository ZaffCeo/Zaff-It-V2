import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { TranslationDictionary } from '@/i18n';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import { TABULAR } from '@zaff-it/shared/warm';

interface SnapshotData {
  money?: {
    net_cash_7d_paise?: number;
    revenue_7d_paise?: number;
    seller_payable_paise?: number;
    payouts_awaiting_approval?: number;
  };
  risk?: {
    high_profiles?: number;
    open_reviews?: number;
    cod_restricted?: number;
  };
  cod?: {
    unmatched_orders?: number;
    pending_deposits?: number;
  };
  integrity?: {
    settlement_breaks?: number;
    wallet_breaks?: number;
  };
}

interface UnmatchedCodOrder {
  order_id: string;
  order_number: string;
  total_paise: number;
  age_hours: number;
}

interface RiderCodRec {
  rider_id: string;
  orders_delivered: number;
  expected_paise: number;
  shortfall_paise: number;
}

export const AdminSnapshotCodPanel: React.FC<{ t: TranslationDictionary }> = ({ t }) => {
  const [snap, setSnap] = useState<SnapshotData | null>(null);
  const [unmatched, setUnmatched] = useState<UnmatchedCodOrder[]>([]);
  const [shortfalls, setShortfalls] = useState<RiderCodRec[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoading(true);
    try {
      const toIso = new Date().toISOString();
      const fromIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const [sRes, uRes, cRes] = await Promise.all([
        supabase.rpc('admin_ops_snapshot'),
        supabase.rpc('cod_unmatched_orders', { p_limit: 10 }),
        supabase.rpc('cod_reconciliation', { p_from: fromIso, p_to: toIso }),
      ]);
      if (!sRes.error && sRes.data) setSnap(sRes.data as SnapshotData);
      if (!uRes.error && Array.isArray(uRes.data)) setUnmatched(uRes.data as UnmatchedCodOrder[]);
      if (!cRes.error && Array.isArray(cRes.data)) {
        setShortfalls((cRes.data as RiderCodRec[]).filter((r) => Number(r.shortfall_paise) > 0));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!snap && unmatched.length === 0) return null;

  const breaks =
    Number(snap?.integrity?.settlement_breaks ?? 0) + Number(snap?.integrity?.wallet_breaks ?? 0);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{t.opsSnapshotTitle}</Text>
        <Pressable
          onPress={() => void load()}
          disabled={loading}
          accessibilityState={{ disabled: loading, busy: loading }}
          accessibilityRole="button"
          accessibilityLabel={t.retryBtn}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          style={styles.refreshBtn}
        >
          <Ionicons name="refresh" size={14} color={SURFACE_DARK.brandOnDark} />
        </Pressable>
      </View>

      <View style={styles.grid}>
        <View style={styles.cell}>
          <Text style={styles.label}>{t.opsSnapshotCash}</Text>
          <Text style={[styles.value, TABULAR]}>
            {formatPaise(Number(snap?.money?.net_cash_7d_paise ?? 0))}
          </Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>{t.opsSnapshotRevenue}</Text>
          <Text style={[styles.value, styles.gold, TABULAR]}>
            {formatPaise(Number(snap?.money?.revenue_7d_paise ?? 0))}
          </Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>{t.opsSnapshotUnmatched}</Text>
          <Text style={[styles.value, TABULAR]}>
            {Number(snap?.cod?.unmatched_orders ?? unmatched.length)}
          </Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>{t.opsSnapshotBreaks}</Text>
          <Text style={[styles.value, breaks > 0 ? styles.err : styles.ok, TABULAR]}>{breaks}</Text>
        </View>
      </View>

      {unmatched.slice(0, 3).map((u) => (
        <View key={u.order_id} style={styles.line}>
          <Text style={styles.lineText}>
            #{u.order_number} · {Math.round(Number(u.age_hours))}h
          </Text>
          <Text style={[styles.lineVal, TABULAR]}>{formatPaise(u.total_paise)}</Text>
        </View>
      ))}
      {shortfalls.slice(0, 2).map((s) => (
        <View key={s.rider_id} style={styles.line}>
          <Text style={styles.lineWarn}>
            Rider {s.rider_id.slice(0, 8)} · {s.orders_delivered} COD
          </Text>
          <Text style={[styles.lineWarn, TABULAR]}>{formatPaise(s.shortfall_paise)}</Text>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary, fontWeight: '800' },
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  cell: {
    width: '48%',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 2,
  },
  label: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  value: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary, fontWeight: '800' },
  gold: { color: SURFACE_DARK.brandOnDark },
  ok: { color: BRAND_COLORS.electricGreenLight },
  err: { color: STATUS_COLORS.errorBright },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
  },
  lineText: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textSecondary },
  lineVal: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textPrimary, fontWeight: '700' },
  lineWarn: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.warningBright, fontWeight: '700' },
});
