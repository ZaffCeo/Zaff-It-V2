/**
 * Chats — the deals this customer is part of, and the way in to the hub's conversations.
 *
 * ## What is real here today, and what is not
 *
 * The tables for a conversation shipped with the feature (`reuse_deals`, and
 * `reuse_chat_messages` with the masked-text rule), but the thread screen itself has not
 * been built yet. So this pane reads the customer's *deals* — the rows a conversation
 * hangs off — and says so plainly when there are none. It does not invent a conversation
 * list out of offers that were never answered, and it does not render a message box that
 * cannot send.
 *
 * That is the honest version of "coming soon": a real list that is empty because nothing
 * has happened yet, instead of a placeholder pretending to be a feature.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { firstAsset } from '@zaff-it/shared/media';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { postedDaysAgo } from '@/core/reuse/reuseModel';
import { ReuseGlyphTile } from '@/features/reuse/components/ReuseGlyphTile';

type DealRow = {
  id: string;
  deal_kind: string;
  amount_paise: number;
  created_at: string;
  listing_id: string;
  reuse_listings: {
    title: string;
    category_slug: string;
    image_url: string | null;
    image_paths: string[] | null;
  } | null;
};

const COLUMNS =
  'id, listing_id, deal_kind, amount_paise, created_at, reuse_listings(title, category_slug, image_url, image_paths)';

/** The customer's deals, newest first. Signed out (or offline) is an empty list. */
async function fetchDeals(userId: string | null): Promise<DealRow[]> {
  if (!isSupabaseConfigured() || !userId) return [];
  const reply = await withTimeout(
    supabase
      .from('reuse_deals')
      .select(COLUMNS)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(50),
  ).catch(() => null);
  if (!reply || reply.error) return [];
  return (reply.data ?? []) as unknown as DealRow[];
}

export const ReuseChatsPane: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const [rows, setRows] = useState<DealRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    /* Fetch, then set: state changes only after the await, never synchronously inside
     * the effect. */
    let alive = true;
    void (async () => {
      const rows = await fetchDeals(userId);
      if (!alive) return;
      setRows(rows);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  if (loading) {
    return <ActivityIndicator color={WARM.cta} style={{ marginTop: SPACING.xl }} />;
  }

  if (rows.length === 0) {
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
      {rows.map((row) => {
        const listing = row.reuse_listings;
        const photo = firstAsset(listing?.image_paths ?? []) ?? listing?.image_url ?? null;
        const age = postedDaysAgo(row.created_at);
        return (
          <View key={row.id} style={styles.row}>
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
                {formatINR(row.amount_paise, { trimZeros: true })}
                {age === null
                  ? ''
                  : age === 0
                    ? ` · ${t.reusePostedToday}`
                    : ` · ${t.reusePostedDaysAgo.replace('{n}', String(age))}`}
              </Text>
            </View>
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={WARM.muted} />
          </View>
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
