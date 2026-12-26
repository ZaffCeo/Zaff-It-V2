/**
 * The funnel, on the ops board.
 *
 * Four numbers in the order a customer walks them, each with the share of the step
 * before it, because "1,204 viewed" alone cannot say whether the drop is at the
 * basket or at the payment. The two side events are chips: a search that found
 * nothing is a catalogue problem, a failed payment is a checkout problem, and both
 * explain a dip the four steps cannot.
 *
 * When the window holds fewer days than it asked for, the card says so: a week of
 * trading with two quiet days is five days of data, and the reader should see that
 * before reading a rate off it.
 */
import React from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import type { TranslationDictionary } from '@/i18n/types';
import { useAppStore } from '@/store/useAppStore';
import { FUNNEL_WINDOW_DAYS } from '@/features/admin/hooks/useProductFunnel';
import type { FunnelModel, FunnelStageEvent } from '@/features/admin/funnel';
import { styles } from './funnelCardStyles';

const STAGE_LABEL: Record<FunnelStageEvent, (t: TranslationDictionary) => string> = {
  view_item: (t) => t.adminFunnelViewed,
  add_to_cart: (t) => t.adminFunnelAdded,
  checkout_started: (t) => t.adminFunnelCheckout,
  order_placed: (t) => t.adminFunnelOrdered,
};

const count = (n: number) => n.toLocaleString('en-IN');
const percent = (rate: number) => `${Math.round(rate * 100)}%`;

export type FunnelCardProps = {
  model: FunnelModel;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
};

export const FunnelCard: React.FC<FunnelCardProps> = ({ model, loading, error, onRetry }) => {
  const t = getTranslation(useAppStore((s) => s.language));

  const body = () => {
    if (error !== null) {
      return (
        <>
          <Text style={styles.note}>{t.adminFunnelError}</Text>
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel={t.adminFunnelRetry}
            style={styles.retry}
          >
            <Text style={styles.retryText}>{t.adminFunnelRetry}</Text>
          </Pressable>
        </>
      );
    }
    if (model.empty) {
      return <Text style={styles.note}>{loading ? t.adminFunnelLoading : t.adminFunnelEmpty}</Text>;
    }
    return (
      <>
        {model.stages.map((stage) => {
          const label = STAGE_LABEL[stage.event](t);
          const rate = stage.rate === null ? null : percent(stage.rate);
          return (
            <View
              key={stage.event}
              style={styles.row}
              accessible
              accessibilityLabel={
                rate === null
                  ? `${label}: ${count(stage.count)}`
                  : `${label}: ${count(stage.count)}, ${rate}`
              }
            >
              <Text style={styles.rowLabel}>{label}</Text>
              <View style={styles.rowRight}>
                <Text style={styles.rowCount}>{count(stage.count)}</Text>
                {rate !== null ? <Text style={styles.rowRate}>{rate}</Text> : null}
              </View>
            </View>
          );
        })}
        <View style={styles.footer}>
          <Text style={styles.footerChip}>
            {t.adminFunnelMisses} {count(model.searchMisses)}
          </Text>
          <Text style={styles.footerChip}>
            {t.adminFunnelPayFailures} {count(model.paymentsFailed)}
          </Text>
          {model.days < FUNNEL_WINDOW_DAYS ? (
            <Text style={styles.footerChip}>
              {t.adminFunnelDaysWithData.replace('{n}', String(model.days))}
            </Text>
          ) : null}
        </View>
      </>
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{t.adminFunnelTitle}</Text>
        <Text style={styles.window}>{t.adminFunnelWindow}</Text>
      </View>
      {body()}
    </View>
  );
};
