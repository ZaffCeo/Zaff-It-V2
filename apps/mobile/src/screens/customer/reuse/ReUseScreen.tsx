/**
 * Zaff ReUse — a neighbour's chair, a cycle by the month, a mixer that works.
 *
 * ## What this screen is, and what it refuses to be
 *
 * The founder's feature: buy, sell and rent, in one place. Three verbs over one list,
 * so the list is the screen and the verb is a tab. Every card is a real person's
 * thing with a price they set.
 *
 * It refuses to take money. There is no "Pay now" here — not because payments are
 * hard, but because a second-hand sale is agreed by two people who meet and a rental
 * is a promise about a thing coming back. Charging for either without a condition
 * report, a deposit contract and a return flow would be theatre, and the one thing
 * this app must never do is take money for something it cannot deliver or refund. The
 * line at the bottom of the list says so in plain words.
 *
 * ## Posting
 *
 * The sheet asks for what the table needs and nothing more: a name, what it is, sell
 * or rent or both, a price (or a day rate, or both), the condition, and the area. The
 * same rules the database enforces are checked here first so a seller reads "enter a
 * price of at least ₹10" instead of an error they cannot act on.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { hubStyles, styles } from './reuseStyles';

/** The lockup the founder drew; see `scripts/build-brand-art.mjs`. */
const REUSE_LOCKUP = require('../../../../assets/reuse/reuse-lockup.webp');
/* The founder's wide banner (1080x334 after the white paper was trimmed off). */
const REUSE_BANNER = require('../../../../assets/reuse/reuse-banner.webp');
import { ReuseGlyphTile } from '@/features/reuse/components/ReuseGlyphTile';
import {
  EMPTY_DRAFT,
  applyFilters,
  distanceLabel,
  listingBadge,
  sortByDistance,
  REUSE_CATEGORIES,
  REUSE_CONDITIONS,
  draftToRow,
  filterListings,
  priceLine,
  validateDraft,
  type ReuseCategory,
  type ReuseCondition,
  type ReuseDeal,
  REUSE_DELIVERY_MODES,
  type ReuseDeliveryMode,
  type ReuseDraft,
  type ReuseFilter,
  type ReuseListing,
  type ReuseTab,
} from '@/core/reuse/reuseModel';
import { Image } from 'expo-image';
import { firstAsset } from '@zaff-it/shared/media';
import { useNearbyOrigin } from '@/core/location/useNearbyOrigin';
import { ReuseItemSheet } from './ReuseItemSheet';

const COLUMNS =
  'id, seller_id, title, description, category_slug, deal, area, condition, price_paise, rent_per_day_paise, deposit_paise, image_url, image_paths, verified_neighbor, doorstep_check, latitude, longitude, created_at';

/** The two pills that are about trust rather than about the thing. */
const TRUST_BADGES: Array<ReturnType<typeof listingBadge>> = ['verified', 'doorstep', 'rent'];

const CATEGORY_ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  furniture: 'bed-outline',
  appliances: 'tv-outline',
  electronics: 'phone-portrait-outline',
  books: 'book-outline',
  clothing: 'shirt-outline',
  kitchen: 'restaurant-outline',
  kids: 'happy-outline',
  tools: 'hammer-outline',
  sports: 'bicycle-outline',
  other: 'cube-outline',
};

export const ReUseScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const t = getTranslation(language);
  const origin = useNearbyOrigin();

  const [tab, setTab] = useState<ReuseTab>('buy');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<ReuseFilter[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState<(ReuseListing & { km: number | null }) | null>(null);
  const [listings, setListings] = useState<ReuseListing[]>([]);
  const [loading, setLoading] = useState(true);
  /*
   * A load that *failed* is not an empty hub.
   *
   * The screen used to have two states after the spinner: rows, or "Nothing is
   * listed yet. Yours could be the first." A request that simply never answered —
   * a dead connection, a blocked host — left the spinner turning for ever, because
   * the query is awaited with no bound and the error branch only ran on a *reply*.
   * Neither the endless spinner nor the invitation to be the first seller is true
   * in that moment, so the third state is the honest one.
   */
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<ReuseDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<ReturnType<typeof validateDraft>>({});
  const [posting, setPosting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    /*
     * Bounded, not open-ended: `withTimeout` rejects after eight seconds — longer
     * than a 3G round trip from Makrana, shorter than a customer's patience — so a
     * host that never answers becomes the screen's failure state instead of a
     * spinner with no end.
     */
    const reply = await withTimeout(
      supabase
        .from('reuse_listings')
        .select(COLUMNS)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(60),
    ).catch(() => null);
    setLoadFailed(reply === null || Boolean(reply.error));
    setListings(
      (reply === null || reply.error ? [] : (reply.data ?? [])) as unknown as ReuseListing[],
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* Three passes, in order: the segment (buy / rent), the chips, then the search box.
   * Distance sorting happens last so the top of the grid is always the nearest thing
   * that survived the filters — never a boosted card. */
  const visible = useMemo(() => {
    const byTab = filterListings(listings, tab);
    const byChips = applyFilters(byTab, filters);
    const needle = search.trim().toLowerCase();
    const bySearch = needle
      ? byChips.filter(
          (l) =>
            l.title.toLowerCase().includes(needle) ||
            (l.area ?? '').toLowerCase().includes(needle) ||
            l.category_slug.includes(needle),
        )
      : byChips;
    return sortByDistance(bySearch, origin);
  }, [listings, tab, filters, search, origin]);

  const toggleFilter = (value: ReuseFilter) =>
    setFilters((current) =>
      current.includes(value) ? current.filter((f) => f !== value) : [...current, value],
    );

  const categoryLabel = (slug: string) => {
    const map = t as unknown as Record<string, string>;
    return map[`reuseCat_${slug}`] ?? slug;
  };
  const conditionLabel = (condition: ReuseCondition) =>
    ({
      new: t.reuseConditionNew,
      like_new: t.reuseConditionLikeNew,
      good: t.reuseConditionGood,
      fair: t.reuseConditionFair,
    })[condition];

  const post = async () => {
    const messages = {
      title: t.reuseErrTitle,
      price: t.reuseErrPrice,
      rent: t.reuseErrRent,
      deposit: t.reuseErrDeposit,
      floor: t.reuseErrFloor,
      description: t.reuseErrDescription,
    };
    const found = validateDraft(draft, messages);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (!isSupabaseConfigured() || !userId) {
      setToast(t.reuseSignIn);
      return;
    }
    setPosting(true);
    const { error } = await supabase
      .from('reuse_listings')
      .insert(draftToRow(draft, userId, zone?.id ?? null));
    setPosting(false);
    if (error) {
      setToast(t.reuseCouldNotPost);
      return;
    }
    setComposing(false);
    setDraft(EMPTY_DRAFT);
    setToast(t.reusePostedOk);
    setLoading(true);
    await load();
  };

  const segment = (value: ReuseTab, label: string) => {
    const active = tab === value;
    return (
      <Pressable
        key={value}
        onPress={() => setTab(value)}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        style={[hubStyles.segment, active ? hubStyles.segmentActive : null]}
      >
        <Text style={[hubStyles.segmentText, active ? hubStyles.segmentTextActive : null]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const filterPill = (value: ReuseFilter, label: string, icon?: keyof typeof Ionicons.glyphMap) => {
    const active = filters.includes(value);
    return (
      <Pressable
        key={value}
        onPress={() => toggleFilter(value)}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: active }}
        style={[hubStyles.pill, active ? hubStyles.pillActive : null]}
      >
        {icon ? <Ionicons name={icon} size={12} color={active ? WARM.surface : WARM.cta} /> : null}
        <Text style={[hubStyles.pillText, active ? hubStyles.pillTextActive : null]}>{label}</Text>
      </Pressable>
    );
  };

  const categoryChip = (slug: string, label: string) => {
    const active = category === slug;
    return (
      <Pressable
        key={slug}
        onPress={() => setCategory(active ? null : slug)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        style={[hubStyles.catChip, active ? hubStyles.catChipActive : null]}
      >
        <Ionicons
          name={CATEGORY_ICON[slug] ?? 'cube-outline'}
          size={14}
          color={active ? WARM.surface : WARM.ink}
        />
        <Text style={[hubStyles.catChipText, active ? hubStyles.catChipTextActive : null]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const badgeLabel = (badge: ReturnType<typeof listingBadge>) =>
    ({
      verified: t.reuseBadgeVerified,
      doorstep: t.reuseBadgeDoorstep,
      rent: t.reuseBadgeRent,
      new: t.reuseConditionNew,
      like_new: t.reuseConditionLikeNew,
      good: t.reuseConditionGood,
      fair: t.reuseConditionFair,
    })[badge];

  /* One way into the sell sheet, so the "+" segment and the empty state cannot
   * drift apart. */
  const openComposer = () => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setComposing(true);
  };

  const shown = category ? visible.filter((l) => l.category_slug === category) : visible;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/*
        The banner sits above the bar and outside its gutter: full bleed reads as the
        tab's own header, while an inset banner reads as one more card competing with
        the search field right below it.
      */}
      <View style={hubStyles.reuseBanner} accessible accessibilityRole="image" accessibilityLabel={t.reuseTitle}>
        <Image source={REUSE_BANNER} style={hubStyles.reuseBannerImage} contentFit="cover" />
      </View>
      <View style={hubStyles.topBar}>
        {/*
          The founder's own lockup, not two words in the body face.

          "Zaff" + "ReUse" set as text was a placeholder that lost the mark, the
          leaf-and-arrow inside the R and the custom wordmark weight — the three
          things that make this a second product rather than a coloured word. The
          artwork arrives on white with the mascot leaning on it, so
          `scripts/build-brand-art.mjs` crops to the wordmark and keys the paper out
          (see that file for the two measured masks); what ships is 88 KB of
          transparency that sits on any surface.
        */}
        <View
          style={hubStyles.brandRow}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t.reuseTitle}
        >
          <View style={hubStyles.brandLockup}>
            <Image source={REUSE_LOCKUP} style={hubStyles.brandLockupImage} contentFit="contain" />
          </View>
        </View>
        <View style={hubStyles.locationChip}>
          <Ionicons name="location" size={13} color={WARM.cta} />
          <Text style={hubStyles.locationText} numberOfLines={1}>
            {t.reuseWithin}
          </Text>
          <Ionicons name="chevron-down" size={12} color={WARM.muted} />
        </View>
      </View>

      <View style={hubStyles.segments} accessibilityRole="tablist">
        {segment('buy', t.reuseTabBuy)}
        {segment('rent', t.reuseTabRent)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.reusePost}
          onPress={openComposer}
          style={[hubStyles.segment, hubStyles.segmentSell]}
        >
          <Text style={[hubStyles.segmentText, hubStyles.segmentSellText]}>{t.reuseSellTape}</Text>
        </Pressable>
      </View>

      <View style={hubStyles.searchRow}>
        <Ionicons name="search" size={16} color={WARM.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t.reuseSearchPlaceholder}
          placeholderTextColor={WARM.faint}
          style={hubStyles.searchInput}
          returnKeyType="search"
          accessibilityLabel={t.reuseSearchPlaceholder}
        />
        {search ? (
          <Pressable
            onPress={() => setSearch('')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t.reuseClearSearch}
          >
            <Ionicons name="close-circle" size={16} color={WARM.faint} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={hubStyles.rowScroll}
        contentContainerStyle={hubStyles.pillRow}
      >
        {filterPill('verified', t.reuseFilterVerified, 'shield-checkmark')}
        {filterPill('doorstep', t.reuseFilterDoorstep, 'home')}
        {filterPill('under5000', t.reuseFilterUnder5000)}
        {filterPill('daily_rent', t.reuseFilterDailyRent)}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={hubStyles.rowScroll}
        contentContainerStyle={hubStyles.catRow}
      >
        {REUSE_CATEGORIES.map((slug) => categoryChip(slug, categoryLabel(slug)))}
      </ScrollView>

      {toast ? (
        <Pressable
          onPress={() => setToast(null)}
          accessibilityRole="button"
          accessibilityLabel={t.reuseDismiss}
        >
          <Text style={styles.toast}>{toast}</Text>
        </Pressable>
      ) : null}

      {loading ? (
        <ActivityIndicator color={WARM.cta} style={{ marginTop: SPACING.xl }} />
      ) : loadFailed ? (
        <View style={styles.empty}>
          <Ionicons name="cloud-offline-outline" size={30} color={WARM.faint} />
          <Text style={styles.emptyTitle}>{t.reuseLoadFailed}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.retryBtn}
            onPress={() => {
              setLoadFailed(false);
              setLoading(true);
              void load();
            }}
            style={styles.emptyCta}
          >
            <Text style={styles.emptyCtaText}>{t.retryBtn}</Text>
          </Pressable>
        </View>
      ) : shown.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
              tintColor={WARM.cta}
            />
          }
        >
          <View style={styles.empty}>
            <Ionicons name="repeat-outline" size={30} color={WARM.faint} />
            <Text style={styles.emptyTitle}>
              {search || filters.length > 0 || category ? t.reuseEmptyFiltered : t.reuseEmpty}
            </Text>
            <Text style={styles.emptyBody}>{t.reuseCashNote}</Text>
            {/* Only when the hub itself is empty: a filtered empty result must not
             * invite a new listing, it must invite a wider search. */}
            {search || filters.length > 0 || category ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.reusePost}
                onPress={openComposer}
                style={styles.emptyCta}
              >
                <Text style={styles.emptyCtaText}>{t.reusePost}</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          style={hubStyles.gridScroll}
          contentContainerStyle={hubStyles.grid}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
              tintColor={WARM.cta}
            />
          }
        >
          {shown.map((listing) => {
            const price = priceLine(
              listing,
              (paise) => formatINR(paise, { trimZeros: true }),
              t.reusePerDay,
              t.reuseDeposit,
            );
            /* A customer on the Rent tab came for the day rate. `priceLine` leads with
             * the sale price for a "both" listing, which is right on Buy and wrong
             * here, so the rent view swaps the two lines rather than re-deriving them. */
            const rentFirst =
              tab === 'rent' && listing.rent_per_day_paise !== null
                ? {
                    primary: t.reusePerDay.replace(
                      '{price}',
                      formatINR(listing.rent_per_day_paise, { trimZeros: true }),
                    ),
                    secondary:
                      listing.deposit_paise !== null
                        ? t.reuseDeposit.replace(
                            '{price}',
                            formatINR(listing.deposit_paise, { trimZeros: true }),
                          )
                        : (price?.secondary ?? price?.primary ?? null),
                  }
                : price;
            const photo = firstAsset(listing.image_paths) ?? listing.image_url;
            const km = distanceLabel(listing.km ?? null, t.reuseMetres, t.reuseKilometres);
            const badge = listingBadge(listing);
            return (
              /* Four data points and nothing else: photo, one trust pill, price, distance.
               * A second-hand buyer decides on those four; condition and area are in the
               * item sheet, one tap away. */
              <Pressable
                key={listing.id}
                accessibilityRole="button"
                accessibilityLabel={listing.title}
                onPress={() => setSelected(listing)}
                style={hubStyles.gridCard}
              >
                <View style={hubStyles.gridPhoto}>
                  {photo ? (
                    <Image
                      source={{ uri: photo }}
                      style={hubStyles.gridPhotoImg}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <ReuseGlyphTile categorySlug={listing.category_slug} size={170} />
                  )}
                  {/* Trust pill only. "Fairly used" is a condition, not a promise, and
                   * a pill that repeats the line below it is decoration. */}
                  {TRUST_BADGES.includes(badge) ? (
                    <View
                      style={[
                        hubStyles.gridBadge,
                        badge === 'verified' ? hubStyles.gridBadgeVerified : null,
                      ]}
                    >
                      <Ionicons
                        name={badge === 'verified' ? 'shield-checkmark' : 'home'}
                        size={10}
                        color={WARM.surface}
                      />
                      <Text style={hubStyles.gridBadgeText} numberOfLines={1}>
                        {badgeLabel(badge)}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={hubStyles.gridPrice} numberOfLines={1}>
                  {rentFirst ? rentFirst.primary : '—'}
                </Text>
                <Text style={hubStyles.gridTitle} numberOfLines={2}>
                  {listing.title}
                </Text>
                <View style={hubStyles.gridMetaRow}>
                  <Text style={hubStyles.gridMeta} numberOfLines={1}>
                    {km ?? listing.area ?? conditionLabel(listing.condition)}
                  </Text>
                  {rentFirst?.secondary ? (
                    <Text style={hubStyles.gridMeta} numberOfLines={1}>
                      {rentFirst.secondary}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          <Text style={styles.note}>{t.reuseCashNote}</Text>
        </ScrollView>
      )}

      <ReuseItemSheet
        listing={selected}
        onClose={() => setSelected(null)}
        onDone={(message) => {
          setSelected(null);
          setToast(message);
        }}
      />

      <Modal
        visible={composing}
        animationType="slide"
        transparent
        onRequestClose={() => setComposing(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t.reuseFormTitle}</Text>
              <Pressable
                onPress={() => setComposing(false)}
                accessibilityRole="button"
                accessibilityLabel={t.reuseClose}
                hitSlop={10}
              >
                <Ionicons name="close" size={22} color={WARM.muted} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xl }}>
              <TextInput
                value={draft.title}
                onChangeText={(title) => setDraft((d) => ({ ...d, title }))}
                placeholder={t.reuseFormNamePlaceholder}
                placeholderTextColor={WARM.faint}
                style={[styles.input, errors.title ? styles.inputError : null]}
                maxLength={80}
              />
              {errors.title ? <Text style={styles.error}>{errors.title}</Text> : null}

              <Text style={styles.label}>{t.reuseFormCategory}</Text>
              <View style={styles.chips}>
                {REUSE_CATEGORIES.map((slug) => (
                  <Pressable
                    key={slug}
                    onPress={() => setDraft((d) => ({ ...d, category: slug as ReuseCategory }))}
                    accessibilityRole="button"
                    accessibilityLabel={categoryLabel(slug)}
                    accessibilityState={{ selected: draft.category === slug }}
                    style={[styles.chip, draft.category === slug ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.category === slug ? styles.chipTextActive : null,
                      ]}
                    >
                      {categoryLabel(slug)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{t.reuseFormDeal}</Text>
              <View style={styles.chips}>
                {(
                  [
                    ['sell', t.reuseDealSell],
                    ['rent', t.reuseDealRent],
                    ['both', t.reuseDealBoth],
                  ] as Array<[ReuseDeal, string]>
                ).map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setDraft((d) => ({ ...d, deal: value }))}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: draft.deal === value }}
                    style={[styles.chip, draft.deal === value ? styles.chipActive : null]}
                  >
                    <Text
                      style={[styles.chipText, draft.deal === value ? styles.chipTextActive : null]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {draft.deal !== 'rent' ? (
                <View>
                  <Text style={styles.label}>{t.reuseFormPrice}</Text>
                  <TextInput
                    value={draft.priceRupees}
                    onChangeText={(priceRupees) => setDraft((d) => ({ ...d, priceRupees }))}
                    keyboardType="number-pad"
                    placeholder="e.g. 1200"
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.priceRupees ? styles.inputError : null]}
                  />
                  {errors.priceRupees ? (
                    <Text style={styles.error}>{errors.priceRupees}</Text>
                  ) : null}
                </View>
              ) : null}

              {draft.deal !== 'sell' ? (
                <View>
                  <Text style={styles.label}>{t.reuseFormRent}</Text>
                  <TextInput
                    value={draft.rentRupees}
                    onChangeText={(rentRupees) => setDraft((d) => ({ ...d, rentRupees }))}
                    keyboardType="number-pad"
                    placeholder="50"
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.rentRupees ? styles.inputError : null]}
                  />
                  {errors.rentRupees ? <Text style={styles.error}>{errors.rentRupees}</Text> : null}
                  <Text style={styles.label}>{t.reuseFormDeposit}</Text>
                  <TextInput
                    value={draft.depositRupees}
                    onChangeText={(depositRupees) => setDraft((d) => ({ ...d, depositRupees }))}
                    keyboardType="number-pad"
                    placeholder="500"
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.depositRupees ? styles.inputError : null]}
                  />
                  {errors.depositRupees ? (
                    <Text style={styles.error}>{errors.depositRupees}</Text>
                  ) : null}
                </View>
              ) : null}

              {draft.deal !== 'rent' ? (
                <View>
                  <Text style={styles.label}>{t.reuseFormFloor}</Text>
                  <Text style={styles.floorHint}>{t.reuseFormFloorHint}</Text>
                  <TextInput
                    value={draft.minOfferRupees}
                    onChangeText={(minOfferRupees) => setDraft((d) => ({ ...d, minOfferRupees }))}
                    keyboardType="number-pad"
                    placeholder={t.reuseFormFloorPlaceholder}
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.minOfferRupees ? styles.inputError : null]}
                  />
                  {errors.minOfferRupees ? (
                    <Text style={styles.error}>{errors.minOfferRupees}</Text>
                  ) : null}
                </View>
              ) : null}

              <View>
                <Text style={styles.label}>{t.reuseFormDelivery}</Text>
                <View style={styles.chips}>
                  {(
                    REUSE_DELIVERY_MODES.map((value) => [
                      value,
                      {
                        doorstep_check: t.reuseDeliveryDoorstep,
                        self_pickup: t.reuseDeliveryPickup,
                        loader_addon: t.reuseDeliveryLoader,
                      }[value],
                    ]) as Array<[ReuseDeliveryMode, string]>
                  ).map(([value, label]) => (
                    <Pressable
                      key={value}
                      onPress={() => setDraft((d) => ({ ...d, deliveryMode: value }))}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: draft.deliveryMode === value }}
                      style={[styles.chip, draft.deliveryMode === value ? styles.chipActive : null]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          draft.deliveryMode === value ? styles.chipTextActive : null,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <Text style={styles.label}>{t.reuseFormCondition}</Text>
              <View style={styles.chips}>
                {REUSE_CONDITIONS.map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setDraft((d) => ({ ...d, condition: value }))}
                    accessibilityRole="button"
                    accessibilityLabel={conditionLabel(value)}
                    accessibilityState={{ selected: draft.condition === value }}
                    style={[styles.chip, draft.condition === value ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.condition === value ? styles.chipTextActive : null,
                      ]}
                    >
                      {conditionLabel(value)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{t.reuseFormArea}</Text>
              <TextInput
                value={draft.area}
                onChangeText={(area) => setDraft((d) => ({ ...d, area }))}
                placeholder={t.reuseFormAreaPlaceholder}
                placeholderTextColor={WARM.faint}
                style={styles.input}
                maxLength={40}
              />

              <Text style={styles.note}>{t.reuseCashNote}</Text>

              <Pressable
                onPress={post}
                disabled={posting}
                accessibilityRole="button"
                accessibilityLabel={t.reusePublish}
                style={[styles.publish, posting ? styles.publishBusy : null]}
              >
                {posting ? (
                  <ActivityIndicator color={WARM.surface} />
                ) : (
                  <Text style={styles.publishText}>{t.reusePublish}</Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};
