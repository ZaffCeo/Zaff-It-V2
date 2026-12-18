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
import { filterListings, sortByDistance, type ReuseListing } from '@/core/reuse/reuseModel';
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
      {/*
        Full-bleed, edge to edge, and the artwork is *positioned*, not laid out.

        Rounds 119–125 put the picture inside a flex row next to the arrow disc: a
        `flex: 1` child with `height: '100%'` inside a row whose cross axis was centred,
        which is a zero-height box in both React Native and its web renderer. The card
        stayed white and the wordmark never appeared — the founder's "banner white hi aa
        raha hai" was exactly that. An absolutely-filled image inside a wrapper that owns
        the ratio cannot collapse, so the art renders on every surface.
      */}
      <Image source={REUSE_BANNER} style={styles.bannerArt} contentFit="contain" />
      <View style={styles.bannerGo}>
        <Ionicons name="arrow-forward" size={20} color={WARM.surface} />
      </View>
    </Pressable>
  );
};

/**
 * The block the home screen mounts: one frame around the banner, the door and the rails.
 *
 * The founder's sample put them in a single card, and the reason is not decoration. Two
 * separate white surfaces 8 dp apart read as two sections, and the "View all" line between
 * them floated in dead space. One frame says "this is ReUse" the way a shop's window says
 * it: the artwork is the sign, the rails are the shelf behind the glass.
 */
export const ReuseBlock: React.FC = () => (
  <View style={styles.block}>
    <ReuseBanner />
    <ReuseRail />
  </View>
);

/* How many cards one rail shows before the hub takes over. The founder's sample shows a
 * rail that ends at the "View all" door, so this stays a scroll of things, not a grid. */
const RAIL_LIMIT = 8;

type RailTone = 'sale' | 'rent';

/**
 * One rail of the home block.
 *
 * The founder's sample (2026-12-18) fixed the card's anatomy, and it is different from the
 * hub's grid card on purpose: here the customer is *skimming*, so the card is horizontal —
 * a colour spine (green for sale, amber for rent), the picture, then title, a chip that
 * says which of the two verbs this is, and the number. The hub's card is read with the
 * thumb; this one is read at a glance while scrolling for groceries.
 */
const Rail: React.FC<{
  rows: Array<ReuseListing & { km?: number | null }>;
  tone: RailTone;
  chip: string;
  priceOf: (listing: ReuseListing) => string;
  onOpen: (listing: ReuseListing) => void;
  label: string;
}> = ({ rows, tone, chip, priceOf, onOpen, label }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={styles.rail}
    accessibilityLabel={label}
  >
    {rows.map((listing) => {
      const photo = firstAsset(listing.image_paths) ?? listing.image_url;
      const price = priceOf(listing);
      return (
        <Pressable
          key={listing.id}
          onPress={() => onOpen(listing)}
          accessibilityRole="button"
          accessibilityLabel={`${listing.title}, ${chip}, ${price}`}
          style={styles.card}
        >
          <View style={[styles.cardSpine, tone === 'rent' ? styles.spineRent : styles.spineSale]} />
          <View style={styles.cardPhoto}>
            {photo ? (
              <Image source={{ uri: photo }} style={styles.cardPhotoImg} contentFit="cover" />
            ) : (
              <ReuseGlyphTile categorySlug={listing.category_slug} size={44} />
            )}
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {listing.title}
            </Text>
            <View style={[styles.chip, tone === 'rent' ? styles.chipRent : styles.chipSale]}>
              <Text
                style={[
                  styles.chipText,
                  tone === 'rent' ? styles.chipRentText : styles.chipSaleText,
                ]}
                numberOfLines={1}
              >
                {chip}
              </Text>
            </View>
            <Text style={styles.cardPrice} numberOfLines={1}>
              {price}
            </Text>
          </View>
        </Pressable>
      );
    })}
  </ScrollView>
);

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

  const sale = filterListings(items, 'buy').slice(0, RAIL_LIMIT);
  const rent = filterListings(items, 'rent').slice(0, RAIL_LIMIT);
  const open = (listing: ReuseListing) => navigation.navigate('ReUse', { listingId: listing.id });

  /*
   * One door, above the rails, on the right — the founder's sample.
   *
   * The two rails used to carry a heading each ("Used items" / "Rented items") plus their
   * own "See all". Three labels for two rows of six cards, and the labels repeated what
   * the chips on the cards now say. The sample replaces all of it with one "View all", and
   * the chip on each card answers the only question the headings answered.
   */
  return (
    <>
      <View style={styles.doorRow}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t.reuseViewAllLabel}
          onPress={() => navigation.navigate('ReUse')}
          hitSlop={10}
          style={styles.door}
        >
          <Text style={styles.doorText}>{t.reuseViewAll}</Text>
          <Ionicons name="chevron-forward" size={13} color={WARM.leaf} />
        </Pressable>
      </View>

      {sale.length > 0 ? (
        <Rail
          rows={sale}
          tone="sale"
          chip={t.reuseChipForSale}
          priceOf={priceOf}
          onOpen={open}
          label={t.reuseChipForSale}
        />
      ) : null}
      {rent.length > 0 ? (
        <Rail
          rows={rent}
          tone="rent"
          chip={t.reuseChipForRent}
          priceOf={priceOf}
          onOpen={open}
          label={t.reuseChipForRent}
        />
      ) : null}
    </>
  );
};
