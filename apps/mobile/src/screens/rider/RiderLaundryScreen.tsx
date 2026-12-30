/**
 * Rider laundry board (259): my pickups/deliveries and the claimable pool.
 *
 * The rider's two legs of a laundry order — collect it, and bring it back
 * washed — used to belong to whoever tapped the admin ops queue, because
 * `set_laundry_status` is admin-only and riders could not even read the
 * rows. Now a rider claims an unassigned pickup, marks it picked up, and
 * marks it delivered when the shop sends it back out. The wash itself stays
 * with the shop; the admin path stays supreme over every state.
 *
 * All movement goes through the 259 RPCs; this screen only renders what the
 * board returns and reports taps. Policy lives server-side.
 */
import React, { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';

import { Text } from '@/components/LocalizedText';
import { ScreenBackChip } from '@/components/Chrome';
import { InlineEmptyCard, ScreenErrorState, ScreenSkeleton } from '@/shared/ui';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useAppStore } from '@/store/useAppStore';
import {
  useRiderLaundryTasks,
  type RiderLaundryTask,
} from '@/features/rider/hooks/useRiderLaundryTasks';
import { styles } from './riderLaundryStyles';

type ProcT = ReturnType<typeof getTranslation>;

function slotLabel(t: ProcT, slot: string): string {
  if (slot === 'tomorrow_morning') return t.rlnSlotTomorrowMorning;
  if (slot === 'tomorrow_evening') return t.rlnSlotTomorrowEvening;
  return t.rlnSlotToday;
}

function statusLabel(t: ProcT, status: string): string {
  switch (status) {
    case 'picked_up':
      return t.rlnStPickedUp;
    case 'in_wash':
      return t.rlnStInWash;
    case 'out_for_delivery':
      return t.rlnStOutForDelivery;
    default:
      return t.rlnStPendingPickup;
  }
}

export const RiderLaundryScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const feed = useRiderLaundryTasks();
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await feed.reload();
    } finally {
      setRefreshing(false);
    }
  }, [feed]);

  const handleClaim = useCallback(
    async (task: RiderLaundryTask) => {
      setNotice(null);
      const outcome = await feed.claim(task.orderId);
      if (outcome === 'taken') setNotice(t.rlnClaimedByOther);
    },
    [feed, t],
  );

  if (feed.loading && feed.tasks.length === 0) {
    return <ScreenSkeleton rows={2} rowHeight={180} />;
  }

  if (feed.error !== null && feed.tasks.length === 0) {
    return (
      <ScreenErrorState
        title={t.rlnError}
        body={t.rlnEmptyBody}
        retryLabel={t.rtRetryDispatch}
        onRetry={() => void feed.reload()}
      />
    );
  }

  const mine = feed.tasks.filter((task) => task.isMine);
  const claimable = feed.tasks.filter((task) => !task.isMine);

  const renderTask = (task: RiderLaundryTask) => {
    const addressParts = [task.line1, task.landmark, task.city, task.pincode].filter(Boolean);
    return (
      <View key={task.orderId} style={[styles.taskCard, task.isMine ? styles.taskCardMine : null]}>
        <View style={styles.headerRow}>
          <Text style={styles.metaLine}>
            {translateTemplate(t.rlnItems, language, { count: String(task.itemCount) })}
            {' · '}
            {slotLabel(t, task.pickupSlot)}
          </Text>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipText}>{statusLabel(t, task.status)}</Text>
          </View>
        </View>

        <Text style={styles.priceText}>{formatPaise(task.pricePaise, { fixed: true })}</Text>

        {task.recipientName ? <Text style={styles.metaLine}>{task.recipientName}</Text> : null}
        {addressParts.length > 0 ? (
          <Text style={styles.addressLine}>{addressParts.join(', ')}</Text>
        ) : null}
        {task.notes ? <Text style={styles.notesLine}>{task.notes}</Text> : null}

        {task.phone ? (
          <TouchableOpacity
            style={styles.phoneRow}
            accessibilityRole="button"
            accessibilityLabel={task.phone}
            onPress={() => void Linking.openURL(`tel:${task.phone}`)}
          >
            <Ionicons name="call-outline" size={16} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.phoneText}>{task.phone}</Text>
          </TouchableOpacity>
        ) : null}

        {!task.isMine ? (
          <TouchableOpacity
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={t.rlnClaim}
            disabled={feed.busy}
            accessibilityState={{ disabled: feed.busy }}
            onPress={() => void handleClaim(task)}
          >
            <Text style={styles.actionBtnText}>{t.rlnClaim}</Text>
          </TouchableOpacity>
        ) : task.status === 'pending_pickup' ? (
          <TouchableOpacity
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={t.rlnPickedUp}
            disabled={feed.busy}
            accessibilityState={{ disabled: feed.busy }}
            onPress={() => void feed.markStatus(task.orderId, 'picked_up')}
          >
            <Text style={styles.actionBtnText}>{t.rlnPickedUp}</Text>
          </TouchableOpacity>
        ) : task.status === 'out_for_delivery' ? (
          <TouchableOpacity
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={t.rlnDelivered}
            disabled={feed.busy}
            accessibilityState={{ disabled: feed.busy }}
            onPress={() => void feed.markStatus(task.orderId, 'delivered')}
          >
            <Text style={styles.actionBtnText}>{t.rlnDelivered}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <Text style={styles.title}>{t.rlnTitle}</Text>

        {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
        {feed.actionError ? <Text style={styles.errorText}>{feed.actionError}</Text> : null}

        {feed.tasks.length === 0 ? (
          <InlineEmptyCard icon="water-outline" title={t.rlnEmpty} body={t.rlnEmptyBody} />
        ) : (
          <>
            {mine.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>{t.rlnMine}</Text>
                {mine.map(renderTask)}
              </>
            ) : null}
            {claimable.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>{t.rlnClaimable}</Text>
                {claimable.map(renderTask)}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};
