/**
 * Rider earnings — the screen the rider app did not have.
 *
 * ## What was wrong
 *
 * `RiderApp` registered three tabs, and two of them were mislabelled:
 * `RiderEarnings` rendered the handover-OTP screen and `RiderProfile` rendered KYC.
 * The dock has always drawn a cash icon labelled "Earnings", so the route existed
 * and pointed at the wrong thing. A rider could accept orders, hand them over and
 * keep KYC current, but could not see what they had earned or how much customer
 * cash was in their pocket. For a cash-on-delivery platform that is the one number
 * a rider checks between trips.
 *
 * ## What is real on this screen
 *
 *   my_rider_earnings()   today / 7-day / lifetime payout, today's trip count,
 *                         pending COD orders, deposit history, overdue flag
 *   submit_cod_deposit()  the only way cash gets off the rider's books
 *
 * Nothing here is computed by the client. The only arithmetic is the sum of the
 * COD orders the rider has ticked, which is presentation for a number the server
 * re-derives and compares exactly — see `depositCheck()`.
 *
 * ## What this screen does NOT claim
 *
 * Payout *settlement* (money landing in the rider's UPI) is an ops process that
 * lives outside this app; the footnote says so instead of drawing a "paid" badge
 * the platform cannot back. Cash the rider has not deposited stays visible with the
 * exact amount, because that is what ops will ask for.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BRAND_COLORS, STATUS_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { APP_VARIANT } from '@/core/config/variant';
import { formatPaise } from '@zaff-it/shared/money';
import { getTranslation } from '@/i18n';
import type { AppLanguage } from '@/i18n/types';
import { translateTemplate } from '@/i18n/phrases';
import { ScreenBackChip } from '@/components/Chrome';
import { PremiumToast } from '@/components/PremiumToast';
import { PrimaryButton } from '@/shared/ui';
import { useAppStore } from '@/store/useAppStore';
import {
  EMPTY_EARNINGS,
  codState,
  depositCheck,
  daysWaiting,
  isEmptyEarnings,
  perDeliveryPaise,
  shortfallNotice,
  type CashPosition,
  type CodDeposit,
  type CodOrder,
  type EarningsLoadState,
  type RiderEarnings,
} from '@/features/rider/earnings-types';
import { useRiderEarnings } from '@/features/rider/hooks/useRiderEarnings';
import { withBusy } from '@/shared/utils/withBusy';
import { styles } from './RiderEarningsScreenStyles';

export interface RiderEarningsScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: EarningsLoadState;
  initialEarnings?: RiderEarnings;
  /**
   * Ops' view of the cash, from `my_cash_position()`. Only the **shortfall** is drawn
   * from it: the totals above come from `my_rider_earnings`, and two sources for one
   * number is how a screen starts contradicting itself. `null`/absent = unknown =
   * say nothing.
   */
  cashPosition?: CashPosition | null;
  onRefresh?: () => Promise<void> | void;
  /** Returns true when ops now has the cash. */
  onSubmitDeposit?: (orderIds: string[]) => Promise<boolean>;
  /** Injected for tests; the view never reads the clock itself. */
  now?: number;
  /** Language of the four templated strings; the view never reads the store. */
  language?: AppLanguage;
}

const CHIP_TONE: Record<CodDeposit['status'], { bg: string; fg: string }> = {
  pending: { bg: STATUS_COLORS.warningBgDark, fg: STATUS_COLORS.warningBright },
  verified: { bg: STATUS_COLORS.successBgDark, fg: STATUS_COLORS.successBright },
  rejected: { bg: STATUS_COLORS.errorBgDark, fg: STATUS_COLORS.errorBright },
};

const money = (paise: number): string => formatPaise(paise, { fixed: true });

const statusLabel = (t: RiderEarningsScreenProps['t'], status: CodDeposit['status']): string =>
  status === 'verified'
    ? t.reStatusVerified
    : status === 'rejected'
      ? t.reStatusRejected
      : t.reStatusPending;

const CodOrderRow: React.FC<{
  order: CodOrder;
  selected: boolean;
  onToggle: (orderId: string) => void;
  now: number;
}> = ({ order, selected, onToggle, now }) => {
  const delivered = order.deliveredAt === null ? null : Date.parse(order.deliveredAt);
  /* Relative, not a date: a rider deciding what to deposit cares that they
   * collected this cash today or three days ago, not about a calendar stamp. */
  const age =
    delivered === null || Number.isNaN(delivered)
      ? null
      : Math.max(0, Math.floor((now - delivered) / 86_400_000));
  return (
    <Pressable
      onPress={() => onToggle(order.orderId)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${order.orderNumber} ${money(order.codPaise)}`}
      style={styles.orderRow}
    >
      <View style={[styles.checkbox, selected && styles.checkboxOn]}>
        {selected ? <Ionicons name="checkmark" size={14} color={SURFACE_DARK.background} /> : null}
      </View>
      <View style={styles.orderText}>
        <Text style={styles.orderCode} numberOfLines={1}>
          {order.orderNumber}
        </Text>
        {age !== null ? (
          <Text style={styles.orderTime}>{age === 0 ? 'today' : `${age}d`}</Text>
        ) : null}
      </View>
      <Text style={styles.orderAmount}>{money(order.codPaise)}</Text>
    </Pressable>
  );
};

/**
 * The view: pure function of the earnings payload plus the rider's selection.
 *
 * Split from the wrapper below for the same reason the other rider screens are —
 * the tests mount props, not a Supabase session.
 */
export const RiderEarningsView: React.FC<RiderEarningsScreenProps> = ({
  t,
  initialState = 'loading',
  initialEarnings = EMPTY_EARNINGS,
  cashPosition = null,
  onRefresh,
  onSubmitDeposit,
  now,
  language = 'en',
}) => {
  const navigation = useNavigation<any>();
  /* Both of these are props: the wrapper owns the load, so duplicating them into
   * state would need an effect to re-sync them — a re-render for every refresh and
   * a second source of truth for money. */
  const state: EarningsLoadState = initialState;
  const earnings: RiderEarnings = initialEarnings;

  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  /* One clock read per mount, captured lazily so the ages on the COD rows stay
   * stable while the rider taps. A live clock here would re-render the list every
   * second for a number that changes once a day. */
  const [mountedAt] = useState(() => Date.now());
  const clock = now ?? mountedAt;

  React.useEffect(() => {
    if (toast === null) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const check = useMemo(
    () => depositCheck(earnings.codOrders, selected),
    [earnings.codOrders, selected],
  );
  const cash = codState(earnings);
  /* A shortfall means the platform is short cash it already expected: it blocks new
   * COD orders, so it has to be visible *above* the amounts, not buried in history. */
  const shortfall = shortfallNotice(cashPosition);
  const avg = perDeliveryPaise(earnings);

  const toggle = useCallback((orderId: string) => {
    setConfirming(false);
    setSelected((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId],
    );
  }, []);

  const refresh = useCallback(async () => {
    if (!onRefresh) return;
    await onRefresh();
  }, [onRefresh]);

  const submit = useCallback(async () => {
    if (!check.ok || !onSubmitDeposit) return;
    const result = await withBusy(setBusy, async () => onSubmitDeposit(check.orderIds));
    setConfirming(false);
    setSelected([]);
    setToast(result.ok && result.value ? t.reDepositSubmitted : t.reErrorBody);
  }, [check, onSubmitDeposit, t]);

  const header = (
    <View style={styles.headerRow}>
      <View style={styles.headerText}>
        <ScreenBackChip
          fallback={() => {
            if (APP_VARIANT === 'rider') {
              navigation.navigate('RiderDuty');
            } else {
              useAppStore.getState().setRole('customer');
            }
          }}
        />
        <Text style={styles.title}>{t.reTitle}</Text>
        <Text style={styles.subtitle}>{t.reSubtitle}</Text>
      </View>
      <Pressable
        onPress={refresh}
        accessibilityRole="button"
        accessibilityLabel={t.reRefreshA11y}
        hitSlop={8}
        style={styles.refreshButton}
      >
        <Ionicons name="refresh" size={18} color={SURFACE_DARK.textSecondary} />
      </Pressable>
    </View>
  );

  if (state === 'loading') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.container}>{header}</View>
        <View style={styles.centered}>
          <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
        </View>
      </SafeAreaView>
    );
  }

  if (state === 'error') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.container}>
          {header}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.reErrorTitle}</Text>
            <Text style={styles.cardBody}>{t.reErrorBody}</Text>
            <PrimaryButton label={t.reRetry} onPress={refresh} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const showEmpty = state === 'empty' || isEmptyEarnings(earnings);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={busy}
            onRefresh={refresh}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        {header}

        {/* Today — the number a rider checks between trips. */}
        <View style={styles.heroCard}>
          <Text style={styles.heroEyebrow}>{t.reTodayLabel}</Text>
          <Text style={styles.heroAmount}>{money(earnings.todayPayoutPaise)}</Text>
          <View style={styles.heroMetaRow}>
            <Text style={styles.heroMeta}>
              {earnings.todayTasks} {t.reDeliveriesToday}
            </Text>
            {avg !== null ? (
              <>
                <View style={styles.heroDivider} />
                <Text style={styles.heroMeta}>
                  {t.rePerDeliveryLabel} {money(avg)}
                </Text>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.statRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{money(earnings.weekPayoutPaise)}</Text>
            <Text style={styles.statLabel}>{t.reWeekLabel}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{money(earnings.totalPayoutPaise)}</Text>
            <Text style={styles.statLabel}>{t.reLifetimeLabel}</Text>
          </View>
        </View>

        {/* Cash in hand, with the exact orders that make up the figure. */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{t.reCodTitle}</Text>
            <Text style={styles.codAmount}>{money(earnings.pendingCodPaise)}</Text>
          </View>

          {shortfall !== null && (
            <View
              style={styles.shortfallRow}
              accessible
              accessibilityLabel={`${translateTemplate(t.reShortfallTitle, language, {
                amount: money(shortfall.amountPaise),
              })} ${t.reShortfallBody}`}
            >
              <Ionicons name="alert-circle" size={18} color={STATUS_COLORS.errorBright} />
              <View style={styles.shortfallBody}>
                <Text style={styles.shortfallTitle}>
                  {translateTemplate(t.reShortfallTitle, language, {
                    amount: money(shortfall.amountPaise),
                  })}
                </Text>
                <Text style={styles.cardBody}>{t.reShortfallBody}</Text>
              </View>
            </View>
          )}

          {cash === 'none' ? (
            <Text style={styles.cardBody}>{t.reCodEmpty}</Text>
          ) : (
            <>
              <View style={[styles.codBanner, cash === 'overdue' && styles.codBannerOverdue]}>
                <Text style={styles.codBannerTitle}>
                  {cash === 'overdue' ? t.reCodOverdue : t.reCodOwed}
                </Text>
              </View>

              <Text style={styles.cardBody}>{t.reCodOrdersTitle}</Text>
              {earnings.codOrders.map((order) => (
                <CodOrderRow
                  key={order.orderId}
                  order={order}
                  selected={selected.includes(order.orderId)}
                  onToggle={toggle}
                  now={clock}
                />
              ))}

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>{t.reDepositTotal}</Text>
                <Text style={styles.totalValue}>{money(check.amountPaise)}</Text>
              </View>

              {selected.length === 0 ? (
                <Text style={styles.cardBody}>{t.reDepositNoneSelected}</Text>
              ) : null}

              {confirming ? (
                <>
                  <Text style={styles.codBannerTitle}>{t.reDepositConfirmTitle}</Text>
                  <Text style={styles.cardBody}>
                    {translateTemplate(t.reDepositConfirmBody, language, {
                      amount: money(check.amountPaise),
                      count: check.ok ? check.orderIds.length : selected.length,
                    })}
                  </Text>
                  <PrimaryButton
                    label={t.reDepositConfirmCta}
                    onPress={submit}
                    disabled={!check.ok || busy}
                  />
                </>
              ) : (
                <PrimaryButton
                  label={t.reDepositCta}
                  onPress={() => setConfirming(true)}
                  disabled={!check.ok}
                />
              )}
            </>
          )}
        </View>

        {/* History: what ops has already closed, and what is still open. */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.reDepositsTitle}</Text>
          {earnings.deposits.length === 0 ? (
            <Text style={styles.cardBody}>{t.reDepositsEmpty}</Text>
          ) : (
            earnings.deposits.map((deposit) => {
              const tone = CHIP_TONE[deposit.status];
              const waited = deposit.status === 'pending' ? daysWaiting(deposit, clock) : null;
              return (
                <View key={deposit.id} style={styles.depositRow}>
                  <View style={styles.depositBody}>
                    <Text style={styles.depositAmount}>{money(deposit.amountPaise)}</Text>
                    <Text style={styles.depositMeta}>
                      {deposit.orders} ·{' '}
                      {waited !== null && waited > 0
                        ? translateTemplate(t.reWaitingDays, language, { days: waited })
                        : (deposit.depositDate ?? '')}
                    </Text>
                  </View>
                  <View style={[styles.chip, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.chipText, { color: tone.fg }]}>
                      {statusLabel(t, deposit.status)}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {showEmpty ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>{t.reEmptyTitle}</Text>
            <Text style={styles.emptyBody}>{t.reEmptyBody}</Text>
          </View>
        ) : null}

        <Text style={styles.footnote}>{t.rePayoutNote}</Text>
      </ScrollView>
      <PremiumToast message={toast} />
    </SafeAreaView>
  );
};

/**
 * The screen: wires the live rider feed into the view.
 *
 * The view stays presentational — it receives the dictionary AND the language tag,
 * because `translateTemplate` needs the tag for the three strings that carry a
 * number, and reading the store inside the view would make it untestable without
 * one.
 */
export const RiderEarningsScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const feed = useRiderEarnings();

  return (
    <RiderEarningsView
      t={t}
      initialState={
        feed.loading
          ? 'loading'
          : feed.error !== null
            ? 'error'
            : isEmptyEarnings(feed.earnings)
              ? 'empty'
              : 'ready'
      }
      initialEarnings={feed.earnings}
      cashPosition={feed.cashPosition}
      language={language}
      onRefresh={async () => {
        await feed.reload();
      }}
      onSubmitDeposit={feed.submitDeposit}
    />
  );
};

export default RiderEarningsScreen;
