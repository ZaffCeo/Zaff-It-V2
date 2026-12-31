/**
 * The seller behind the listing: name, how long on Zaff-It, finished deals, rating,
 * recent reviews and what else they have live right now.
 *
 * ## Why this exists
 *
 * A marketplace where every listing is anonymous is a list of things, not a place
 * where strangers meet safely. The "more from this seller" rail already hinted at a
 * person; this sheet answers the three questions a buyer asks before sending an
 * offer — is this someone real, have they finished deals before, and what did the
 * last person say.
 *
 * ## Where the truth lives
 *
 * The numbers come from `reuse_seller_profile(seller_id)` (migration 253): a
 * SECURITY DEFINER call because `profiles` is own-or-admin (001) and a buyer has to
 * read somebody else's name. Only finished (`released`) deals count as "deals done",
 * so a deal that never reached a handover is not reputation. Reviews shown are the
 * five newest. Listings are fetched directly — `reuse_listings` is public for
 * `active` rows.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { firstAsset } from '@zaff-it/shared/media';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { priceLine, type ReuseListing } from '@/core/reuse/reuseModel';
import {
  filledStars,
  parseSellerProfile,
  prettyDate,
  reviewTagLabel,
  type ReuseReviewTag,
  type SellerProfile,
} from '@/core/reuse/final/reuseFinal';
import { sellerStyles as S } from './reuseSellerStyles';
import { UgcSafetyBar } from '@/features/ugc/UgcSafetyControls';

const LISTING_COLUMNS =
  'id, seller_id, title, category_slug, deal, area, condition, price_paise, rent_per_day_paise, deposit_paise, image_url, image_paths, verified_neighbor, doorstep_check, delivery_mode, created_at';

export type ReuseSellerSheetProps = {
  visible: boolean;
  sellerId: string | null;
  onClose: () => void;
  /** The seller's other listing the customer tapped. The caller opens it. */
  onPick: (listing: ReuseListing) => void;
};

export const ReuseSellerSheet: React.FC<ReuseSellerSheetProps> = ({
  visible,
  sellerId,
  onClose,
  onPick,
}) => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [listings, setListings] = useState<ReuseListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!sellerId || !isSupabaseConfigured()) {
      setFailed(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    const [profileReply, listingReply] = await Promise.all([
      withTimeout(supabase.rpc('reuse_seller_profile', { p_seller_id: sellerId })).catch(
        () => null,
      ),
      withTimeout(
        supabase
          .from('reuse_listings')
          .select(LISTING_COLUMNS)
          .eq('seller_id', sellerId)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(20),
      ).catch(() => null),
    ]);
    setLoading(false);
    const profileData = profileReply === null || profileReply.error ? null : profileReply.data;
    const parsed = parseSellerProfile(profileData);
    setProfile(parsed);
    setFailed(!parsed.found);
    const rows =
      listingReply === null || listingReply.error
        ? []
        : ((listingReply.data ?? []) as unknown as ReuseListing[]);
    setListings(rows);
  }, [sellerId]);

  useEffect(() => {
    if (!visible) return;
    setProfile(null);
    setListings([]);
    void load();
  }, [visible, load]);

  const rupees = (paise: number) => formatINR(paise, { trimZeros: true });
  const tagLabels: Record<ReuseReviewTag, string> = {
    on_time: t.reuseReviewTagOnTime,
    as_described: t.reuseReviewTagAsDescribed,
    polite: t.reuseReviewTagPolite,
    careful: t.reuseReviewTagCareful,
  };
  const stars = filledStars(profile?.rating_avg ?? null);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={S.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={S.head}>
          <Text style={S.headTitle}>{profile?.name || t.reuseSellerSheetTitle}</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t.reuseClose}
            style={S.iconBtn}
          >
            <Ionicons name="close" size={22} color={WARM.ink} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={WARM.cta} style={{ marginTop: 32 }} />
        ) : failed || !profile?.found ? (
          <View style={S.empty}>
            <Text style={S.emptyTitle}>{t.reuseSellerLoadFailed}</Text>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              accessibilityLabel={t.retryBtn}
              style={S.primaryBtn}
            >
              <Text style={S.primaryBtnText}>{t.retryBtn}</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView contentContainerStyle={S.scroll}>
            <View style={S.profileHead}>
              <Text style={S.profileName}>{profile.name}</Text>
              {profile.member_since ? (
                <Text style={S.profileMeta}>
                  {t.reuseSellerSince.replace('{date}', prettyDate(profile.member_since, language))}
                </Text>
              ) : null}
              <Text style={S.profileMeta}>
                {t.reuseSellerDealsDone.replace('{n}', String(profile.deals_done ?? 0))}
              </Text>
              {profile.rating_avg !== null && profile.rating_avg !== undefined ? (
                <>
                  <View style={S.starRow}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Ionicons
                        key={n}
                        name={n <= stars ? 'star' : 'star-outline'}
                        size={16}
                        color={WARM.cta}
                      />
                    ))}
                  </View>
                  <Text
                    style={S.profileMeta}
                    accessibilityLabel={t.reuseSellerRating.replace(
                      '{rating}',
                      String(profile.rating_avg),
                    )}
                  >
                    {profile.rating_avg} · {profile.review_count ?? 0}
                  </Text>
                </>
              ) : (
                <Text style={S.profileMeta}>{t.reuseSellerNoReviews}</Text>
              )}
              {userId && sellerId && sellerId !== userId ? (
                <UgcSafetyBar
                  surface="reuse_seller"
                  targetRefId={sellerId}
                  targetUserId={sellerId}
                  onBlocked={onClose}
                />
              ) : null}
            </View>

            {(profile.review_count ?? 0) > 0 ? (
              <>
                <Text style={S.sectionTitle}>{t.reuseSellerReviewsTitle}</Text>
                {(profile.recent ?? []).map((review, index) => (
                  <View key={`${review.created_at}-${index}`} style={S.reviewCard}>
                    <View style={S.reviewTop}>
                      <Text style={S.reviewName} numberOfLines={1}>
                        {review.reviewer_name || t.reuseSellerSheetTitle}
                      </Text>
                      <Text style={S.profileMeta}>
                        {[1, 2, 3, 4, 5]
                          .slice(0, review.rating)
                          .map(() => '★')
                          .join('')}
                      </Text>
                    </View>
                    {(review.tags ?? []).length > 0 ? (
                      <Text style={S.profileMeta}>
                        {(review.tags ?? [])
                          .map((tag) => reviewTagLabel(tag, tagLabels))
                          .join(' · ')}
                      </Text>
                    ) : null}
                    {review.body ? <Text style={S.reviewBody}>{review.body}</Text> : null}
                    <Text style={S.profileMeta}>
                      {prettyDate(review.created_at.slice(0, 10), language)}
                    </Text>
                  </View>
                ))}
              </>
            ) : null}

            <Text style={S.sectionTitle}>
              {t.reuseSellerOthers.replace('{count}', String(listings.length))}
            </Text>
            {listings.length === 0 ? (
              <Text style={S.emptyTitle}>{t.reuseSellerNoListings}</Text>
            ) : (
              listings.map((listing) => {
                const photo = firstAsset(listing.image_paths) ?? listing.image_url;
                const price = priceLine(listing, rupees, t.reusePerDay, t.reuseDeposit);
                return (
                  <Pressable
                    key={listing.id}
                    onPress={() => onPick(listing)}
                    accessibilityRole="button"
                    accessibilityLabel={listing.title}
                    style={S.row}
                  >
                    <View style={S.rowPhoto}>
                      {photo ? (
                        <Image
                          source={{ uri: photo }}
                          style={S.rowPhotoImg}
                          contentFit="cover"
                          accessible={false}
                        />
                      ) : (
                        <Ionicons name="image-outline" size={20} color={WARM.faint} />
                      )}
                    </View>
                    <View style={S.rowBody}>
                      <Text style={S.rowTitle} numberOfLines={2}>
                        {listing.title}
                      </Text>
                      {price ? <Text style={S.rowMeta}>{price.primary}</Text> : null}
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
};
