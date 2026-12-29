import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { formatPaise } from '@zaff-it/shared/money';

type SettlementRow = {
  id: string;
  store_id: string;
  order_count: number;
  gross_paise: number;
  commission_paise: number;
  net_paise: number;
  status: 'pending' | 'settled';
  utr: string | null;
  period_start: string;
  period_end: string;
  settled_at: string | null;
  created_at: string;
};

type CommissionRule = {
  live: boolean;
  charged_from: string;
  rate_bps: number;
  cap_paise: number;
  gst_bps: number;
  stores: { store_id: string; store_name: string; rate_bps: number; plan: 'paid' | 'commission' }[];
  this_month: {
    base_paise: number;
    commission_paise: number;
    gst_paise: number;
    total_paise: number;
    orders: number;
  };
};

type SettlementSummary = {
  fee_paise: number;
  pending_unbatched_paise: number;
  pending_batched_paise: number;
  settled_total_paise: number;
  commission?: CommissionRule;
  settlements: SettlementRow[];
};

/** 500 bps = 5%, 525 = 5.25%, 0 = 0%. Never 5.0%. */
const formatRate = (bps: number): string =>
  `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2).replace(/0$/, '')}%`;

/**
 * W-Seller: settlement card — commission per order, daily 8-10AM IST payout
 * batches, UTR-tracked bank transfers. Backed by my_seller_settlements().
 *
 * The commission line is deliberately on the same card as the payout: a seller
 * should never have to hunt for what was deducted from their money. Before the
 * rate changes (seven days' notice, migration 134) the card says the new rate and
 * the date it starts — a rate change the shop only discovers in its bank account
 * is the seller-side version of drip pricing.
 */
export const MerchantSettlementCard: React.FC = () => {
  const t = getTranslation(useAppStore((st) => st.language));
  const [summary, setSummary] = useState<SettlementSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setRefreshing(true);
    try {
      const { data, error } = await withTimeout(supabase.rpc('my_seller_settlements')).catch(
        () => ({ data: null, error: new Error('timeout') }),
      );
      if (!error && data) setSummary(data as unknown as SettlementSummary);
    } catch {
      // non-fatal: card hides itself
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!summary) return null;

  const pendingTotal = summary.pending_unbatched_paise + summary.pending_batched_paise;
  const rule = summary.commission;
  const storeRate = rule ? (rule.stores[0]?.rate_bps ?? rule.rate_bps) : null;
  const month = rule?.this_month;

  return (
    <Pressable
      onPress={load}
      disabled={refreshing}
      accessibilityState={{ disabled: refreshing }}
      accessibilityRole="button"
      accessibilityLabel={t.mStRefreshA11y}
      style={styles.card}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Ionicons name="wallet-outline" size={16} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.title}>{t.mStTitle}</Text>
        </View>
        <View style={styles.livePill}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{refreshing ? 'UPDATING…' : 'LIVE'}</Text>
        </View>
      </View>

      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{formatPaise(pendingTotal)}</Text>
          <Text style={styles.statLabel}>payout pending</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: BRAND_COLORS.electricGreen }]}>
            {formatPaise(summary.settled_total_paise)}
          </Text>
          <Text style={styles.statLabel}>settled</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: SURFACE_DARK.brandOnDark }]}>
            {storeRate === null ? '—' : formatRate(storeRate)}
          </Text>
          <Text style={styles.statLabel}>{storeRate === 0 ? t.mStPaidPlan : t.mStCommission}</Text>
        </View>
      </View>

      {rule && month && month.orders > 0 ? (
        <View style={styles.monthBlock}>
          <View style={styles.monthHeader}>
            <Text style={styles.monthTitle}>{t.mStMonthTitle}</Text>
            <Text style={styles.monthOrders}>
              {t.mStMonthOrders.replace('{n}', String(month.orders))}
            </Text>
          </View>
          <Text style={styles.monthLine}>
            {t.mStMonthLine
              .replace('{fee}', formatPaise(month.total_paise))
              .replace('{sales}', formatPaise(month.base_paise))}
          </Text>
          {month.gst_paise > 0 ? (
            <Text style={styles.monthSub}>
              {t.mStGstLine.replace('{gst}', formatPaise(month.gst_paise))}
            </Text>
          ) : null}
        </View>
      ) : null}

      {summary.settlements.slice(0, 3).map((s) => (
        <View key={s.id} style={styles.batchRow}>
          <View style={styles.batchLeft}>
            <View
              style={[
                styles.batchChip,
                {
                  backgroundColor:
                    s.status === 'settled' ? 'rgba(16,185,129,0.16)' : brandAlpha(0.16),
                },
              ]}
            >
              <Text
                style={[
                  styles.batchChipText,
                  {
                    color:
                      s.status === 'settled'
                        ? BRAND_COLORS.electricGreen
                        : BRAND_COLORS.goldenYellow,
                  },
                ]}
              >
                {s.status.toUpperCase()}
              </Text>
            </View>
            <Text style={styles.batchMeta}>
              {s.order_count} order{s.order_count === 1 ? '' : 's'} ·{' '}
              {new Date(s.period_start).toLocaleDateString('en-IN')}
            </Text>
          </View>
          <View style={styles.batchRight}>
            <Text style={styles.batchNet}>{formatPaise(s.net_paise)}</Text>
            {s.utr ? (
              <Text style={styles.batchUtr} numberOfLines={1}>
                UTR {s.utr}
              </Text>
            ) : null}
          </View>
        </View>
      ))}

      {rule ? (
        <Text style={styles.ruleText}>
          {t.mStRule
            .replace('{rate}', formatRate(storeRate ?? rule.rate_bps).replace('%', ''))
            .replace('{cap}', formatPaise(rule.cap_paise))
            .replace('{gst}', formatRate(rule.gst_bps).replace('%', ''))}
        </Text>
      ) : null}

      {rule && !rule.live ? (
        <Text style={styles.noticeText}>
          {t.mStStartsFrom.replace(
            '{date}',
            new Date(rule.charged_from).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            }),
          )}
        </Text>
      ) : null}

      <View style={styles.footRow}>
        <Text style={styles.footText}>Daily 8-10AM IST batch · UTR-tracked bank transfer</Text>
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
  batchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    gap: SPACING.sm,
  },
  batchLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  batchChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  batchChipText: { fontSize: 11, fontWeight: '800' },
  batchMeta: {
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    flexShrink: 1,
  },
  batchRight: { alignItems: 'flex-end', gap: 1 },
  batchNet: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  batchUtr: {
    color: SURFACE_DARK.textMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  monthBlock: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    gap: 2,
  },
  monthHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthTitle: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
  },
  monthOrders: { color: SURFACE_DARK.textMuted, fontSize: TYPOGRAPHY.captionMin.fontSize },
  monthLine: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  monthSub: { color: SURFACE_DARK.textMuted, fontSize: TYPOGRAPHY.captionMin.fontSize },
  ruleText: {
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: SPACING.sm,
  },
  noticeText: {
    color: SURFACE_DARK.brandOnDark,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    marginTop: 2,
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
  footText: { color: SURFACE_DARK.textMuted, fontSize: TYPOGRAPHY.captionMin.fontSize },
});
