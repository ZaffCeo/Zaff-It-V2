/**
 * Chats — the customer's ReUse conversations, newest first.
 *
 * ## What this lists, and why
 *
 * One row per thread: the thing being discussed, the last thing said, and when. A thread
 * is `(listing, buyer)` (migration 194), so the same row is "the cycle I asked about" for
 * the buyer and "the buyer who asked about my cycle" for the seller — which is why the
 * screen does not label the other party with a name it does not have: listings carry no
 * seller name, and inventing one ("Seller") is a word that tells nobody anything. The
 * photograph and the item title are the identity here, exactly as they are in the grid.
 *
 * ## What it refuses to show
 *
 * No unread count and no read receipts: this app has no read model for ReUse messages, and
 * a badge that only ever counts up is a lie that trains customers to ignore badges. The
 * rows are ordered by `last_message_at`, which the database maintains on insert.
 *
 * ## Tap
 *
 * Every row opens the thread. A list of conversations you cannot open would be the exact
 * dead tap this feature has been avoiding since it was a segmented pill.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '@/components/LocalizedText';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';
import { firstAsset } from '@zaff-it/shared/media';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { previewOf, sortThreadsByRecency } from '@/core/reuse/threads';
import { ReuseGlyphTile } from '@/features/reuse/components/ReuseGlyphTile';
import { useUserBlocksStore } from '@/features/ugc/userBlocksStore';
import type { CustomerStackParamList } from '@/navigation/types';

type ThreadRow = {
  id: string;
  buyer_id: string;
  seller_id: string;
  last_message_at: string;
  reuse_listings: {
    title: string;
    category_slug: string;
    image_url: string | null;
    image_paths: string[] | null;
  } | null;
};

const COLUMNS =
  'id, listing_id, buyer_id, seller_id, last_message_at, reuse_listings(title, category_slug, image_url, image_paths)';

/** Fetch threads and the newest message of each, in two reads rather than N. */
async function fetchThreads(
  userId: string | null,
): Promise<Array<{ thread: ThreadRow; last: string | null }>> {
  if (!isSupabaseConfigured() || !userId) return [];

  const threadsReply = await withTimeout(
    supabase
      .from('reuse_threads')
      .select(COLUMNS)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('last_message_at', { ascending: false })
      .limit(50),
  ).catch(() => null);
  if (!threadsReply || threadsReply.error) return [];

  const threads = sortThreadsByRecency((threadsReply.data ?? []) as unknown as ThreadRow[]);
  if (threads.length === 0) return [];

  const ids = threads.map((row) => row.id);
  const messagesReply = await withTimeout(
    supabase
      .from('reuse_chat_messages')
      .select('thread_id, body, created_at')
      .in('thread_id', ids)
      .order('created_at', { ascending: false })
      .limit(300),
  ).catch(() => null);

  const lastByThread = new Map<string, string>();
  for (const row of (messagesReply?.data ?? []) as Array<{ thread_id: string; body: string }>) {
    /* Newest first, so the first row seen for a thread is its last message. */
    if (!lastByThread.has(row.thread_id)) lastByThread.set(row.thread_id, row.body);
  }

  return threads.map((thread) => ({ thread, last: lastByThread.get(thread.id) ?? null }));
}

export const ReuseChatsPane: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const blockedUserIds = useUserBlocksStore((s) => s.blockedUserIds);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const [rows, setRows] = useState<Array<{ thread: ThreadRow; last: string | null }>>([]);
  const [loading, setLoading] = useState(true);

  const visibleRows = rows.filter(({ thread }) => {
    const peerId = thread.buyer_id === userId ? thread.seller_id : thread.buyer_id;
    return !blockedUserIds.includes(peerId);
  });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const fetched = await fetchThreads(userId);
      if (!alive) return;
      setRows(fetched);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  if (loading) {
    return <ActivityIndicator color={WARM.cta} style={{ marginTop: SPACING.xl }} />;
  }

  if (visibleRows.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.emptyWrap}>
        <View style={styles.empty}>
          <Ionicons name="chatbubbles-outline" size={30} color={WARM.faint} />
          <Text style={styles.emptyTitle}>{t.reuseChatsEmptyTitle}</Text>
          <Text style={styles.emptyBody}>{t.reuseChatsEmptyBody}</Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      {visibleRows.map(({ thread, last }) => {
        const listing = thread.reuse_listings;
        const photo = firstAsset(listing?.image_paths ?? []) ?? listing?.image_url ?? null;
        return (
          <Pressable
            key={thread.id}
            accessibilityRole="button"
            accessibilityLabel={listing?.title ?? t.reuseChatsEmptyTitle}
            onPress={() =>
              navigation.navigate('ReUseChat', {
                threadId: thread.id,
                listingTitle: listing?.title ?? '',
              })
            }
            style={styles.row}
          >
            <View style={styles.thumb}>
              {photo ? (
                <Image source={{ uri: photo }} style={styles.thumbImg} contentFit="cover" />
              ) : (
                <ReuseGlyphTile categorySlug={listing?.category_slug ?? 'other'} size={56} />
              )}
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {listing?.title ?? ''}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {previewOf(last, t.reuseChatEmpty)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={WARM.faint} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  list: { padding: SPACING.screenPadding, gap: SPACING.sm, paddingBottom: SPACING.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.sm,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: RADII.md,
    overflow: 'hidden',
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: { width: '100%', height: '100%' },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  rowMeta: { ...TYPOGRAPHY.captionMin, color: WARM.muted },
  emptyWrap: { flexGrow: 1 },
  empty: { alignItems: 'center', gap: SPACING.sm, padding: SPACING.xl, marginTop: SPACING.xl },
  emptyTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink, textAlign: 'center' },
  emptyBody: {
    ...TYPOGRAPHY.bodySm,
    color: WARM.muted,
    textAlign: 'center',
    maxWidth: 300,
  },
});
