/**
 * MerchantInsightsCard — "Today at a glance" widget on the Khata dashboard.
 *
 * Wire: get_merchant_daily_insights(store_id) RPC (migration 010/011, merchant-
 * owned guard). Resolves the caller's store via merchants.owner_user_id.
 * Falls back to demo values when no real session exists (dev preview mode),
 * so the dashboard never shows an empty box.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { PressableScale } from '@/shared/ui';
import { useAppStore } from '@/store/useAppStore';
import { formatPaise } from '@zaff-it/shared/money';

type Insights = {
  today_orders: number;
  today_revenue_paise: number;
  avg_order_paise: number;
  top_products_today: { name: string; qty: number; revenue_paise: number }[];
  low_stock: { name: string; available: number }[];
  unsold_7d: { name: string }[];
  live: boolean;
};

const EMPTY_INSIGHTS: Insights = {
  today_orders: 0,
  today_revenue_paise: 0,
  avg_order_paise: 0,
  top_products_today: [],
  low_stock: [],
  unsold_7d: [],
  live: false,
};

const inr = (paise: number): string => formatPaise(paise);

export const MerchantInsightsCard: React.FC = () => {
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);
  const surface = SURFACE_DARK;
  const [insights, setInsights] = useState<Insights>(EMPTY_INSIGHTS);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) return;

      const { data: storeRow } = await supabase
        .from('stores')
        .select('id, merchants!inner(owner_user_id)')
        .eq('merchants.owner_user_id', user.id)
        .limit(1)
        .maybeSingle();

      const storeId = (storeRow as { id?: string } | null)?.id;
      if (!storeId) return;

      const { data, error } = await supabase.rpc('get_merchant_daily_insights', {
        p_store_id: storeId,
      });
      if (error || !data) return;
      setInsights({
        ...(data as Omit<Insights, 'live'>),
        live: true,
      });
    } catch {
      // Keep honest empty state on offline/network error
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
      <View style={styles.headerRow}>
        <Ionicons name="stats-chart" size={16} color={BRAND_COLORS.goldenYellowPressed} />
        <Text style={[styles.title, { color: surface.textPrimary }]}>{t.mInTodayIntel}</Text>
        <View
          style={[
            styles.liveDot,
            insights.live
              ? { backgroundColor: BRAND_COLORS.electricGreen }
              : { backgroundColor: surface.textMuted },
          ]}
        />
        <Text style={[styles.liveLabel, { color: surface.textMuted }]}>
          {insights.live ? 'LIVE' : 'TODAY'}
        </Text>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={[styles.metricValue, { color: surface.textPrimary }]}>
            {insights.today_orders}
          </Text>
          <Text style={[styles.metricLabel, { color: surface.textMuted }]}>{t.mInTodayOrders}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={[styles.metricValue, { color: BRAND_COLORS.electricGreen }]}>
            {inr(insights.today_revenue_paise)}
          </Text>
          <Text style={[styles.metricLabel, { color: surface.textMuted }]}>{t.mInTodaySales}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={[styles.metricValue, { color: surface.textPrimary }]}>
            {inr(insights.avg_order_paise)}
          </Text>
          <Text style={[styles.metricLabel, { color: surface.textMuted }]}>{t.mInAvgOrder}</Text>
        </View>
      </View>

      <PressableScale
        haptic={false}
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Hide insights detail' : 'Show insights detail'}
        accessibilityState={{ expanded }}
        style={styles.moreRow}
      >
        <Text style={[styles.moreText, { color: SURFACE_DARK.brandOnDark }]}>
          {expanded ? 'Show less' : 'See best sellers, low stock and unsold items'}
        </Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={BRAND_COLORS.goldenYellowPressed}
        />
      </PressableScale>

      {expanded && (
        <View style={styles.detailWrap}>
          <Text style={[styles.sectionLabel, { color: surface.textSecondary }]}>
            {translateTemplate('Best sellers today', language, {})}
          </Text>
          {insights.top_products_today.slice(0, 3).map((p, i) => (
            <Text key={`${p.name}-${i}`} style={[styles.line, { color: surface.textPrimary }]}>
              {i + 1}. {p.name} — {p.qty} pcs · {inr(p.revenue_paise)}
            </Text>
          ))}
          {insights.top_products_today.length === 0 && (
            <Text style={[styles.line, { color: surface.textMuted }]}>{t.mInNoSales}</Text>
          )}

          <Text style={[styles.sectionLabel, { color: surface.textSecondary }]}>
            Low stock — restock soon
          </Text>
          {insights.low_stock.slice(0, 3).map((p, i) => (
            <Text key={`${p.name}-${i}`} style={[styles.line, { color: surface.textPrimary }]}>
              {p.name} — only {p.available} left
            </Text>
          ))}
          {insights.low_stock.length === 0 && (
            <Text style={[styles.line, { color: surface.textMuted }]}>{t.mInStockHealthy}</Text>
          )}

          <Text style={[styles.sectionLabel, { color: surface.textSecondary }]}>
            {t.mInNoSales7}
          </Text>
          {insights.unsold_7d.slice(0, 3).map((p, i) => (
            <Text key={`${p.name}-${i}`} style={[styles.line, { color: surface.textPrimary }]}>
              {p.name}
            </Text>
          ))}
          {insights.unsold_7d.length === 0 && (
            <Text style={[styles.line, { color: surface.textMuted }]}>{t.mInAllMoving}</Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 14, fontWeight: '800', flex: 1 },
  liveDot: { width: 7, height: 7, borderRadius: RADII.full },
  liveLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  metricsRow: { flexDirection: 'row', marginTop: 12 },
  metric: { flex: 1, alignItems: 'flex-start', gap: 2 },
  metricValue: { fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  metricLabel: { fontSize: 11 },
  moreRow: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  moreText: { fontSize: 12, fontWeight: '700' },
  detailWrap: { marginTop: 10, gap: 3 },
  sectionLabel: { fontSize: 11, fontWeight: '800', marginTop: 8, letterSpacing: 0.3 },
  line: { fontSize: 12.5, marginTop: 3, fontVariant: ['tabular-nums'] },
});
