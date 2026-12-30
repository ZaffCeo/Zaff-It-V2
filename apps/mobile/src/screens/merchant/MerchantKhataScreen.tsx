/**
 * Merchant Khata — daily sales & settlement ledger detail (Wave 28).
 *
 * Stitch gap #4: "Merchant Daily Sales & Khata Ledger Detail" — the Khata
 * tab becomes a dedicated ledger screen: live summary cards (Today ledger +
 * settlement snapshot), a cash-vs-online (COD vs Razorpay) breakdown with a
 * 7-day mini bar chart, the settlement ledger history and the latest orders —
 * every number read live from merchant_khata_detail() (064).
 *
 * Honesty: customer-credit (udhaar) bookkeeping is NOT invented — the app has
 * no credit ledger surface, so the screen shows only what the platform truly
 * tracks (payment-mode split + settlement ledger states).
 */
import React, { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ScreenBackChip } from '@/components/Chrome';
import { APP_VARIANT } from '@/core/config/variant';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { ScreenErrorState, ScreenSkeleton } from '@/shared/ui';
import { MerchantKhataCard } from '@/features/merchant/components/MerchantKhataCard';
import { MerchantSettlementCard } from '@/features/merchant/components/MerchantSettlementCard';
import { SellerPayoutSection } from '@/features/merchant/components/SellerPayoutSection';
import { formatPaise as formatPaiseShared } from '@zaff-it/shared/money';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

type KhataDetail = {
  bound: boolean;
  today_orders: number;
  today_cash_paise: number;
  today_online_paise: number;
  today_commission_paise: number;
  pending_paise: number;
  settled_paise: number;
  lifetime_orders: number;
  days: Array<{
    day: string;
    label: string;
    orders: number;
    cash_paise: number;
    online_paise: number;
  }>;
  settlements: Array<{
    id: string;
    entry_type: string;
    gross_amount_paise: number;
    commission_paise: number;
    net_amount_paise: number;
    status: string;
    payout_reference: string | null;
    settled_at: string | null;
    created_at: string;
  }>;
  recent_orders: Array<{
    order_number: string;
    total_paise: number;
    payment_method: string;
    status: string;
    created_at: string;
  }>;
};

const ENTRY_LABELS: Record<string, string> = {
  order_credit: 'Order credit',
  commission_debit: 'Commission',
  refund_debit: 'Refund',
  payout_debit: 'Payout transfer',
  adjustment: 'Adjustment',
};

const STATUS_LABELS: Record<string, string> = {
  delivered: 'Delivered',
  out_for_delivery: 'On the way',
  picked_up: 'Picked up',
  rider_assigned: 'Rider assigned',
  ready_for_pickup: 'Ready',
  preparing: 'Preparing',
  accepted: 'Accepted',
  created: 'Created',
  payment_pending: 'Payment pending',
};

const formatPaise = (paise: number): string => formatPaiseShared(paise);

function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

/** 7-day cash/online mini bar chart — pure Views, no chart dependency. */
const SplitBars: React.FC<{
  days: KhataDetail['days'];
  surface: { textMuted: string };
}> = ({ days, surface }) => {
  const maxTotal = Math.max(1, ...days.map((d) => d.cash_paise + d.online_paise));
  return (
    <View style={styles.chartWrap}>
      {days.map((d) => {
        const cashH = Math.round((d.cash_paise / maxTotal) * 56);
        const onlineH = Math.round((d.online_paise / maxTotal) * 56);
        return (
          <View key={d.day} style={styles.chartCol}>
            <View style={styles.barPair}>
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(cashH, d.cash_paise > 0 ? 4 : 0),
                    backgroundColor: BRAND_COLORS.goldenYellow,
                  },
                ]}
              />
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(onlineH, d.online_paise > 0 ? 4 : 0),
                    backgroundColor: STATUS_COLORS.info,
                  },
                ]}
              />
            </View>
            <Text style={[styles.chartLabel, { color: surface.textMuted }]} numberOfLines={1}>
              {d.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

export const MerchantKhataScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const t = getTranslation(useAppStore((st) => st.language));
  // merchant surfaces are dark-themed (matches the dashboard cards)
  const isDark = true;
  const surface = isDark ? SURFACE_DARK : SURFACE_LIGHT;

  /**
   * `detail` stays null on every failure path: the screen only shows the ledger
   * once it has one, so an error never sits on top of stale figures.
   */
  const khata = useAsyncData<KhataDetail | null>({
    initial: null,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      // throwOnError keeps the server's own line ("permission denied for
      // function merchant_khata_detail") instead of flattening it.
      const { data } = await supabase.rpc('merchant_khata_detail', { p_days: 7 }).throwOnError();
      return (data ?? null) as KhataDetail | null;
    }, []),
  });
  const detail = khata.data;
  const loading = khata.loading;
  const errorMsg = khata.error;
  const { reload: load } = khata;

  const headerTitle = 'Khata Ledger';
  const todayTotal = detail ? detail.today_cash_paise + detail.today_online_paise : 0;

  if (loading && !detail) {
    return <ScreenSkeleton rows={4} rowHeight={140} />;
  }

  if (errorMsg && !detail) {
    return (
      <ScreenErrorState
        title={t.khLedgerNotLinked}
        body={errorMsg}
        retryLabel={t.retryBtn}
        onRetry={load}
      />
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]} edges={['top']}>
      {APP_VARIANT !== 'seller' ? (
        <ScreenBackChip
          tone="dark"
          fallback={() => {
            useAppStore.getState().setActivePersona('customer');
            useAppStore.getState().setRole('customer');
            navigation.getParent()?.navigate('HomeTab');
          }}
        />
      ) : null}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <ScreenBackChip
          fallback={() => {
            if (APP_VARIANT === 'seller') {
              navigation.navigate('MerchantDashboard');
            } else {
              useAppStore.getState().setActivePersona('customer');
              useAppStore.getState().setRole('customer');
              navigation.getParent()?.navigate('HomeTab');
            }
          }}
        />
        <View style={styles.headerRow}>
          <Ionicons name="book" size={18} color={SURFACE_DARK.brandOnDark} />
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{headerTitle}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.khRefreshA11y}
          onPress={load}
          disabled={loading}
          accessibilityState={{ disabled: loading, busy: loading }}
          style={[styles.refreshPill, { borderColor: surface.border }]}
        >
          <Ionicons name="refresh" size={14} color={surface.textSecondary} />
          <Text style={[styles.refreshText, { color: surface.textSecondary }]}>
            {loading ? 'Loading…' : 'Refresh'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={load}
            tintColor={SURFACE_DARK.brandOnDark}
          />
        }
      >
        {!detail || !detail.bound ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Ionicons name="book-outline" size={28} color={surface.textMuted} />
            <Text style={[styles.emptyTitle, { color: surface.textPrimary }]}>
              {t.khLedgerNotLinked}
            </Text>
            <Text style={[styles.emptyBody, { color: surface.textSecondary }]}>
              Your store is not linked to the ledger yet. The live ledger appears here after
              onboarding.
            </Text>
          </View>
        ) : (
          <>
            {/* Live summary cards (existing components, same data source) */}
            <MerchantKhataCard />
            <MerchantSettlementCard />
            <SellerPayoutSection />

            {/* Cash vs Online — today's order-mode split */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.cardHead}>
                <Ionicons name="stats-chart" size={15} color={SURFACE_DARK.brandOnDark} />
                <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
                  Today — cash vs online
                </Text>
                <View style={[styles.livePill, { backgroundColor: brandAlpha(0.14) }]}>
                  <Text style={[styles.liveText, { color: SURFACE_DARK.brandOnDark }]}>
                    {detail.today_orders} order{detail.today_orders === 1 ? '' : 's'}
                  </Text>
                </View>
              </View>
              <View style={styles.splitRow}>
                <View style={[styles.splitCell, { borderColor: surface.border }]}>
                  <Ionicons name="cash-outline" size={16} color={SURFACE_DARK.brandOnDark} />
                  <Text style={[styles.splitValue, { color: surface.textPrimary }]}>
                    {formatPaise(detail.today_cash_paise)}
                  </Text>
                  <Text style={[styles.splitLabel, { color: surface.textMuted }]}>Cash (COD)</Text>
                </View>
                <View style={[styles.splitCell, { borderColor: surface.border }]}>
                  <Ionicons name="card-outline" size={16} color={STATUS_COLORS.info} />
                  <Text style={[styles.splitValue, { color: surface.textPrimary }]}>
                    {formatPaise(detail.today_online_paise)}
                  </Text>
                  <Text style={[styles.splitLabel, { color: surface.textMuted }]}>Online</Text>
                </View>
              </View>
              {/* mode-share bar */}
              <View style={[styles.shareTrack, { backgroundColor: surface.surface2 }]}>
                <View
                  style={[
                    styles.shareCash,
                    {
                      width:
                        todayTotal > 0
                          ? `${Math.round((detail.today_cash_paise / Math.max(todayTotal, 1)) * 100)}%`
                          : '0%',
                      backgroundColor: BRAND_COLORS.goldenYellow,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.shareNote, { color: surface.textMuted }]}>
                Gold = cash share · paid out in the next 8–10 AM settlement batch
              </Text>
            </View>

            {/* 7-day mini chart */}
            {detail.days.length > 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: surface.surface1, borderColor: surface.border },
                ]}
              >
                <View style={styles.cardHead}>
                  <Ionicons name="bar-chart-outline" size={15} color={BRAND_COLORS.goldenYellow} />
                  <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
                    {t.khLast7Days}
                  </Text>
                  <View style={styles.legendRow}>
                    <View
                      style={[styles.legendDot, { backgroundColor: BRAND_COLORS.goldenYellow }]}
                    />
                    <Text style={[styles.legendText, { color: surface.textMuted }]}>Cash</Text>
                    <View
                      style={[styles.legendDot, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
                    />
                    <Text style={[styles.legendText, { color: surface.textMuted }]}>Online</Text>
                  </View>
                </View>
                <SplitBars days={detail.days} surface={surface} />
              </View>
            ) : null}

            {/* Settlement ledger history */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.cardHead}>
                <Ionicons name="receipt-outline" size={15} color={BRAND_COLORS.goldenYellow} />
                <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
                  {t.khSettlementLedger}
                </Text>
                <Text style={[styles.countPill, { color: surface.textMuted }]}>
                  {detail.settlements.length} entries
                </Text>
              </View>
              {detail.settlements.length === 0 ? (
                <Text style={[styles.ledgerEmpty, { color: surface.textMuted }]}>
                  No settlement entries yet — they appear after the first delivered order.
                </Text>
              ) : (
                detail.settlements.slice(0, 12).map((s) => {
                  const settled = s.status === 'settled';
                  return (
                    <View key={s.id} style={styles.ledgerRow}>
                      <View style={styles.ledgerLeft}>
                        <View
                          style={[
                            styles.statusChip,
                            {
                              backgroundColor: settled
                                ? 'rgba(16,185,129,0.14)'
                                : s.status === 'reversed'
                                  ? 'rgba(239,68,68,0.14)'
                                  : brandAlpha(0.14),
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusChipText,
                              {
                                color: settled
                                  ? BRAND_COLORS.electricGreen
                                  : s.status === 'reversed'
                                    ? STATUS_COLORS.errorBright
                                    : BRAND_COLORS.goldenYellow,
                              },
                            ]}
                          >
                            {s.status.toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.ledgerKind, { color: surface.textPrimary }]}>
                          {ENTRY_LABELS[s.entry_type] ?? s.entry_type}
                        </Text>
                        <Text style={[styles.ledgerWhen, { color: surface.textMuted }]}>
                          {formatDay(s.created_at)}
                        </Text>
                      </View>
                      <View style={styles.ledgerRight}>
                        <Text
                          style={[
                            styles.ledgerAmount,
                            {
                              color:
                                s.net_amount_paise < 0
                                  ? STATUS_COLORS.errorBright
                                  : surface.textPrimary,
                            },
                          ]}
                        >
                          {formatPaise(s.net_amount_paise)}
                        </Text>
                        {s.commission_paise > 0 ? (
                          <Text style={[styles.ledgerFee, { color: surface.textMuted }]}>
                            fee {formatPaise(s.commission_paise)}
                          </Text>
                        ) : null}
                        {s.payout_reference ? (
                          <Text
                            style={[styles.ledgerUtr, { color: surface.textMuted }]}
                            numberOfLines={1}
                          >
                            UTR {s.payout_reference}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })
              )}
            </View>

            {/* Recent orders (aggregate-safe) */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.cardHead}>
                <Ionicons name="list" size={15} color={BRAND_COLORS.goldenYellow} />
                <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>
                  {t.khLatestOrders}
                </Text>
              </View>
              {detail.recent_orders.length === 0 ? (
                <Text style={[styles.ledgerEmpty, { color: surface.textMuted }]}>
                  {t.khNoOrders}
                </Text>
              ) : (
                detail.recent_orders.map((o) => (
                  <View key={o.order_number} style={styles.orderRow}>
                    <View style={styles.ledgerLeft}>
                      <Text
                        style={[styles.orderNumber, { color: surface.textPrimary }]}
                        numberOfLines={1}
                      >
                        #{o.order_number}
                      </Text>
                      <Text style={[styles.orderWhen, { color: surface.textMuted }]}>
                        {formatDay(o.created_at)}
                      </Text>
                    </View>
                    <View style={styles.ledgerRight}>
                      <Text style={[styles.orderTotal, { color: surface.textPrimary }]}>
                        {formatPaise(o.total_paise)}
                      </Text>
                      <View style={styles.orderTags}>
                        <Text
                          style={[
                            styles.orderTag,
                            {
                              color:
                                o.payment_method === 'cod'
                                  ? BRAND_COLORS.goldenYellow
                                  : surface.textSecondary,
                            },
                          ]}
                        >
                          {o.payment_method === 'cod' ? 'CASH' : 'ONLINE'}
                        </Text>
                        <Text style={[styles.orderTag, { color: surface.textMuted }]}>
                          {STATUS_LABELS[o.status] ?? o.status}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>

            <Text style={[styles.footNote, { color: surface.textMuted }]}>
              Settlements transfer to your bank in the 8–10 AM batch, tracked by UTR
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: TYPOGRAPHY.headlineLg.fontSize, fontWeight: '900' },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  refreshText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  card: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: SPACING.sm,
  },
  cardTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800', flex: 1 },
  livePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  liveText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '800' },
  splitRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm },
  splitCell: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 2,
  },
  splitValue: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
  splitLabel: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  shareTrack: {
    height: 8,
    borderRadius: RADII.full,
    overflow: 'hidden',
    marginBottom: 4,
  },
  shareCash: { height: 8, borderRadius: RADII.full },
  shareNote: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: TYPOGRAPHY.captionMin.fontSize, marginRight: 4 },
  chartWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
  },
  chartCol: { flex: 1, alignItems: 'center', gap: 4 },
  barPair: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 56,
  },
  bar: { width: 9, borderRadius: 4 },
  chartLabel: { fontSize: 11, fontWeight: '600' },
  countPill: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  ledgerEmpty: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    paddingVertical: SPACING.xs,
  },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  ledgerLeft: { flex: 1, gap: 2, paddingRight: SPACING.sm },
  statusChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  statusChipText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  ledgerKind: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  ledgerWhen: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  ledgerRight: { alignItems: 'flex-end', gap: 1 },
  ledgerAmount: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  ledgerFee: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  ledgerUtr: { fontSize: TYPOGRAPHY.captionMin.fontSize, maxWidth: 120 },
  orderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  orderNumber: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  orderWhen: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  orderTotal: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900' },
  orderTags: { flexDirection: 'row', gap: 8, marginTop: 1 },
  orderTag: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  emptyCard: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xl,
  },
  emptyTitle: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '800' },
  emptyBody: { fontSize: TYPOGRAPHY.bodySm.fontSize, textAlign: 'center', lineHeight: 20 },
  footNote: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    textAlign: 'center',
    marginTop: SPACING.xs,
  },
});
