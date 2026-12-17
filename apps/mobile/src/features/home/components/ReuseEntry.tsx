/**
 * The two pieces of Zaff ReUse that live on the home screen: the founder's banner
 * between grocery sections, and the two rails under it.
 *
 * ## Why a banner and a rail, and not a category tile
 *
 * A category tile says "there is a section". A banner plus three real things to buy
 * says "your neighbour is selling an iPhone for ₹32,000, two kilometres away" — which is
 * the only reason anyone taps. The rail is the argument; the banner is the door.
 *
 * ## What the rail will not do
 *
 * It shows what is *actually near and actually confirmed*: only `active` listings, only
 * ones confirmed in the last 48 hours (the seller's "still there" tap), nearest first.
 * No boosting, no paid placement — the sort lives in `reuseModel.sortByDistance`, and
 * the only thing that moves a card up is being closer to the customer.
 *
 * When nobody nearby has listed anything, the rail does not render at all: an empty
 * rail with a "View all" arrow is a promise the marketplace cannot keep yet.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ReuseGlyphTile } from '@/features/reuse/components/ReuseGlyphTile';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { firstAsset } from '@zaff-it/shared/media';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  distanceLabel,
  filterListings,
  listingBadge,
  sortByDistance,
  type ReuseListing,
} from '@/core/reuse/reuseModel';
import { useNearbyOrigin } from '@/core/location/useNearbyOrigin';
import { styles } from './reuseEntryStyles';

const COLUMNS =
  'id, seller_id, title, description, category_slug, deal, area, condition, price_paise, rent_per_day_paise, deposit_paise, image_url, image_paths, verified_neighbor, doorstep_check, latitude, longitude, created_at';

/* The founder's own banner, cut from their sheet by `tools/reuse-banner/cut.py`
 * (no infinity mark, tight frame, ground keyed to transparency). */
const REUSE_BANNER = require('../../../../assets/reuse/reuse-banner.webp');

export const ReuseBanner: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const t = getTranslation(language);

  /*
   * The founder's artwork *is* the banner now.
   *
   * This used to be a pill drawn in code: an "∞" glyph in a green disc, the words
   * "Zaff ReUse" typed in the body face, a subtitle and a green "Explore" chip — three
   * pieces of type and a CTA saying what the picture already says. The founder's art
   * carries the wordmark, the strapline and the mascot, so the card carries the art and
   * one arrow, and nothing repeats it in words. It keeps the art's own ratio instead of
   * cropping a cheetah's ears off, which means the banner is taller than the old pill
   * and says something.
   */
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.reuseBannerLabel}
      onPress={() => navigation.navigate('ReUse')}
      style={({ pressed }) => [styles.banner, pressed ? styles.bannerPressed : null]}
    >
      <View style={styles.bannerArt}>
        <Image source={REUSE_BANNER} style={styles.bannerArtImage} contentFit="contain" />
      </View>
      <View style={styles.bannerGo}>
        <Ionicons name="arrow-forward" size={16} color={WARM.surface} />
      </View>
    </Pressable>
  );
};

/* How many cards one rail shows before "See all" takes over. */
const RAIL_LIMIT = 10;

export const ReuseRail: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const t = getTranslation(language);
  const origin = useNearbyOrigin();
  const [items, setItems] = useState<Array<ReuseListing & { km: number | null }>>([]);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const { data } = await supabase
      .from('reuse_listings')
      .select(COLUMNS)
      .eq('status', 'active')
      /* The 48-hour rule, applied at read time as well as by the cron: a listing the
       * seller has not re-confirmed must not appear even if the sweep has not run. */
      .gte('confirmed_at', new Date(Date.now() - 48 * 3600 * 1000).toISOString())
      .order('confirmed_at', { ascending: false })
      .limit(24);
    const rows = (data ?? []) as unknown as ReuseListing[];
    /* Keep a wider pool than one rail shows: the list is split into "for sale" and
     * "for rent" below, so a single cap of 8 used to starve whichever half sat
     * further away. Each rail caps itself instead. */
    setItems(sortByDistance(rows, origin).slice(0, 20));
  }, [origin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (items.length === 0) return null;

  const priceOf = (listing: ReuseListing) =>
    listing.deal === 'rent' && listing.rent_per_day_paise !== null
      ? t.reusePerDay.replace('{price}', formatINR(listing.rent_per_day_paise, { trimZeros: true }))
      : listing.price_paise !== null
        ? formatINR(listing.price_paise, { trimZeros: true })
        : '';

  const badgeText = (badge: ReturnType<typeof listingBadge>) =>
    ({
      verified: t.reuseBadgeVerified,
      doorstep: t.reuseBadgeDoorstep,
      rent: t.reuseBadgeRent,
      new: t.reuseConditionNew,
      like_new: t.reuseConditionLikeNew,
      good: t.reuseConditionGood,
      fair: t.reuseConditionFair,
    })[badge];

  const renderRail = (title: string, rows: (ReuseListing & { km?: number | null })[]) =>
    rows.length === 0 ? null : (
      <View style={styles.railSection}>
        <View style={styles.railHead}>
          <Text style={styles.railTitle}>{title}</Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t.reuseViewAllLabel}
            onPress={() => navigation.navigate('ReUse')}
            hitSlop={8}
          >
            <Text style={styles.railLink}>
              {t.reuseViewAll} <Text style={styles.railLinkArrow}>›</Text>
            </Text>
          </Pressable>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        >
          {rows.map((listing) => {
            const km = distanceLabel(listing.km ?? null, t.reuseMetres, t.reuseKilometres);
            const badge = listingBadge(listing);
            const photo = firstAsset(listing.image_paths) ?? listing.image_url;
            return (
              /* The item sheet exists now, so the card opens it: the hub receives the
               * listing id and puts that listing's sheet in front of the customer. A rail
               * card that does nothing was the honest choice while there was nowhere to
               * go; now that there is, doing nothing would just be a dead tap target. */
              <Pressable
                key={listing.id}
                onPress={() => navigation.navigate('ReUse', { listingId: listing.id })}
                accessibilityRole="button"
                accessibilityLabel={`${listing.title}, ${priceOf(listing)}`}
                style={styles.railCard}
              >
                <View style={styles.railPhoto}>
                  {photo ? (
                    <Image source={{ uri: photo }} style={styles.railPhotoImg} contentFit="cover" />
                  ) : (
                    <ReuseGlyphTile categorySlug={listing.category_slug} size={92} />
                  )}
                  {/*
                    The price sits *on* the photograph, in a white chip.

                    Two reasons. The card lost a whole line by moving it up here, which
                    is most of the height the founder asked to save; and on a rail of
                    strangers' things the number a person scans for is the price, so it
                    belongs in the first place the eye lands, not the fourth.
                  */}
                  <View style={styles.railPriceChip}>
                    <Text style={styles.railPriceText} numberOfLines={1}>
                      {priceOf(listing)}
                    </Text>
                  </View>
                  <View style={styles.railBadge}>
                    <Text style={styles.railBadgeText} numberOfLines={1}>
                      {badgeText(badge)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.railName} numberOfLines={2}>
                  {listing.title}
                </Text>
                {km ? (
                  <View style={styles.railDistanceRow}>
                    <Ionicons name="location-outline" size={10} color={WARM.muted} />
                    <Text style={styles.railDistance} numberOfLines={1}>
                      {km}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.reuseViewAllLabel}
            onPress={() => navigation.navigate('ReUse')}
            style={styles.railEnd}
          >
            <View style={styles.railEndDisc}>
              <Ionicons name="arrow-forward" size={20} color={WARM.surface} />
            </View>
            <Text style={styles.railEndText}>{t.reuseViewAll}</Text>
          </Pressable>
        </ScrollView>
      </View>
    );

  /*
   * Two rails, not one. A bike for ₹2,400 and a camera at ₹350 a day are not the same
   * decision: the first is a purchase, the second is a rental with a deposit, and mixing
   * them into "used & rent nearby" made the customer read every card to find out which.
   * `both` listings appear in both rails on purpose - the seller said yes to either.
   */
  return (
    <>
      {renderRail(t.reuseUsedTitle, filterListings(items, 'buy').slice(0, RAIL_LIMIT))}
      {renderRail(t.reuseRentTitle, filterListings(items, 'rent').slice(0, RAIL_LIMIT))}
    </>
  );
};
