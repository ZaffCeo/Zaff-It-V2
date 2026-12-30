import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import { TABULAR } from '@zaff-it/shared/warm';

interface BalanceBreakdown {
  store_id: string;
  held_paise: number;
  eligible_paise: number;
  batched_pending_paise: number;
  paid_paise: number;
  pending_clawback_paise: number;
  hold_hours: number | null;
}

interface SellerPayoutRow {
  payout_id: string;
  store_id: string;
  amount_paise: number;
  status: string;
  utr: string | null;
  created_at: string;
  paid_at: string | null;
  failure_reason: string | null;
}

export const SellerPayoutSection: React.FC = () => {
  const t = getTranslation(useAppStore((s) => s.language));
  const [breakdown, setBreakdown] = useState<BalanceBreakdown | null>(null);
  const [payouts, setPayouts] = useState<SellerPayoutRow[]>([]);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) return;
      const { data: mRows } = await supabase
        .from('merchants')
        .select('id')
        .eq('owner_user_id', uid)
        .limit(1);
      const merchantId = (mRows as { id: string }[] | null)?.[0]?.id;
      if (!merchantId) return;
      const { data: sRows } = await supabase
        .from('stores')
        .select('id')
        .eq('merchant_id', merchantId)
        .limit(1);
      const storeId = (sRows as { id: string }[] | null)?.[0]?.id;
      if (!storeId) return;

      const [bdRes, listRes] = await Promise.all([
        withTimeout(supabase.rpc('seller_balance_breakdown', { p_store_id: storeId })),
        withTimeout(supabase.rpc('my_seller_payouts', { p_limit: 15 })),
      ]);
      if (!bdRes.error && bdRes.data) {
        setBreakdown(bdRes.data as unknown as BalanceBreakdown);
      }
      if (!listRes.error && Array.isArray(listRes.data)) {
        setPayouts(listRes.data as SellerPayoutRow[]);
      }
    } catch {
      /* non-fatal: khata screen already handles connectivity */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!breakdown && payouts.length === 0) return null;

  const holdHours = Math.trunc(Number(breakdown?.hold_hours ?? 72));

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="business-outline" size={16} color={BRAND_COLORS.goldenYellow} />
        <Text style={styles.title}>{t.khPayoutBreakdownTitle}</Text>
      </View>

      {breakdown ? (
        <View style={styles.grid}>
          <View style={styles.cell}>
            <Text style={styles.label}>{t.khHeldWindow.replace('{hours}', String(holdHours))}</Text>
            <Text style={[styles.value, TABULAR]}>{formatPaise(breakdown.held_paise)}</Text>
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>{t.khEligibleNext}</Text>
            <Text style={[styles.value, styles.gold, TABULAR]}>
              {formatPaise(breakdown.eligible_paise)}
            </Text>
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>{t.khProcessingBank}</Text>
            <Text style={[styles.value, TABULAR]}>
              {formatPaise(breakdown.batched_pending_paise)}
            </Text>
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>{t.khTotalPaidBank}</Text>
            <Text style={[styles.value, styles.mint, TABULAR]}>
              {formatPaise(breakdown.paid_paise)}
            </Text>
          </View>
          {breakdown.pending_clawback_paise > 0 ? (
            <View style={styles.cell}>
              <Text style={styles.label}>{t.khClawbackPending}</Text>
              <Text style={[styles.value, styles.warn, TABULAR]}>
                {formatPaise(breakdown.pending_clawback_paise)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.payoutBlock}>
        <Text style={styles.subTitle}>{t.khRecentPayouts}</Text>
        {payouts.length === 0 ? (
          <Text style={styles.empty}>{t.khNoPayoutsYet}</Text>
        ) : (
          payouts.slice(0, 6).map((p) => {
            const paid = p.status === 'paid';
            const failed = p.status === 'failed';
            return (
              <View key={p.payout_id} style={styles.payoutRow}>
                <View style={styles.payoutLeft}>
                  <Text style={styles.status}>{p.status.toUpperCase()}</Text>
                  <Text style={styles.meta}>
                    {new Date(p.paid_at ?? p.created_at).toLocaleDateString('en-IN')}
                    {p.utr ? ` · ${t.khTransferUtr.replace('{utr}', p.utr)}` : ''}
                  </Text>
                  {failed && p.failure_reason ? (
                    <Text style={styles.failReason}>{p.failure_reason}</Text>
                  ) : null}
                </View>
                <Text style={[styles.amount, paid ? styles.mint : styles.gold, TABULAR]}>
                  {formatPaise(p.amount_paise)}
                </Text>
              </View>
            );
          })
        )}
      </View>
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  cell: {
    width: '47%',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 2,
  },
  label: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  value: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary, fontWeight: '800' },
  gold: { color: SURFACE_DARK.brandOnDark },
  mint: { color: BRAND_COLORS.electricGreenLight },
  warn: { color: STATUS_COLORS.warningBright },
  payoutBlock: {
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    paddingTop: SPACING.sm,
    gap: 6,
  },
  subTitle: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textSecondary, fontWeight: '700' },
  empty: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  payoutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    gap: SPACING.sm,
  },
  payoutLeft: { flex: 1, gap: 1 },
  status: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textPrimary, fontWeight: '800' },
  meta: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  failReason: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright },
  amount: { ...TYPOGRAPHY.bodySm, fontWeight: '800' },
});
