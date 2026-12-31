import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { EmptyState, ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { elevatedCardSurface } from '@/shared/ui';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import type { CustomerStackParamList } from '@/navigation/types';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import { log } from '@/core/logging/logger';

type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
};

function iconForKind(kind: string): keyof typeof Ionicons.glyphMap {
  if (kind.startsWith('order')) return 'bag-check-outline';
  if (kind.startsWith('payment')) return 'card-outline';
  if (kind.startsWith('rider')) return 'bicycle-outline';
  if (kind.startsWith('promo')) return 'gift-outline';
  /* ReUse (migration 195). A message is a conversation, an offer is a price, a deal is a
   * handshake — three different things, three different icons, because an inbox where
   * everything looks the same is an inbox nobody scans. */
  if (kind === 'reuse_chat') return 'chatbubbles-outline';
  if (kind === 'reuse_offer') return 'pricetag-outline';
  if (kind === 'reuse_deal') return 'people-outline';
  return 'notifications-outline';
}

/**
 * Where a row goes when it is tapped, or null when it is only news.
 *
 * A ReUse message carries its `thread_id` in `data` (the trigger in migration 195 wrote
 * it), so the tap lands in the conversation that caused the notification instead of at the
 * top of the hub. An offer lands on the listing it is about.
 *
 * An order notification lands on the order **when the row says which order** — `190` and
 * `199` both write `data.order_id`. It used to be a tap that only marked itself read, and
 * that was right while the rows carried no id: a destination invented from nothing is worse
 * than none. The seven lifecycle pushes written by `order-lifecycle` still carry no id, so
 * they still land nowhere — that is a trade of the old writer, not a rule.
 */
function routeFor(row: NotificationRow): { screen: string; params: Record<string, string> } | null {
  const data = row.data ?? {};
  const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);
  if (row.kind === 'reuse_chat') {
    const threadId = str(data.thread_id);
    return threadId ? { screen: 'ReUseChat', params: { threadId, listingTitle: row.title } } : null;
  }
  if (row.kind === 'reuse_offer') {
    const listingId = str(data.listing_id);
    return listingId ? { screen: 'ReUse', params: { listingId } } : null;
  }
  if (row.kind === 'order') {
    const orderId = str(data.order_id);
    return orderId ? { screen: 'OrderTracking', params: { orderId } } : null;
  }
  return null;
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return 'abhi';
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ghante`;
  const days = Math.round(hours / 24);
  return `${days} din`;
}

export const NotificationCenterScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  const setUnreadCount = useAppStore((s) => s.setUnreadNotificationCount);
  const t = getTranslation(useAppStore((s) => s.language));

  const syncUnread = useCallback(
    (list: NotificationRow[]) => {
      setUnreadCount(list.filter((r) => r.read_at === null).length);
    },
    [setUnreadCount],
  );

  const notifications = useAsyncData<NotificationRow[]>({
    initial: [],
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      // throwOnError: a PostgREST failure becomes a rejected promise carrying
      // the server's own message ("permission denied for table notifications"),
      // which is the line support needs. Without it the call resolves with
      // { error } and the hook would never see the failure.
      const { data } = await supabase
        .from('notifications')
        .select('id, kind, title, body, data, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(60)
        .throwOnError();
      const list = (data ?? []) as NotificationRow[];
      syncUnread(list);
      return list;
    }, [syncUnread]),
  });
  const rows = notifications.data;
  const loading = notifications.loading;
  const errorMsg = notifications.error;
  const setRows = notifications.setData;

  /*
   * Both writes below are optimistic: the row is shown read before the server agrees.
   * That is the right feel, but the *result* used to be discarded — so a rejected write
   * (offline, a revoked GRANT, a 401 on an expired token) left the list and the bell
   * badge saying "read" while the server still had it unread, and the next open
   * silently put it back. Reverting on failure is the only version that tells the truth:
   * no new copy, no toast the user has to dismiss, and the badge stays a count of what
   * the server actually holds.
   */
  const markRead = async (row: NotificationRow) => {
    if (row.read_at !== null) return;
    const nowIso = new Date().toISOString();
    const next = rows.map((r) => (r.id === row.id ? { ...r, read_at: nowIso } : r));
    setRows(next);
    syncUnread(next);
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: nowIso })
      .eq('id', row.id);
    if (error) {
      /* Revert only this row: another markRead may have landed meanwhile, and
       * restoring the whole snapshot would undo a write that did succeed. */
      const reverted = (notifications.data ?? []).map((r) =>
        r.id === row.id ? { ...r, read_at: null } : r,
      );
      setRows(reverted);
      syncUnread(reverted);
      log.warn('[notifications] mark-read was refused:', error.message);
    }
  };

  const markAllRead = async () => {
    const nowIso = new Date().toISOString();
    const before = rows;
    const next = rows.map((r) => ({ ...r, read_at: r.read_at ?? nowIso }));
    setRows(next);
    syncUnread(next);
    const { error } = await supabase
      .from('notifications')
      .update({ read_at: nowIso })
      .is('read_at', null);
    if (error) {
      setRows(before);
      syncUnread(before);
      log.warn('[notifications] mark-all-read was refused:', error.message);
    }
  };

  const unread = rows.filter((r) => r.read_at === null).length;
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await notifications.reload();
    } finally {
      setRefreshing(false);
    }
  }, [notifications]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]}>
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs');
          }}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.notifTitle}</Text>
        {unread > 0 && (
          <Pressable
            onPress={markAllRead}
            accessibilityRole="button"
            accessibilityLabel={t.notifMarkAll}
            style={styles.markAllBtn}
          >
            <Text style={[styles.markAllText, { color: BRAND_COLORS.goldInkDeep }]}>
              I have read this
            </Text>
          </Pressable>
        )}
      </View>

      {errorMsg ? (
        <ErrorRetryBanner
          message={errorMsg}
          retryLabel={t.retryBtn}
          onRetry={() => void notifications.reload()}
          mode="light"
        />
      ) : null}

      <ScrollView
        contentContainerStyle={styles.listWrap}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={BRAND_COLORS.goldInkDeep}
          />
        }
      >
        {loading ? (
          <LoadingSkeleton rows={5} mode="light" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="notifications-off-outline"
            title="All quiet"
            subtitle="No notifications yet. Order updates will appear here."
            mode="light"
          />
        ) : (
          rows.map((row) => {
            const isUnread = row.read_at === null;
            return (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel={row.title}
                onPress={() => {
                  void markRead(row);
                  const route = routeFor(row);
                  if (!route) return;
                  if (route.screen === 'ReUseChat') {
                    navigation.navigate('ReUseChat', {
                      threadId: route.params.threadId,
                      listingTitle: route.params.listingTitle,
                    });
                  } else if (route.screen === 'OrderTracking') {
                    navigation.navigate('OrderTracking', { orderId: route.params.orderId });
                  } else {
                    navigation.navigate('ReUse', { listingId: route.params.listingId });
                  }
                }}
                style={[
                  styles.item,
                  {
                    backgroundColor: isUnread ? surface.surface2 : surface.surface1,
                    borderColor: isUnread ? BRAND_COLORS.goldenYellow : surface.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: isUnread ? brandAlpha(0.16) : surface.surface1 },
                  ]}
                >
                  <Ionicons
                    name={iconForKind(row.kind)}
                    size={20}
                    color={isUnread ? BRAND_COLORS.goldInkDeep : surface.textSecondary}
                  />
                </View>
                <View style={styles.itemBody}>
                  <View style={styles.itemTopRow}>
                    <Text
                      numberOfLines={1}
                      style={[styles.itemTitle, { color: surface.textPrimary }]}
                    >
                      {row.title}
                    </Text>
                    <Text style={[styles.itemTime, { color: surface.textMuted }]}>
                      {relativeTime(row.created_at)}
                    </Text>
                  </View>
                  {row.body ? (
                    <Text
                      numberOfLines={2}
                      style={[styles.itemBodyText, { color: surface.textSecondary }]}
                    >
                      {row.body}
                    </Text>
                  ) : null}
                </View>
                {isUnread && <View style={styles.unreadDot} />}
              </Pressable>
            );
          })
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
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '800', flex: 1 },
  markAllBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  markAllText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  listWrap: { padding: SPACING.screenPadding, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    ...elevatedCardSurface('card'),
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: { flex: 1, gap: 3 },
  itemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  itemTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '700', flexShrink: 1 },
  itemTime: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  itemBodyText: { fontSize: TYPOGRAPHY.bodySm.fontSize, lineHeight: 17 },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
});
