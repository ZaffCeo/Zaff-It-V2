import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { formatPaise } from '@zaff-it/shared/money';

type KhataSummary = {
  bound: boolean;
  today_orders: number;
  today_revenue_paise: number;
  today_commission_paise: number;
  pending_paise: number;
  settled_paise: number;
  lifetime_orders: number;
};

/** "Today ledger" — live merchant day summary backed by merchant_khata_summary(). */
export const MerchantKhataCard: React.FC = () => {
  const t = getTranslation(useAppStore((st) => st.language));
  const [khata, setKhata] = useState<KhataSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setRefreshing(true);
    try {
      const { data, error } = await withTimeout(supabase.rpc('merchant_khata_summary')).catch(
        () => ({ data: null, error: new Error('timeout') }),
      );
      if (!error && data) setKhata(data as KhataSummary);
    } catch {
      // non-fatal: card hides itself
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!khata || !khata.bound) return null;

  return (
    <Pressable
      onPress={load}
      disabled={refreshing}
      accessibilityState={{ disabled: refreshing }}
      accessibilityRole="button"
      accessibilityLabel={t.mKhRefreshA11y}
      style={styles.card}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Ionicons name="book-outline" size={16} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.title}>{t.mKhTodayLedger}</Text>
        </View>
        <View style={styles.livePill}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{refreshing ? 'SYNC…' : 'LIVE'}</Text>
        </View>
      </View>

      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{khata.today_orders}</Text>
          <Text style={styles.statLabel}>orders today</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{formatPaise(khata.today_revenue_paise)}</Text>
          <Text style={styles.statLabel}>earnings today</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: SURFACE_DARK.brandOnDark }]}>
            {formatPaise(khata.pending_paise)}
          </Text>
          <Text style={styles.statLabel}>payout pending</Text>
        </View>
      </View>

      <View style={styles.footRow}>
        <Text style={styles.footText}>
          Settled: {formatPaise(khata.settled_paise)} · Lifetime orders: {khata.lifetime_orders}
        </Text>
        <Ionicons name="refresh" size={13} color={SURFACE_DARK.textMuted} />
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: SURFACE_DARK.surface2,
    borderColor: SURFACE_DARK.border,
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(16,185,129,0.14)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
  },
  liveText: {
    color: BRAND_COLORS.electricGreenLight,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statRow: { flexDirection: 'row', gap: SPACING.sm },
  stat: { flex: 1, gap: 2 },
  statValue: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
  },
  footRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
  },
  footText: {
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontVariant: ['tabular-nums'],
  },
});
