import React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, SPACING, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { ComingSoonCard } from '@/components/Chrome';
import ReorderRail from '@/components/ReorderRail';
import SearchBar from '@/components/SearchBar';
import type { SearchItem } from '@/components/SearchBar';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { WelcomeOffersSlider } from '@/components/WelcomeOffersSlider';
import AnimatedWordmark from '@/components/AnimatedWordmark';
import type { CatalogueProduct, StoreInfo } from '@/features/home/homeData';
import { PROMO_SLIDES } from '@/features/home/homeData';
import { CategoryGrid } from '@/features/catalogue/components/CategoryGrid';
import {
  KWICK_CATEGORIES,
  SAME_DAY_CATEGORIES,
  type CategoryTile,
} from '@/features/catalogue/categoryTiles';
import { NOT_LIVE_TILE_IDS } from '@/features/catalogue/categoryMeta';
import { styles } from '@/features/home/homeStyles';
import { BuyAgainRail } from './BuyAgainRail';
import { MorningEssentialsRail } from './MorningEssentialsRail';
import { BreakfastEmptyCard } from './BreakfastEmptyCard';
import type { BreakfastRailState } from '../hooks/useBreakfastRail';

/**
 * Home shows one tier at a time, and says which one.
 *
 * ── WHAT WAS WRONG ─────────────────────────────────────────────────────────
 * This grid was `KWICK_CATEGORIES` with no label, and the Same Day half of the
 * catalogue was reachable only through "Explore all". A customer standing on the
 * home screen could not tell there was a second delivery promise at all — the
 * eight tiles looked like the whole shop. The two tiers are the product's core
 * fork (25–30 min vs max 2 hr), so hiding one of them behind a link is not
 * simplification, it is a missing feature.
 *
 * Now the header carries a two-pill switch, the grid follows it, and the choice
 * travels into "Explore all" so the screen opens on the tier the customer just
 * picked.
 */
const TILES_BY_TIER: Record<'kwick' | 'same-day', CategoryTile[]> = {
  kwick: KWICK_CATEGORIES,
  'same-day': SAME_DAY_CATEGORIES,
};
import type { TranslationDictionary } from '@/i18n';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';
import { AssuranceStrip, GradientBanner } from '@/shared/ui';

type Props = {
  navigation: NativeStackNavigationProp<CustomerStackParamList> &
    BottomTabNavigationProp<CustomerTabParamList>;
  t: TranslationDictionary;
  surface: typeof SURFACE_CREAM;
  zone: { city: string; serviceable: boolean };
  selectedAddressLabel: string | null;
  products: CatalogueProduct[];
  searchBarItems: SearchItem[];
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  setSelectedCategory: (id: string) => void;
  setHomeToast: (message: string) => void;
  openZaffyWithPrompt: (presetPrompt: string) => void;
  handleWelcomeSelect: (code: string) => void;
  renderThemedRow: (
    title: string,
    icon: keyof typeof Ionicons.glyphMap,
    items: CatalogueProduct[],
    badge?: string,
    /** Optional subtitle and See-all, used by Zaff Fresh. See `ThemedRowProps`. */
    extra?: { subtitle?: string; onSeeAll?: () => void; seeAllLabel?: string },
  ) => React.ReactElement;
  totals: { subtotalPaise: number };
  showWelcomeOffers: boolean;
  loading: boolean;
  errorMsg: string | null;
  loadCatalogue: () => void;
  selectedCategory: string;
  selectedWelcomeCode: string | null;
  /** Your Usuals — the frequency rail. */
  regularProducts: CatalogueProduct[];
  /**
   * Buy Again — the *recency* rail, above the hero.
   *
   * Ranked by what was bought most recently rather than most often, and rotated
   * by one card on each refresh. Distinct from `regularProducts` on purpose: the
   * two rails answer different questions and the brief asked for both.
   */
  buyAgainProducts: CatalogueProduct[];
  /**
   * The breakfast rail — same items all day, only the header changes.
   *
   * It used to be `morningProducts: [] | null` because the row vanished at 11:00.
   * It no longer does: milk and bread are not morning-only, and a row that
   * disappears taught customers not to trust the top of the screen. The name
   * follows the clock instead.
   */
  breakfastProducts: CatalogueProduct[];
  /** `morning` (before 11:00 IST) or `day`, plus whether anything can be delivered. */
  railState: BreakfastRailState;
  /** The cart line for a product, if it is in the basket. */
  cartLine: (productId: string) => { quantity: number } | undefined;
  onAddToBasket: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenProduct: (item: CatalogueProduct) => void;
  /**
   * The Zaff Fresh counter, already mixed and deduped by `buildFreshRail`.
   *
   * Passed in rather than computed here so the header stays a view: the rule for
   * what counts as produce, which listing represents an item, and the fruit/
   * vegetable alternation all live in `features/fresh/freshRail.ts` with tests.
   */
  freshRail: { items: CatalogueProduct[] };
  nearbyStores: StoreInfo[];
  promoIndex: number;
  formatPaise: (paise: number) => string;
  startVoice: (onText: (value: string) => void, onFail?: (message: string) => void) => void;
  setParchiTab: (tab: 'photo' | 'text') => void;
  setParchiOpen: (open: boolean) => void;
};

/**
 * Header brand — the infinity-Z mark, then the founder's wordmark.
 *
 * The wordmark is the artwork from the brand sheet, not type: heavy condensed
 * letterforms with a gold dash for the hyphen. It arrives as five transparent
 * slices that assemble on mount (`AnimatedWordmark`), which is the only reason
 * the letters are sliced at all.
 *
 * The mark stays first and the wordmark reads after it, left to right, the way
 * the logo is drawn on every other surface. The old static `Text` "Zaff-It"
 * is gone — a system-font string next to a bespoke mark was the one part of
 * this header that looked like a placeholder.
 */
function HeaderBrand() {
  return (
    <View style={styles.brandGroup}>
      <Image
        source={require('../../../../assets/zaff-logo-mark.webp')}
        style={styles.brandLogo}
        resizeMode="contain"
        accessibilityLabel="Zaff-It logo"
      />
      <AnimatedWordmark height={21} />
    </View>
  );
}

/**
 * Everything above the product feed: brand row, address pill, search, the
 * category grid, Zaff Fresh / mandi / store rails, the promo carousel, the
 * coming-soon strip and the trending header.
 *
 * Extracted verbatim from CustomerHomeScreen; it stays a pure pass-through of
 * the screen's state so rendering is byte-identical.
 */ export function HomeHeader({
  navigation,
  t,
  surface,
  zone,
  selectedAddressLabel,
  products,
  searchBarItems,
  searchQuery,
  setSearchQuery,
  setSelectedCategory,
  setHomeToast,
  openZaffyWithPrompt,
  handleWelcomeSelect,
  renderThemedRow,
  totals,
  showWelcomeOffers,
  loading,
  errorMsg,
  selectedCategory,
  selectedWelcomeCode,
  regularProducts,
  buyAgainProducts,
  breakfastProducts,
  railState,
  cartLine,
  onAddToBasket,
  onChangeQuantity,
  onOpenProduct,
  freshRail,
  nearbyStores,
  promoIndex,
  formatPaise,
  startVoice,
  setParchiTab,
  setParchiOpen,
  loadCatalogue,
}: Props) {
  /*
   * Which delivery promise the category grid is showing. Local to the header on
   * purpose: it is a browsing choice, not app state — a reload should land on
   * Kwick, which is the promise the app is built around.
   */
  const [homeTier, setHomeTier] = React.useState<'kwick' | 'same-day'>('kwick');
  const tierTiles = TILES_BY_TIER[homeTier];

  return (
    <View style={styles.headerSections}>
      {/* Top Header: Infinity-Z Logo + ZAFF-IT + Notification Bell + Golden Profile Avatar */}
      <View style={styles.topHeader}>
        <HeaderBrand />

        <View style={styles.headerActions}>
          {/* W29 founder: header coin = naya premium Zaff Coin mark, profile
                    avatar ke barabar 44dp, quantity nahi. Tap -> Wallet. */}
          <Pressable
            onPress={() => navigation.navigate('Wallet')}
            accessibilityRole="button"
            accessibilityLabel="Z-Coins Wallet"
            style={styles.coinChip}
          >
            <Image
              source={require('../../../../assets/zaffcoin-v2.png')}
              style={styles.coinMark}
              resizeMode="contain"
              accessibilityLabel="Zaff Coin"
            />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('AccountTab')}
            accessibilityRole="button"
            accessibilityLabel="Account Profile"
            style={styles.avatarBtn}
          >
            <Ionicons name="person" size={20} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
      </View>

      {/* Location Pill — real selected address, tap → Address Book */}
      <Pressable
        onPress={() => navigation.navigate('AddressBook')}
        accessibilityRole="button"
        accessibilityLabel="Delivery location — change address"
        style={[
          styles.locationPill,
          {
            backgroundColor: zone.serviceable ? surface.surface2 : STATUS_COLORS.warningBgLight,
          },
        ]}
      >
        <Ionicons
          name={zone.serviceable ? 'location' : 'warning-outline'}
          size={18}
          color={BRAND_COLORS.goldenYellowPressed}
        />
        <View style={styles.locationTextWrap}>
          <Text style={[styles.locationSub, { color: surface.textMuted }]}>
            {zone.serviceable ? t.deliveringTo : t.outsideServiceArea}
          </Text>
          <Text style={[styles.locationMain, { color: surface.textPrimary }]} numberOfLines={1}>
            {selectedAddressLabel || `Home • ${zone.city}`}
          </Text>
        </View>
        <View style={[styles.etaPill, { backgroundColor: BRAND_COLORS.goldSoft }]}>
          <Ionicons name="flash" size={13} color={BRAND_COLORS.goldInkDeep} />
          <Text style={styles.etaPillText}>25-30 MIN</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={surface.textSecondary} />
      </Pressable>

      {/* ✦ Founder search design (Wave 16) — suggestions synon-p aware, Parchi
                scan button live: photo-OCR modal. Parchi strip retired. */}
      <SearchBar
        searchItems={searchBarItems}
        onSearch={(query) => navigation.navigate('UniversalSearch', { initialQuery: query })}
        onSelectItem={(item) => {
          if (item.type === 'product') {
            const found = products.find((p) => p.product_id === item.id);
            if (found) {
              navigation.navigate('ProductDetail', { product: found });
              return;
            }
          }
          if (item.type === 'category') {
            setSearchQuery('');
            setSelectedCategory(item.id);
            setHomeToast(`${item.title} catalogue is shown below`);
            return;
          }
          // Shop: real backend ids are UUIDs -> scope results to that store
          // (p_store_id; no text query — a store NAME matches no products).
          // Fallback/demo ids (str_*) would fail the UUID-typed RPC, so they
          // keep the plain title search.
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
            navigation.navigate('UniversalSearch', { initialStoreId: item.id });
            return;
          }
          navigation.navigate('UniversalSearch', { initialQuery: item.title });
        }}
        onVoicePress={() =>
          startVoice(
            (t) => navigation.navigate('UniversalSearch', { initialQuery: t }),
            (m) => setHomeToast(m),
          )
        }
        onParchiPress={() => {
          setParchiTab('photo');
          setParchiOpen(true);
        }}
        onZaffyPress={() => openZaffyWithPrompt('')}
      />

      {/* Active text filter chip — searchbar removed, but store/sponsored taps
                still set a hidden catalogue filter; isko clear karna zaroori hai. */}
      {searchQuery.trim().length > 0 ? (
        <View style={styles.activeFilterRow}>
          <View
            style={[
              styles.activeFilterChip,
              { backgroundColor: surface.surface2, borderColor: surface.border },
            ]}
          >
            <Ionicons name="funnel" size={12} color={BRAND_COLORS.goldenYellowPressed} />
            <Text
              style={[styles.activeFilterText, { color: surface.textPrimary }]}
              numberOfLines={1}
            >
              {searchQuery.trim()}
            </Text>
            <Pressable
              onPress={() => setSearchQuery('')}
              accessibilityRole="button"
              accessibilityLabel="Clear catalogue filter"
              style={styles.activeFilterClear}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={16} color={surface.textSecondary} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/*
        ── The breakfast rail ─────────────────────────────────────────────
        
        Above Buy Again and above the banner, because it is the most *seasonal*
        thing on the screen — the only row whose name is earned by the clock.
        
        Two axes, deliberately separate:
          1. `railState.phase` changes the NAME  — "Morning Essentials" before
             11:00 IST, "Breakfast & Dairy" after. Same cards, same order, same
             scroll position.
          2. `railState.closed` changes what you can DO — Add disabled, one chip
             saying so. It comes from real store state, never from an hour,
             because MKN-CENTRAL runs until 01:00 while the zone closes at 21:00.
        
        The row never disappears. That was the first version's mistake: hiding milk
        and bread at 11 AM taught customers the top of the screen is unreliable,
        and the "BEFORE 7 AM" row this replaced had already spent months teaching
        them that badges here are decorative.
      */}
      {breakfastProducts.length > 0 ? (
        <MorningEssentialsRail
          items={breakfastProducts}
          cartLine={cartLine}
          onAdd={onAddToBasket}
          onChangeQuantity={onChangeQuantity}
          onOpenDetail={onOpenProduct}
          title={railState.phase === 'morning' ? t.homeMorningTitle : t.homeBreakfastTitle}
          addLabel={t.homeAddLabel}
          deliveryClosed={railState.closed}
          closedLabel={t.homeRailClosed}
          closedNote={t.homeRailClosedNote}
          closingLabel={railState.phase === 'morning' ? t.homeMorningTill11 : undefined}
        />
      ) : (
        /*
         * Empty is a state, not an absence.
         *
         * A hidden row is the same broken promise the rail's own comment warns
         * about — the customer sees a gap where milk and bread used to be and
         * cannot tell whether the shop is out, the app failed, or the row moved.
         * The catalogue is genuinely still being filled in (real products arrive
         * through the intake queue, one shelf at a time), so this says that, and
         * offers the one action that actually helps: ask for the item.
         */
        <BreakfastEmptyCard
          title={railState.phase === 'morning' ? t.homeMorningTitle : t.homeBreakfastTitle}
          body={t.homeBreakfastEmptyBody}
          cta={t.homeBreakfastEmptyCta}
          /* Prefill the shelf name: a request form that opens blank makes the
           * customer retype the thing the app already knows. */
          onPressCta={() =>
            navigation.navigate('RequestIt', {
              initialRequest:
                railState.phase === 'morning' ? t.homeMorningTitle : t.homeBreakfastTitle,
            })
          }
        />
      )}

      {/*
        ── Buy Again ──────────────────────────────────────────────────────
        
        Recency, not frequency — what you bought last, one tap to repeat. It sits
        above the hero banner because a repeat purchase is the single most likely
        thing a returning customer came to do, and because it is the only rail on
        this screen that is *personal*: everything above it is the same for
        everybody in Makrana.
      */}
      <BuyAgainRail
        items={buyAgainProducts}
        cartLine={cartLine}
        onAdd={onAddToBasket}
        onChangeQuantity={onChangeQuantity}
        onOpenDetail={onOpenProduct}
        title={t.homeBuyAgainTitle}
        addLabel={t.homeAddLabel}
      />

      {/*
              Welcome offers — where the ZAFFFIRST hero banner used to sit.

              That banner was a single 190dp gold block that carried one offer
              (ZAFFFIRST) with its own Apply button. It did the same job as this
              carousel, less well: one offer instead of three, and a nested button
              competing with the card itself. The carousel covers the same slot with
              three offers and a single selection model, so the hero banner is gone
              rather than duplicated.

              Placement is deliberate: first decision a new customer makes on this
              screen is "what do I get", so it comes before Ask Zaffy and before the
              promo carousel — not after them.
            */}
      {showWelcomeOffers ? (
        <View style={styles.welcomeOffersWrap}>
          <WelcomeOffersSlider
            selectedCode={selectedWelcomeCode}
            onSelect={(_id, code) => handleWelcomeSelect(code)}
            subtotalPaise={totals.subtotalPaise}
          />
        </View>
      ) : null}

      {/*
       * The tier switch. Two pills, not a dropdown: the fork is the product's
       * central promise, and a customer should be able to see both halves of it
       * without opening anything.
       */}
      <View style={styles.tierPillRow}>
        {(['kwick', 'same-day'] as const).map((tierId) => {
          const active = homeTier === tierId;
          const label = t[tierId === 'kwick' ? 'tierKwick' : 'tierSameDay'];
          const badge = t[tierId === 'kwick' ? 'tierKwickBadge' : 'tierSameDayBadge'];
          return (
            <Pressable
              key={tierId}
              onPress={() => setHomeTier(tierId)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${label}, ${badge}`}
              style={[
                styles.tierPill,
                {
                  backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface1,
                  borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                },
              ]}
            >
              <Ionicons
                name={tierId === 'kwick' ? 'flash' : 'calendar'}
                size={12}
                color={active ? BRAND_COLORS.charcoalBlack : surface.textSecondary}
              />
              <Text
                style={[
                  styles.tierPillText,
                  { color: active ? BRAND_COLORS.charcoalBlack : surface.textSecondary },
                ]}
              >
                {label}
              </Text>
              <Text
                style={[
                  styles.tierPillBadge,
                  { color: active ? BRAND_COLORS.charcoalBlack : surface.textMuted },
                ]}
              >
                {badge}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Shop By Category — Stitch 2x3 grid */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          {t.homeShopByCategory}
        </Text>
        <Pressable
          onPress={() => navigation.navigate('ShopByCategory', { tier: homeTier })}
          accessibilityRole="button"
          style={styles.seeAllBtn}
        >
          <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
            {t.homeExploreAll}
          </Text>
          <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
        </Pressable>
      </View>

      {/*
       * One grid, shared with the ShopByCategory screen (see
       * features/catalogue/components/CategoryGrid). Compact density:
       * artwork + one line, because Home already has a heading and an
       * "Explore all". Tapping still filters this feed in place, which is
       * what the old tiles did — the redesign must not cost a behaviour.
       */}
      <CategoryGrid
        tiles={tierTiles}
        density="compact"
        t={t}
        /*
         * No Request-It card here. Home already has a dedicated Request-It
         * door further down (the concierge card), and the tile would make
         * the grid nine cards — two clean rows become two rows and a
         * straggler. The screen keeps its tile because there it *is* the only
         * door.
         */
        onSelectTile={(tile) => {
          /*
           * ── A tile with no catalogue behind it is not a dead tile ──────────
           *
           * Ten of the sixteen tiles (pharmacy, beauty, tech, toys …) have no
           * catalogue categories yet, and the old handler did this:
           *
           *   setSelectedCategory(undefined && … ? … : 'All')
           *
           * which silently reset the feed to everything. Tapping "ZAFF Pharmacy"
           * therefore did something visible but unrelated — the worst kind of
           * broken: it looks like the app ignored the tap, and the customer
           * cannot tell whether the shop has medicines or not.
           *
           * They still route: search answers "do we have it" honestly, and when
           * that shelf goes live the tile starts filtering here instead.
           */
          if (NOT_LIVE_TILE_IDS.has(tile.id)) {
            navigation.navigate('UniversalSearch', { initialQuery: tile.title.replace('\n', ' ') });
            return;
          }
          setSearchQuery('');
          const catId = tile.catalogueCategories[0];
          setSelectedCategory(catId && selectedCategory !== catId ? catId : 'All');
        }}
      />

      {/* W33 Phase 1: Your Usuals — repeat purchase rail (Blinkit "Your
                usuals" pattern, sirf real order history se). */}
      {regularProducts.length > 0
        ? renderThemedRow(t.homeUsualsTitle, 'repeat', regularProducts, t.homeUsualsBadge)
        : null}

      {/*
        ── Zaff Fresh ─────────────────────────────────────────────────────
        One counter, not three.

        This spot used to hold a green gradient card ("Our own fruits
        godown"), a "godown direct" row filtering `store_name` for the string
        "zaff fresh", and a second "fresh from the mandi" row that filtered the
        same fruit/veg categories again. Three blocks, two of which showed the
        same goods, and neither of which could answer "show me everything
        fresh" — the first one's CTA actually typed "Zaff Fresh" into the search
        box, which is not a catalogue page.

        Now: one rail, fruits and vegetables mixed, titled and subtitled exactly
        as the founder asked, with a See-all that opens the full Fruits &
        Vegetables listing pre-filtered. The mixing/dedup/alternation rules live
        in `features/fresh/freshRail.ts` with tests; the photographs live in
        `features/fresh/freshArt.ts`.

        Prices are whatever the live catalogue says — nothing on this row is
        typed by hand, and an item with no stock never reaches it.
      */}
      {freshRail.items.length > 0
        ? renderThemedRow(t.homeZaffFreshTitle, 'leaf-outline', freshRail.items, undefined, {
            subtitle: t.homeZaffFreshSubtitle,
            // Opens the full Fruits & Vegetables catalogue, pre-filtered — the
            // founder's "See all" asks for the complete listing, not the rail.
            onSeeAll: () => navigation.navigate('CategoryDeepDive', { category: 'fruits' }),
            seeAllLabel: t.homeSeeAll,
          })
        : null}

      {/* Stores near you — real stores */}
      <View style={styles.rowSection}>
        {/* A plain block, not `sectionHeaderRow`: that row is `space-between`
                  and existed only to hold the count on the opposite side. With the
                  count moved below, a single-child row pushes the count away. */}
        <View style={styles.rowTitleWrap}>
          <Ionicons name="storefront-outline" size={16} color={BRAND_COLORS.goldenYellowPressed} />
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.homeStoresNearYou}
          </Text>
        </View>
        {/*
                Moved out of the title row: in Hindi the section title is far longer
                than in English, and sharing a row with this line wrapped both of them
                into each other. The count belongs under the heading it describes.
              */}
        <Text style={[styles.storesCount, { color: surface.textMuted }]}>
          {(nearbyStores.length === 1 ? t.homeVerifiedPartnersOne : t.homeVerifiedPartnersMany)
            .replace('{count}', String(nearbyStores.length))
            .replace('{city}', zone.city)}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rowScroll}
        >
          {nearbyStores.map((st) => (
            <Pressable
              key={st.id}
              onPress={() => {
                // Filter the product grid to this store's catalogue (real filter).
                setSelectedCategory('All');
                setSearchQuery(st.name);
                setHomeToast(`${st.name} catalogue is shown below`);
              }}
              accessibilityRole="button"
              accessibilityLabel={st.name}
              style={[
                styles.storeCard,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.storeCardTop}>
                <View
                  style={[styles.storeAvatar, { backgroundColor: BRAND_COLORS.goldenYellowGlow }]}
                >
                  <Ionicons name="storefront" size={18} color={BRAND_COLORS.goldenYellowPressed} />
                </View>
                <View
                  style={[
                    styles.storeOpenChip,
                    {
                      backgroundColor: st.is_open ? 'rgba(22,163,74,0.14)' : 'rgba(220,38,38,0.14)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.storeOpenText,
                      { color: st.is_open ? '#16A34A' : STATUS_COLORS.error },
                    ]}
                  >
                    {st.is_open ? 'OPEN NOW' : 'CLOSED'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.storeName, { color: surface.textPrimary }]} numberOfLines={2}>
                {st.name}
              </Text>
              <Text style={[styles.storeAddr, { color: surface.textMuted }]} numberOfLines={1}>
                {st.address_line1}
              </Text>
              <View style={styles.storeMetaRow}>
                <Ionicons name="time-outline" size={12} color={surface.textMuted} />
                <Text
                  numberOfLines={1}
                  style={[styles.storeMetaText, { color: surface.textMuted }]}
                >
                  {st.prep_time_minutes} min prep · min {formatPaise(st.min_order_paise)}
                </Text>
              </View>
              <View style={styles.storeCta}>
                <Text style={styles.storeCtaText}>View catalogue</Text>
                <Ionicons name="arrow-forward" size={12} color={BRAND_COLORS.charcoalBlack} />
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/*
        NOTE: the old "Daily Morning Essentials" row lived here — a dairy filter
        with a "BEFORE 7 AM" badge, shown at every hour of the day. It is gone.
        The IST-gated rail at the top of the screen replaces it: same idea, but
        it actually stops existing at 11:00 instead of claiming 7 AM at noon.
        `homeEssentialsTitle` / `homeBefore7Badge` are now unused and removed from
        the dictionary.
      */}

      {/*
        Steal Deals Under ₹99 — title only, no badge.

        "FAST MOVING" used to sit opposite a 32-character title. The badge could
        not shrink, the title would not ellipsise, and the two were drawn on top
        of each other on a 390dp phone. Worse, the badge was decorative urgency
        ("hurry, it is moving") on a row the customer can already see the prices
        on — the same pressure tactic this screen refuses elsewhere. The price cap
        is in the title where it belongs; the urgency is not ours to invent.
      */}
      {renderThemedRow(
        t.homeStealDealsTitle,
        'pricetag-outline',
        products
          .filter((pr) => pr.selling_price_paise <= 9900 && pr.available_to_sell > 0)
          .slice(0, 8),
      )}

      {/* Golden Promo Carousel — offers stack (Stitch-faithful placement) */}
      <View style={styles.promoBanner}>
        <GradientBanner
          slide={PROMO_SLIDES[promoIndex]}
          index={promoIndex}
          totalSlides={PROMO_SLIDES.length}
          image={PROMO_SLIDES[promoIndex].image}
          onPressCta={() => {
            const slide = PROMO_SLIDES[promoIndex];
            if (slide.openZaffy) openZaffyWithPrompt('What would you like to order?');
            else if (slide.action === 'request') navigation.navigate('RequestIt');
            else if (slide.action === 'stores') {
              setSelectedCategory('All');
              setHomeToast(t.homeStoresListedAbove);
            } else setSelectedCategory(slide.category);
          }}
        />
        <View style={{ marginTop: SPACING.sm }}>
          <AssuranceStrip
            mode="light"
            items={[
              { icon: 'shield-checkmark', label: '100% Original' },
              { icon: 'flash', label: '25-30 Min Drop' },
              { icon: 'trending-down', label: 'Mandi Pricing' },
              { icon: 'cash-outline', label: 'COD' },
            ]}
          />
        </View>
      </View>

      <ReorderRail />

      {/*
              More services. All three cards here are LIVE (Medicine, Laundry,
              Home Services) — the heading said "Coming soon" because the
              backend shipped after the heading did, and a live service
              advertised as unavailable looks dead on the first screen anyone
              sees. Each card also carries its own LIVE chip.
            */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          {t.homeMoreServices}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          gap: SPACING.md,
          paddingHorizontal: SPACING.screenPadding,
          paddingBottom: SPACING.xs,
        }}
      >
        <ComingSoonCard
          mode="light"
          icon="medkit-outline"
          title={t.homeMedicineTitle}
          subtitle="₹69 din · ₹99 raat (10PM–6AM)"
          note={t.homeMedicineNote}
          status="live"
          onPress={() => navigation.navigate('Medicine')}
        />
        <ComingSoonCard
          mode="light"
          icon="shirt-outline"
          title={t.homeLaundryTitle}
          subtitle="₹40 jodi · ₹20 single · ₹10 press"
          note="Wash + Press included · free pickup"
          status="live"
          onPress={() => navigation.navigate('Laundry')}
        />
        <ComingSoonCard
          mode="light"
          icon="build-outline"
          title={t.homeServiceTitle}
          subtitle={t.homeServiceSubtitle}
          note={t.homeServiceNote}
          status="live"
          onPress={() => navigation.navigate('Services')}
        />
      </ScrollView>

      {/*
        "Trending now" is the heading of the feed itself — the interleaved plan
        starts immediately below it. It used to render unconditionally, so a
        store with no catalogue showed the heading with nothing underneath and
        then the error banner, which reads as "trending items exist, we just will
        not show them". No products, no heading.
      */}
      {products.length > 0 ? (
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.homeTrendingNow}
          </Text>
          <Pressable
            onPress={() => navigation.navigate('CategoryDeepDive', { category: undefined })}
            accessibilityRole="button"
            accessibilityLabel={t.homeSeeAll}
            style={styles.seeAllBtn}
          >
            <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>{t.homeSeeAll}</Text>
            <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
          </Pressable>
        </View>
      ) : null}

      {errorMsg !== null ? (
        <ErrorRetryBanner
          message={errorMsg}
          retryLabel={t.retryBtn}
          onRetry={loadCatalogue}
          mode="light"
        />
      ) : null}

      {loading ? <LoadingSkeleton rows={4} mode="light" /> : null}
    </View>
  );
}
