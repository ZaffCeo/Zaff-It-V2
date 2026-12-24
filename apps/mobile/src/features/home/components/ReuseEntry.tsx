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
 * ones confirmed in the last 48 hours (the seller's "still there" tap) — except the
 * platform's own demo shelf (`is_demo`), which nobody re-confirms and which would
 * otherwise take the whole rail down with it — nearest first.
 * No boosting, no paid placement — the sort lives in `reuseModel.sortByDistance`, and
 * the only thing that moves a card up is being closer to the customer.
 *
 * When nobody nearby has listed anything, the rail does not render at all: an empty
 * rail with a "View all" arrow is a promise the marketplace cannot keep yet.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ReuseGlyphTile } from '@/features/reuse/components/ReuseGlyphTile';
import { Text } from '@/components/LocalizedText';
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
import { REUSE_CARD_GAP, REUSE_CARD_W, styles } from './reuseEntryStyles';
import { REUSE_GOLD, REUSE_GREEN_BOTTOM, REUSE_GREEN_TOP } from './reuseBandTheme';

const COLUMNS =
  'id, seller_id, title, description, category_slug, deal, area, condition, price_paise, rent_per_day_paise, deposit_paise, image_url, image_paths, verified_neighbor, doorstep_check, latitude, longitude, confirmed_at, is_demo, created_at';

/* The founder's own banner, cut from their sheet by `tools/reuse-banner/cut.py`
 * (the 2026-12-18 sheet, ground keyed to transparency, trimmed to its ink). */
const REUSE_BANNER = require('../../../../assets/reuse/reuse-banner.webp');

/**
 * The band at the top of the ReUse block: the founder's art, and the door beside it.
 *
 * ```text
 *  Zaff ReUse              ╭───────────╮
 *  BUY · SELL · RENT  mascot │ Explore → │
 *                          ╰───────────╯
 * ```
 *
 * ## Why the artwork is thinner and the door is beside it
 *
 * The founder's round-129 brief, in order: the old banner goes, the new sheet replaces
 * it, it gets **patla** so there is room on the side for an **Explore** button, and the
 * two have to look good together. A hero that owns the full width has nowhere to put a
 * button that is not on top of the cheetah, so the band is a row: the art at 96 dp of its
 * own height (its full 234.6 dp of width), an 8 dp gap, the door. The band is 116 dp tall
 * against the 152 dp the full-width hero took, and the art is not cropped — it is the
 * whole sheet, wordmark, strapline and mascot.
 *
 * ## Why there is no "View all" line under it any more
 *
 * There were two doors to the same room: the "View all ›" link, and nothing else. A
 * labelled button *is* the link, and a second line saying the same thing under a button
 * that already says it is exactly the clutter the founder keeps cutting. The artwork and
 * the door both open the hub; the rails below open listings.
 *
 * ## Why nothing here animates, and the door still feels alive
 *
 * This sits inside the virtualised home feed, where the frame budget belongs to the
 * product rows. So there is no entrance animation and no looping anything: the only
 * motion is the door's own press, one `transform` (a spring-free 0.96 scale) plus a
 * shadow change, both of which the platform composites without touching layout or the JS
 * thread. `transition={null}` on the art is the same argument — a hero that fades in
 * every time the feed recycles it is a hero that flickers while the customer scrolls.
 */
export const ReuseBanner: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const t = getTranslation(language);
  const openHub = () => navigation.navigate('ReUse');

  return (
    <View style={styles.band}>
      {/*
        The art, and the bigger half of the band's tap area.

        The picture is absolutely filled inside a box that owns its height: rounds 119–125
        put the image inside a row as a `flex: 1` child with `height: '100%'`, which is a
        zero-height box on both renderers — the founder's "banner white hi aa raha hai".
        A filled image in a sized box cannot collapse.
      */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.reuseBannerLabel}
        onPress={openHub}
        style={({ pressed }) => [styles.bandArt, pressed ? styles.bandArtPressed : null]}
      >
        <Image
          source={REUSE_BANNER}
          style={styles.bandArtImage}
          contentFit="contain"
          /* Left-aligned inside the flexible box: any slack belongs next to the door,
           * not to the page's gutter — the wordmark hugs the screen's own padding. */
          contentPosition="left center"
          transition={null}
          cachePolicy="memory-disk"
          accessibilityLabel={t.reuseBannerLabel}
        />
      </Pressable>

      {/*
        The door.

        Green from the art's own wordmark, ringed in the gold of its "BUY" dot, and
        labelled in the customer's language (`reuseExplore`: Explore / Dekhein / देखें /
        देखो). A gradient layer rather than a flat fill so the pill has a lit top edge, and
        a warm-ink shadow so it stands off the paper instead of being printed on it.
      */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.reuseViewAllLabel}
        onPress={openHub}
        hitSlop={6}
        style={({ pressed }) => [styles.explore, pressed ? styles.explorePressed : null]}
      >
        <LinearGradient
          colors={[REUSE_GREEN_TOP, REUSE_GREEN_BOTTOM]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, styles.exploreFill]}
          pointerEvents="none"
        />
        <Text style={styles.exploreText} numberOfLines={1}>
          {t.reuseExplore}
        </Text>
        <Ionicons name="arrow-forward" size={14} color={REUSE_GOLD} />
      </Pressable>
    </View>
  );
};

/**
 * The block the home screen mounts: the band, then the rails.
 *
 * Round 127 took the frame off ("Reuse ko ek frame me dalne ke wajah se small ho gaya
 * hai, frame se nikalo") and round 129 took the "View all" line off — the band's own
 * door is the way into the hub now. What is left is a sequence on the page: the founder's
 * band, then the things neighbours are actually selling, with nothing between them.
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
    /* Native momentum, the same setting every other rail on Home uses: the thumb flicks
     * once and the row keeps its own speed instead of the default rubber-band crawl. */
    decelerationRate="fast"
    snapToInterval={REUSE_CARD_W + REUSE_CARD_GAP}
    snapToAlignment="start"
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
          <View style={[styles.cardPhoto, tone === 'rent' ? styles.photoRent : styles.photoSale]}>
            {photo ? (
              /*
               * `recyclingKey` is what stops a rail showing the *previous* listing's
               * photo for a frame when the feed recycles this card, and `transition={null}`
               * stops the new one fading in on top of it: both are visible as flicker
               * during a fast scroll and neither is a style choice.
               */
              <Image
                source={{ uri: photo }}
                style={styles.cardPhotoImg}
                contentFit="cover"
                recyclingKey={listing.id}
                cachePolicy="memory-disk"
                transition={null}
              />
            ) : (
              <ReuseGlyphTile categorySlug={listing.category_slug} size={36} />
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
      .order('confirmed_at', { ascending: false })
      .limit(24);
    const rows = (data ?? []) as unknown as ReuseListing[];
    /* The 48-hour rule, applied at read time as well as by the cron — but now in
     * JS, so the platform's own demo stock (192, `is_demo`) can be exempt from it.
     * Demo rows are the sample shelf, not a seller who stopped answering: the seed
     * went in on 17 Dec and by 19 Dec every card sat outside the window, so the
     * whole rail silently vanished under the banner. Organic listings keep the
     * rule exactly as it was; the server-side pause (reuse_pause_stale_listings,
     * exempted for demos in 208) still runs its own copy.
     */
    const cutoff = Date.now() - 48 * 3600 * 1000;
    const fresh = rows.filter(
      (row) => row.is_demo === true || new Date(row.confirmed_at ?? 0).getTime() >= cutoff,
    );
    /* Keep a wider pool than one rail shows: the list is split into "for sale" and
     * "for rent" below, so a single cap of 8 used to starve whichever half sat
     * further away. Each rail caps itself instead. */
    setItems(sortByDistance(fresh, origin).slice(0, 20));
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
   * Straight into the rails — no door line above them any more.
   *
   * The block has carried three different doors in three rounds: two headings with their
   * own "See all", then one right-aligned "View all ›", and now none, because the band
   * above the rails ends in a labelled Explore button. A link that repeats a button 8 dp
   * up the page is not a second way in, it is a second word for the first one; what the
   * customer needs under the band is the things for sale, and the chips on the cards
   * already say which of the two verbs each one is.
   */
  return (
    <>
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
