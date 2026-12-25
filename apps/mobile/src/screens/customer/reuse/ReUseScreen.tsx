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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { withBusy } from '@/shared/utils/withBusy';
import { CrossLinkRow } from '@/components/CrossLinkRow';
import { crossLinksFor } from '@/features/verticals/crossLinks';
import {
  describeFilters,
  isEmptyFilters,
  type ReuseSearchFilters,
} from '@/features/verticals/savedSearch';
import { useSavedSearches } from '@/features/verticals/useSavedSearches';
import { hubStyles, styles } from './reuseStyles';
import {
  EMPTY_DRAFT,
  applyFilters,
  distanceLabel,
  listingBadge,
  sortByDistance,
  radiusCounts,
  REUSE_CATEGORIES,
  REUSE_CONDITIONS,
  REUSE_RADIUS_STOPS,
  REUSE_SORTS,
  sortListings,
  withinRadius,
  type ReuseSort,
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
import { firstAsset } from '@zaff-it/shared/media';
import { useNearbyOrigin } from '@/core/location/useNearbyOrigin';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { ReuseItemSheet } from './ReuseItemSheet';
import { ReuseHubHeader } from './ReuseHubHeader';
import { ReuseRadiusSheet } from './ReuseRadiusSheet';
import { ReuseChatsPane } from './ReuseChatsPane';
import { ReuseGridCard } from './ReuseGridCard';
import { ReuseDock, type ReuseDockSlot } from '@/features/reuse/components/ReuseDock';
import { useReuseSaved } from '@/core/reuse/useReuseSaved';
import { wishlistOf } from '@/core/reuse/wishlist';

const COLUMNS =
  'id, seller_id, title, description, category_slug, deal, area, condition, price_paise, rent_per_day_paise, deposit_paise, image_url, image_paths, verified_neighbor, doorstep_check, delivery_mode, latitude, longitude, created_at';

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
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  /* The bottom bar pads itself by this: the dock is not on this screen, but the
   * gesture handle and the home indicator are. */
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<CustomerStackParamList, 'ReUse'>>();
  /* How far the customer will travel. In the store, not in this screen's state: the
   * choice is a preference about them, and coming back to the hub to find it reset to
   * 3 km would be the app forgetting a decision it had been told. */
  const radius = useAppStore((s) => s.reuseRadiusKm);
  const setRadius = useAppStore((s) => s.setReuseRadiusKm);

  const [radiusOpen, setRadiusOpen] = useState(false);
  const [sort, setSort] = useState<ReuseSort>('nearest');
  /*
   * The dock's slot, not a tab.
   *
   * Buy and rent are two views of one shelf; the wishlist is a different list (the
   * customer's own hearts) and chats is a different screen's worth of rows. One piece of
   * state decides which of the three the body renders, and `tab` is derived from it so
   * the existing filter/sort pipeline is untouched.
   */
  const [mode, setMode] = useState<ReuseDockSlot>('buy');
  const tab: ReuseTab = mode === 'rent' ? 'rent' : 'buy';
  const wishlist = useReuseSaved();
  const browsing = mode === 'buy' || mode === 'rent';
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
  const savedSearches = useSavedSearches('reuse');
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'login' | 'failed'>('idle');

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
    const rows = (reply === null || reply.error
      ? []
      : (reply.data ?? [])) as unknown as ReuseListing[];
    setListings(rows);
    setLoading(false);
    /*
     * A card on the Home rail arrived with an id: open that listing's sheet as soon as
     * its row is in hand, so the tap lands on the mixer the customer tapped instead of
     * on the top of a grid they have to search again. Done here rather than in an
     * effect because this is a reply, not a render: the row only exists now.
     */
    const focusId = route.params?.listingId;
    if (focusId) {
      const focus = rows.find((row) => row.id === focusId);
      if (focus) setSelected(sortByDistance([focus], origin)[0]);
    }
  }, [origin, route.params?.listingId]);

  useEffect(() => {
    void load();
  }, [load]);

  /*
   * Four passes, and the order is the whole design:
   *
   *   1. `pool` — every restriction the customer set *except* distance: the segment
   *      (buy / rent), the trust chips, the search box, the category. Measured from the
   *      customer's pin and sorted nearest-first, so every listing in it carries a
   *      distance. The distance sheet counts from this, which is why a wider stop can
   *      promise a bigger number than the one currently shown.
   *   2. `scoped` — the pool trimmed to the chosen radius. Honest about a listing with
   *      no pin: it cannot be claimed to be within 3 km, so a bounded view leaves it
   *      out, and "Anywhere" is what brings it back.
   *   3. `shown` — re-ordered by the customer's sort. Never boosted: all three sorts
   *      are functions of the data, not of who paid.
   *   4. `counts` — one number per stop for the sheet.
   */
  const pool = useMemo(() => {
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
    const byCategory = category ? bySearch.filter((l) => l.category_slug === category) : bySearch;
    return sortByDistance(byCategory, origin);
  }, [listings, tab, filters, search, category, origin]);

  const scoped = useMemo(() => withinRadius(pool, radius), [pool, radius]);
  const shown = useMemo(() => sortListings(scoped, sort, tab), [scoped, sort, tab]);
  const counts = useMemo(() => radiusCounts(pool), [pool]);

  /*
   * The wishlist ignores the browse filters on purpose: a customer who narrowed the shelf
   * to "verified, within 3 km" did not ask for a narrower wishlist. It reads every
   * listing the hub loaded, ordered by when it was hearted.
   */
  const wishRows = useMemo(
    () => sortByDistance(wishlistOf(listings, wishlist.order), origin),
    [listings, wishlist.order, origin],
  );
  const rowsToShow = mode === 'wishlist' ? wishRows : shown;

  /*
   * "Chat with seller" — find the thread or make one.
   *
   * The table is unique on (listing, buyer), so the second tap has to *reopen* the
   * conversation rather than start a parallel one. Select first, insert second, and on a
   * lost race (two taps, two devices) select again: an upsert would need a conflict target
   * the client could get wrong, and a failed insert that falls back to a read is the same
   * guarantee with a clearer failure mode.
   */
  const startThread = useCallback(
    async (listing: ReuseListing) => {
      if (!isSupabaseConfigured() || !userId) {
        setToast(t.reuseSignIn);
        return;
      }
      if (listing.seller_id === userId) {
        setToast(t.reuseChatOwnListing);
        return;
      }
      const find = () =>
        supabase
          .from('reuse_threads')
          .select('id')
          .eq('listing_id', listing.id)
          .eq('buyer_id', userId)
          .maybeSingle();

      const found = await find();
      let threadId: string | null = found.data?.id ?? null;

      if (!threadId) {
        const created = await supabase
          .from('reuse_threads')
          .insert({ listing_id: listing.id, buyer_id: userId, seller_id: listing.seller_id })
          .select('id')
          .single();
        if (created.error || !created.data) {
          const retry = await find();
          if (!retry.data?.id) {
            setToast(t.reuseChatFailed);
            return;
          }
          threadId = retry.data.id;
        } else {
          threadId = created.data.id;
        }
      }

      if (!threadId) {
        setToast(t.reuseChatFailed);
        return;
      }
      setSelected(null);
      navigation.navigate('ReUseChat', { threadId, listingTitle: listing.title });
    },
    [navigation, t.reuseChatFailed, t.reuseChatOwnListing, t.reuseSignIn, userId],
  );

  const onToggleSave = useCallback(
    (listingId: string) => {
      void wishlist.toggle(listingId).then((result) => {
        /* A signed-out tap is the one case worth words: nothing was saved and the
         * customer should know why. A failed write rolls the heart back silently — the
         * screen has not lost anything the customer can act on. */
        if (result === 'signin') setToast(t.reuseSignIn);
      });
    },
    [t.reuseSignIn, wishlist],
  );

  /* The next stop out, so an empty screen can offer one tap instead of a dead end. */
  const nextRadius = useMemo(() => {
    const at = REUSE_RADIUS_STOPS.indexOf(radius);
    return at >= 0 && at < REUSE_RADIUS_STOPS.length - 1 ? REUSE_RADIUS_STOPS[at + 1] : null;
  }, [radius]);

  const goBack = useCallback(() => {
    /* Pushed on the stack from Home, so there is almost always somewhere to go back
     * to. A deep link straight into the hub has no history, and leaving the customer
     * on a screen with no way out would be worse than landing them on Home. */
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('CustomerTabs');
  }, [navigation]);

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
    const result = await withBusy(setPosting, async () =>
      supabase.from('reuse_listings').insert(draftToRow(draft, userId, zone?.id ?? null)),
    );
    if (!result.ok || result.value.error) {
      setToast(t.reuseCouldNotPost);
      return;
    }
    setComposing(false);
    setDraft(EMPTY_DRAFT);
    setToast(t.reusePostedOk);
    setLoading(true);
    await load();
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
  /* The customer's current browse, as a saved row: the dock slot is the deal, the
   * category chip is the category, and the search box is the text. Radius is
   * deliberately not saved — "500 m from where you stood" is not a place. */
  const searchFilters: ReuseSearchFilters = {
    ...(mode === 'rent'
      ? { deal: 'rent' as const }
      : mode === 'buy'
        ? { deal: 'sell' as const }
        : {}),
    ...(category ? { category } : {}),
    ...(search.trim() ? { query: search.trim() } : {}),
  };
  const canSaveSearch = browsing && !isEmptyFilters('reuse', searchFilters);

  const saveSearch = async () => {
    const outcome = await savedSearches.save(
      searchFilters,
      describeFilters('reuse', searchFilters, {
        intentRent: t.reuseTabRent,
        intentSale: t.reuseTabBuy,
        intentCommercial: t.reuseTabBuy,
        dealSell: t.reuseTabBuy,
        dealRent: t.reuseTabRent,
        bhk: t.propertyBhkLabel,
        anywhere: t.reuseTitle,
      }),
    );
    setSaveState(outcome === 'saved' ? 'saved' : outcome === 'login' ? 'login' : 'failed');
  };

  const openComposer = () => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setComposing(true);
  };

  const radiusLabel =
    radius === null ? t.reuseRadiusAny : t.reuseWithin.replace('{n}', String(radius));

  const sortLabel: Record<ReuseSort, string> = {
    nearest: t.reuseSortNearest,
    newest: t.reuseSortNewest,
    price_low: t.reuseSortPrice,
  };

  const anyFilterOn = Boolean(search) || filters.length > 0 || category !== null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/*
        One 44 dp row: back, the founder's banner, and how far the customer will
        travel. The banner used to own two rows and ~170 dp — a full-bleed band plus a
        lockup beneath it — which is a lot of brand before the first listing on a screen
        whose job is listings. See `ReuseHubHeader` for the crop argument.
      */}
      <ReuseHubHeader
        onBack={goBack}
        backLabel={t.reuseBack}
        brandLabel={t.reuseTitle}
        radiusLabel={radiusLabel}
        radiusAccessibilityLabel={t.reuseRadiusChange}
        onOpenRadius={() => setRadiusOpen(true)}
      />

      {browsing ? (
        <>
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
            {/*
          "All" is a pill of its own, first in the row.

          Without it the way to see everything was to *deselect* the chip you had
          pressed — an invisible action, and on a row that scrolls, the selected chip
          could be off-screen, leaving no way back to the full list. A pill that says
          so costs one slot and removes the trap.
        */}
            <Pressable
              onPress={() => setCategory(null)}
              accessibilityRole="button"
              accessibilityLabel={t.reuseCategoryAll}
              accessibilityState={{ selected: category === null }}
              style={[hubStyles.catChip, category === null ? hubStyles.catChipActive : null]}
            >
              <Ionicons
                name="grid-outline"
                size={14}
                color={category === null ? WARM.surface : WARM.ink}
              />
              <Text
                style={[
                  hubStyles.catChipText,
                  category === null ? hubStyles.catChipTextActive : null,
                ]}
              >
                {t.reuseCategoryAll}
              </Text>
            </Pressable>
            {REUSE_CATEGORIES.map((slug) => categoryChip(slug, categoryLabel(slug)))}
          </ScrollView>

          {/*
        The count and the three sorts, on one line.

        The number is the receipt for the filter: without it, a customer who has just
        narrowed to four results cannot tell whether the list is short or broken. The
        sorts are the three the research on classified apps keeps landing on — newest,
        price, distance — and every one of them is a function of the data, never of who
        paid, so the top of the grid cannot be bought.
      */}
          <View style={hubStyles.resultsRow}>
            {anyFilterOn ? (
              <Pressable
                onPress={() => {
                  setSearch('');
                  setFilters([]);
                  setCategory(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={t.reuseClearFilters}
                hitSlop={6}
                style={hubStyles.sortPill}
              >
                <Text style={hubStyles.sortPillText}>{t.reuseClearFilters}</Text>
              </Pressable>
            ) : null}
            <Text style={hubStyles.resultsText} numberOfLines={1}>
              {rowsToShow.length === 1
                ? t.reuseResultOne
                : t.reuseResultCount.replace('{n}', String(rowsToShow.length))}
            </Text>
            <View style={hubStyles.resultsSpacer} />
            {REUSE_SORTS.map((option) => {
              const active = sort === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setSort(option)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.reuseSortA11y}: ${sortLabel[option]}`}
                  accessibilityState={{ selected: active }}
                  hitSlop={4}
                  style={[hubStyles.sortPill, active ? hubStyles.sortPillActive : null]}
                >
                  <Text
                    style={[hubStyles.sortPillText, active ? hubStyles.sortPillTextActive : null]}
                    numberOfLines={1}
                  >
                    {sortLabel[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {toast ? (
        <Pressable
          onPress={() => setToast(null)}
          accessibilityRole="button"
          accessibilityLabel={t.reuseDismiss}
        >
          <Text style={styles.toast}>{toast}</Text>
        </Pressable>
      ) : null}

      {mode === 'chats' ? (
        <ReuseChatsPane />
      ) : loading ? (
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
      ) : rowsToShow.length === 0 ? (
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
            <Ionicons
              name={radius !== null && pool.length > 0 ? 'navigate-outline' : 'repeat-outline'}
              size={30}
              color={WARM.faint}
            />
            <Text style={styles.emptyTitle}>
              {/*
               * Three different empty screens, because they need three different
               * answers. Everything filtered away means "loosen a filter". Everything
               * outside the radius means "look further" — and that one can be fixed
               * with the button below it, which is why it is not allowed to look like
               * the same dead end. A hub with nothing in it at all is the only case
               * that invites the customer to be the first seller.
               */}
              {mode === 'wishlist'
                ? t.reuseWishlistEmptyTitle
                : radius !== null && pool.length > 0
                  ? t.reuseRadiusEmpty.replace('{n}', String(radius))
                  : anyFilterOn
                    ? t.reuseEmptyFiltered
                    : t.reuseEmpty}
            </Text>
            <Text style={styles.emptyBody}>
              {mode === 'wishlist' ? t.reuseWishlistEmptyBody : t.reuseCashNote}
            </Text>
            {browsing && radius !== null && pool.length > 0 && nextRadius !== null ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.reuseRadiusWiden.replace('{n}', String(nextRadius))}
                onPress={() => setRadius(nextRadius)}
                style={styles.emptyCta}
              >
                <Text style={styles.emptyCtaText}>
                  {t.reuseRadiusWiden.replace('{n}', String(nextRadius))}
                </Text>
              </Pressable>
            ) : null}
            {/*
             * Everything else: a filtered empty result invites a wider search, and
             * only a hub with nothing in it at all invites a new listing. `null` here
             * means the radius branch above already offered its own action.
             */}
            {!browsing || anyFilterOn || (radius !== null && pool.length > 0) ? null : (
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
          {savedSearches.rows.length > 0 && (
            <View style={hubStyles.savedWrap}>
              <Text style={hubStyles.savedTitle}>{t.savedSearchesTitle}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={hubStyles.savedRow}
              >
                {savedSearches.rows.map((row) => (
                  <View key={row.id} style={hubStyles.savedChip}>
                    <Pressable
                      onPress={() => {
                        const f = row.filters as ReuseSearchFilters;
                        setMode(f.deal === 'rent' ? 'rent' : 'buy');
                        setCategory(f.category ?? null);
                        setSearch(f.query ?? '');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={row.label}
                    >
                      <Text style={hubStyles.savedChipText}>{row.label}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void savedSearches.remove(row.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t.savedSearchRemove} — ${row.label}`}
                      hitSlop={8}
                    >
                      <Ionicons name="close" size={13} color={WARM.muted} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {canSaveSearch && saveState !== 'saved' && (
            <Pressable
              onPress={() => void saveSearch()}
              accessibilityRole="button"
              accessibilityLabel={t.saveSearchCta}
              style={hubStyles.saveCta}
            >
              <Ionicons name="notifications-outline" size={15} color={WARM.cta} />
              <Text style={hubStyles.saveCtaText}>{t.saveSearchCta}</Text>
            </Pressable>
          )}
          {saveState === 'saved' && <Text style={hubStyles.savedNote}>{t.saveSearchSaved}</Text>}
          {saveState === 'login' && (
            <Pressable
              onPress={() => navigation.navigate('LoginOtp')}
              accessibilityRole="button"
              accessibilityLabel={t.saveSearchLogin}
            >
              <Text style={hubStyles.savedNote}>{t.saveSearchLogin}</Text>
            </Pressable>
          )}
          {saveState === 'failed' && <Text style={hubStyles.savedNote}>{t.saveSearchFailed}</Text>}

          {rowsToShow.map((listing) => {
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
            const badge = listingBadge(listing);
            return (
              <ReuseGridCard
                key={listing.id}
                listing={listing}
                price={rentFirst}
                badge={badge}
                badgeLabel={badgeLabel(badge)}
                photo={firstAsset(listing.image_paths) ?? listing.image_url}
                kmLabel={distanceLabel(listing.km ?? null, t.reuseMetres, t.reuseKilometres)}
                saved={wishlist.saved.has(listing.id)}
                onToggleSave={() => onToggleSave(listing.id)}
                onOpen={() => setSelected(listing)}
                /* 1-3 word buttons, and two of them: the screen reader has to be able
                 * to tell a heart that is on from one that is off. */
                saveLabels={{ save: t.reuseSaveItem, saved: t.reuseSavedItem }}
              />
            );
          })}
          <Text style={styles.note}>{t.reuseCashNote}</Text>
          {/* A fridge for sale means a move and, often, a rented flat. A paperback
              means neither, and gets no chips at all. */}
          <CrossLinkRow
            links={crossLinksFor({ vertical: 'reuse', category: category ?? undefined })}
          />
        </ScrollView>
      )}

      {/*
        The dock, not a segmented pill.

        The founder's reference was the app's own bar with a round Sell in the middle,
        so this is that bar: 64dp capsule, four states, and a 62dp gold disc standing
        proud of the top edge. `ReuseDock` carries the argument for why Sell is a button
        and the other four are tabs.
      */}
      <ReuseDock
        active={mode}
        savedCount={wishlist.count}
        labels={{
          buy: t.reuseTabBuy,
          rent: t.reuseTabRent,
          wishlist: t.reuseTabWishlist,
          chats: t.reuseTabChats,
          sell: t.reuseDealSell,
          sellLabel: t.reusePost,
        }}
        onSelect={(slot) => {
          setMode(slot);
          /* A hearted listing opened from Home should not stay pinned over the wishlist:
           * the sheet is about the shelf the customer was browsing. */
          setSelected(null);
        }}
        onSell={openComposer}
        bottomInset={insets.bottom}
      />

      <ReuseRadiusSheet
        visible={radiusOpen}
        onClose={() => setRadiusOpen(false)}
        value={radius}
        counts={counts}
        onPick={setRadius}
      />

      <ReuseItemSheet
        listing={selected}
        saved={selected ? wishlist.saved.has(selected.id) : false}
        onToggleSave={() => {
          if (selected) onToggleSave(selected.id);
        }}
        onChat={() => {
          if (selected) void startThread(selected);
        }}
        others={
          selected
            ? listings.filter(
                (row) => row.seller_id === selected.seller_id && row.id !== selected.id,
              )
            : []
        }
        onPick={(next) => setSelected(sortByDistance([next], origin)[0])}
        saveLabels={{ save: t.reuseSaveItem, saved: t.reuseSavedItem }}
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
