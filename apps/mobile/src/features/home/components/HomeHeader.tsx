import React, { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_FAMILY,
  SPACING,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import { FoodEntry } from './FoodEntry';
import { ReuseBlock } from './ReuseEntry';
import { ComingSoonCard } from '@/components/Chrome';
import ReorderRail from '@/components/ReorderRail';
import SearchBar from '@/components/SearchBar';
import type { SearchItem } from '@/components/SearchBar';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { WelcomeOffersSlider } from '@/components/WelcomeOffersSlider';
import { PeekingBannerCarousel } from './banner/PeekingBannerCarousel';
import { SectionHead } from './SectionHead';
import { ZaffyPromptRail } from './ZaffyPromptRail';
import { homeBannerSlides } from './banner/homeBannerSlides';
import type { CatalogueProduct, StoreInfo } from '@/features/home/homeData';
import { styles } from '@/features/home/homeStyles';
import { HomeHeaderTop } from './header/HomeHeaderTop';
import { AppSwitcher } from './header/AppSwitcher';
import { dailyEssentials, under99 } from '../railBuilders';
import { BuyAgainRail } from './BuyAgainRail';
import { FlashSalesRail } from './FlashSalesRail';
import { ShopByCategorySection } from './ShopByCategorySection';
import { StoresNearbySection } from './StoresNearbySection';
import { MorningEssentialsRail } from './MorningEssentialsRail';
import { BreakfastEmptyCard } from './BreakfastEmptyCard';
import type { BreakfastRailState } from '../hooks/useBreakfastRail';

import type { TranslationDictionary } from '@/i18n';
import { getSpeechRecognition } from '@/core/voice/speechRecognition';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';

type Props = {
  navigation: NativeStackNavigationProp<CustomerStackParamList> &
    BottomTabNavigationProp<CustomerTabParamList>;
  t: TranslationDictionary;
  surface: typeof SURFACE_CREAM;
  /**
   * The feed is being flung, so the hero carousel holds its page.
   *
   * Owned by the list, not by this header: only the scroller knows the velocity.
   */
  railPaused?: boolean;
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
  formatPaise: (paise: number) => string;
  startVoice: (onText: (value: string) => void, onFail?: (message: string) => void) => void;
  setParchiTab: (tab: 'photo' | 'text') => void;
  setParchiOpen: (open: boolean) => void;
  zaffyEnabled?: boolean;
};

/**
 * Everything above the product feed: brand row, address pill, search, the
 * category grid, Zaff Fresh / mandi / store rails, the promo carousel, the
 * coming-soon strip and the trending header.
 */
export function HomeHeader({
  navigation,
  t,
  railPaused = false,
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
  startVoice,
  setParchiTab,
  setParchiOpen,
  loadCatalogue,
  zaffyEnabled = true,
}: Props) {
  /*
   * Which delivery promise the category grid is showing. Local to the header on
   * purpose: it is a browsing choice, not app state — a reload should land on
   * Kwick, which is the promise the app is built around.
   */
  const [homeTier, setHomeTier] = React.useState<'kwick' | 'same-day'>('kwick');

  /*
   * Under ₹99 and Daily Essentials are computed once per catalogue, from the rows
   * the feed already holds — no query, no extra page. `shallow` ids are excluded so
   * neither rail repeats a card the customer has already scrolled past.
   */
  const shallowIds = useMemo(() => {
    const shown = new Set<string>();
    for (const product of breakfastProducts) shown.add(product.product_id);
    for (const product of buyAgainProducts) shown.add(product.product_id);
    return shown;
  }, [breakfastProducts, buyAgainProducts]);
  const under99Products = useMemo(
    () => under99(regularProducts, { exclude: shallowIds }),
    [regularProducts, shallowIds],
  );
  const essentialsProducts = useMemo(
    () => dailyEssentials(regularProducts, { exclude: shallowIds }),
    [regularProducts, shallowIds],
  );

  const bannerSlides = useMemo(
    () =>
      homeBannerSlides({
        t,
        city: zone.city,
        accentSoft: brandAlpha(0.1),
        artInk: BRAND_FAMILY.brandInk,
      }),
    [t, zone.city],
  );

  return (
    <View style={styles.headerSections}>
      {/*
        ── Rows 1 and 2: brand, coin, profile, delivery bar ─────────────────
        One component, in its own folder, because the header now has state
        (an open address menu), two data sources (coin summary, addresses) and
        two palettes. The search capsule below is a separate system and is not
        imported by anything in `header/`.

        What replaced: an inline brand row whose coin was a bare button, and a
        single-line address pill with a `chevron-forward` that navigated to the
        address book. Now the coin carries the real balance and the pill is a
        selector that opens underneath itself.
      */}
      <HomeHeaderTop
        navigation={navigation}
        t={t}
        zone={zone}
        selectedAddressLabel={selectedAddressLabel}
        products={products}
        surface={surface}
        onNotice={setHomeToast}
        tier={homeTier}
        onSelectTier={setHomeTier}
      />

      <AppSwitcher navigation={navigation} />

      {/* ✦ Founder search design (Wave 16) — suggestions synon-p aware, Parchi
                scan button live: photo-OCR modal. Parchi strip retired. */}
      <SearchBar
        searchItems={searchBarItems}
        onSearch={(query) => navigation.navigate('UniversalSearch', { initialQuery: query })}
        onSelectItem={(item) => {
          if (item.type === 'product') {
            const found = products.find((p) => p.product_id === item.id);
            if (found) {
              navigation.navigate('ProductDetail', { productId: found.product_id, product: found });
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
        onVoicePress={() => {
          // Native has no SpeechRecognition: open search with its auto-focused input
          // so the phone keyboard's own mic handles the voice typing.
          if (!getSpeechRecognition()) {
            navigation.navigate('UniversalSearch');
            return;
          }
          startVoice(
            (t) => navigation.navigate('UniversalSearch', { initialQuery: t }),
            (m) => setHomeToast(m),
          );
        }}
        onParchiPress={() => {
          setParchiTab('photo');
          setParchiOpen(true);
        }}
        onZaffyPress={() => openZaffyWithPrompt('')}
      />

      {/*
        ── Shop by category ─────────────────────────────────────────────────
        The fastest way into the catalogue sits directly under the search field:
        two taps to any shelf. It used to sit below a three-slide promise
        carousel, which pushed the first real shopping tile down the fold.
      */}
      <ShopByCategorySection
        t={t}
        surface={surface}
        selectedCategoryId={selectedCategory}
        onExploreAll={() => navigation.navigate('ShopByCategory', { tier: homeTier })}
        onSelectCategory={(categoryId) => {
          setSearchQuery('');
          setSelectedCategory(categoryId);
        }}
        onSearchFor={(query) => navigation.navigate('UniversalSearch', { initialQuery: query })}
      />

      {/*
        ── The promise carousel ─────────────────────────────────────────────
        Three of the shop's own promises, one page at a time, with the next card
        peeking so the row reads as "there is more" without an arrow. It sits
        below the category grid now: reassurance belongs after the customer has
        seen where the groceries are, not before them.

        Motion lives inside `PeekingBannerCarousel` (Reanimated, UI thread, and a
        reduced-motion path) — this file only hands it slides and colours.
      */}
      <View style={styles.carouselWrap}>
        <PeekingBannerCarousel
          slides={bannerSlides}
          paused={railPaused}
          surfaceColor={surface.surface1}
          /* borderStrong: the neighbours sit at 0.78 opacity and the plain hairline
             disappears at that alpha — the peek has to survive the dim. */
          borderColor={surface.borderStrong}
          titleColor={surface.textPrimary}
          subtitleColor={surface.textMuted}
          accentColor={BRAND_COLORS.goldenYellow}
        />
      </View>

      {zaffyEnabled ? (
        <ZaffyPromptRail t={t} surface={surface} onAsk={openZaffyWithPrompt} />
      ) : null}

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
              accessibilityLabel={t.homeClearFilter}
              style={styles.activeFilterClear}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={16} color={surface.textSecondary} />
            </Pressable>
          </View>
        </View>
      ) : null}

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
        ── Under ₹99 · Daily Essentials ────────────────────────────────

        Both rails are filters over the catalogue already in memory (railBuilders.ts),
        so they cost nothing to add: no query, no page, no bundle beyond two functions.
        They sit below Buy Again because Buy Again is what the customer came to do and
        these are what they did not know they wanted.

        Rendered only when non-empty: an empty "Under ₹99" is a claim about the shop's
        pricing that it cannot keep.
      */}
      {under99Products.length > 0
        ? renderThemedRow(
            t.homeUnder99Title,
            'pricetag-outline',
            under99Products,
            t.homeUnder99Badge,
          )
        : null}
      {essentialsProducts.length > 0
        ? renderThemedRow(t.homeDailyEssentialsTitle, 'basket-outline', essentialsProducts)
        : null}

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

      {/*
       * The tier switch used to live here as its own full-width row — two pills,
       * "⚡ Kwick 25-30 Min" and "📅 Same Day Max 2 Hr" — directly under a carousel
       * whose top edge already said "⚡ 25-30 MIN" in the address bar. The same
       * fact, twice, 400dp apart, and one of them in a second row of pills on a
       * screen that already has the search filters above it.
       *
       * It is now the promise chip in the bar: it states the current speed at rest
       * and opens the two-row menu when tapped (`DeliveryPromiseMenu`). `homeTier`
       * and `setHomeTier` are unchanged — only the control moved.
       */}

      {/* W33 Phase 1: Your Usuals — repeat purchase rail ("quick restock"
                pattern, sirf real order history se). */}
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

      {/* Stores near you — real stores, localised. */}
      <StoresNearbySection
        t={t}
        surface={surface}
        stores={nearbyStores}
        city={zone.city}
        /* The card prints "15 min prep · min ₹49", not "min ₹49.00": the sheet form of
         * a rupee amount belongs on an invoice, and two extra digits on a store card
         * make the price look like a total instead of a floor. */
        formatPaise={(paise) => formatINR(paise, { trimZeros: true })}
        onShowCatalogue={(store) => {
          /*
           * "View catalogue" now opens the shop.
           *
           * It used to type the store's *name* into the product search and show a
           * toast — so "ZAFF-IT Fresh" filtered the feed to products whose name
           * contains "ZAFF-IT Fresh", which is none of them: the button emptied the
           * page it promised to fill. `StoreDetail` has been a registered route the
           * whole time and already renders that shop's shelf.
           */
          navigation.navigate('StoreDetail', { storeId: store.id, storeName: store.name });
        }}
      />

      {/*
        NOTE: the old "Daily Morning Essentials" row lived here — a dairy filter
        with a "BEFORE 7 AM" badge, shown at every hour of the day. It is gone.
        The IST-gated rail at the top of the screen replaces it: same idea, but
        it actually stops existing at 11:00 instead of claiming 7 AM at noon.
        `homeDailyEssentialsTitle` / `homeBefore7Badge` are now unused and removed from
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
      <FlashSalesRail
        products={products}
        onAddToBasket={onAddToBasket}
        onOpenProduct={onOpenProduct}
        t={t}
        surface={surface}
      />

      {renderThemedRow(
        t.homeStealDealsTitle,
        'pricetag-outline',
        products
          .filter((pr) => pr.selling_price_paise <= 9900 && pr.available_to_sell > 0)
          .slice(0, 8),
      )}

      {/*
        The sliding promo carousel is gone (founder, 2026-12-18: "green sliding banner
        hata ke uski jagah").

        It was the auto-rotating GradientBanner above More Services: four slides, a 4.2 s
        interval, and a CTA per slide. It sat exactly where the ReUse block belongs, and a
        rotating banner competes for the same glance that a marketplace block needs. The
        trust strip underneath it was the useful half and stays, on its own.
      */}
      {/*
        The trust strip is gone (founder, 2026-12-18: "Mandi Pricing COD ye green color me
        aa raha hai home pe isko hata do").

        It was four outlined chips in a gold panel — "100% Original", the ETA, "Mandi
        Pricing", "COD" — sitting between the shelves and ReUse. Every one of those four
        promises is already made where it is checked: the ETA is in the header, the price
        comparison is the struck MRP on every card, COD is offered at checkout, and
        "original" is a claim a chip cannot prove. As a block it cost ~56 dp of the first
        screen and read as the loudest thing on a page of food.
      */}
      <ReorderRail />

      {/*
              More services. All three cards here are LIVE (Medicine, Laundry,
              Home Services) — the heading said "Coming soon" because the
              backend shipped after the heading did, and a live service
              advertised as unavailable looks dead on the first screen anyone
              sees. Each card also carries its own LIVE chip.
            */}
      {/* ── Zaff ReUse ───────────────────────────────────
        Directly above More services, in the slot the sliding promo carousel used to hold.

        The founder's sample (a Gemini mock, 2026-12-18) is one frame: the artwork, a small
        "View all", then the two rails — for sale, then for rent. `ReuseBlock` draws that
        frame; the rails render nothing when nobody nearby has listed anything.
      */}
      <ReuseBlock />

      {/* ── Food ────────────────────────────────────────
        The founder's banner is always a door to the food screen. The dishes rail
        browses the master catalogue (priced cards open the product page,
        unpriced ones the menu); the combos rail renders only when one store can
        fulfil the whole bundle — nothing invented, next door to ReUse's
        nothing-when-empty rule above.
      */}
      <FoodEntry />

      <SectionHead title={t.homeMoreServices} surface={surface} />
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
        {/*
          Zaff ReUse belongs in this strip, not only under its own banner.

          The founder's question was the right one: apart from the rail, how does a
          customer reach the hub? The banner is a door, but a door you scroll past is
          not a destination — and this strip is the app's index of services, the one
          place a person goes when they know they want *a thing Zaff does*. A service
          that is live and is not listed there is a service nobody finds twice.
        */}
        <ComingSoonCard
          mode="light"
          icon="repeat-outline"
          title={t.reuseTitle}
          subtitle={t.reuseBannerSub}
          note={t.reuseHomeNote}
          status="live"
          onPress={() => navigation.navigate('ReUse')}
        />
        {/*
          Food in the index too. The banner below is a door, but a door you
          scroll past is not a destination — the same argument as ReUse above:
          a live service missing from this strip is one nobody finds twice.
        */}
        <ComingSoonCard
          mode="light"
          icon="fast-food-outline"
          title={t.homeFoodTitle}
          subtitle={t.foodBannerSub}
          note={t.homeFoodNote}
          status="live"
          onPress={() => navigation.navigate('Food')}
        />
        {/*
          Property joins the index for the same reason ReUse and Food did: a live
          service that is missing from this strip is one nobody finds twice. It is
          its own screen with its own tables — a rental is not a used cycle.
        */}
        <ComingSoonCard
          mode="light"
          icon="home-outline"
          title={t.propertyBadge}
          subtitle={t.propertyTitle}
          note={t.propertyHomeNote}
          status="live"
          onPress={() => navigation.navigate('Property')}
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
        <SectionHead
          title={t.homeTrendingNow}
          surface={surface}
          trailing={
            <Pressable
              onPress={() => navigation.navigate('CategoryDeepDive', { category: undefined })}
              accessibilityRole="button"
              accessibilityLabel={t.homeSeeAll}
              style={styles.seeAllBtn}
            >
              <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
                {t.homeSeeAll}
              </Text>
              <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
            </Pressable>
          }
        />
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
