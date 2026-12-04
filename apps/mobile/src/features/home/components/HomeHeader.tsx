import React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import { ComingSoonCard } from '@/components/Chrome';
import ReorderRail from '@/components/ReorderRail';
import SearchBar from '@/components/SearchBar';
import type { SearchItem } from '@/components/SearchBar';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { WelcomeOffersSlider } from '@/components/WelcomeOffersSlider';
import AnimatedWordmark from '@/components/AnimatedWordmark';
import type {
  AdBanner,
  CatalogueProduct,
  SponsoredStoreAd,
  StoreInfo,
} from '@/features/home/homeData';
import { PROMO_SLIDES, TOP_CATEGORIES } from '@/features/home/homeData';
import { styles } from '@/features/home/homeStyles';
import type { TranslationDictionary } from '@/i18n/translations';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';
import { supabase } from '@/core/api/supabase';
import { AssuranceStrip, GradientBanner } from '@/shared/ui/PremiumKit';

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
  ) => React.ReactElement;
  totals: { subtotalPaise: number };
  showWelcomeOffers: boolean;
  loading: boolean;
  errorMsg: string | null;
  loadCatalogue: () => void;
  selectedCategory: string;
  selectedWelcomeCode: string | null;
  regularProducts: CatalogueProduct[];
  nearbyStores: StoreInfo[];
  sponsoredStores: SponsoredStoreAd[];
  adBanners: AdBanner[];
  adViewerSalt: string;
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
        source={require('../../../../assets/zaff-logo-mark.png')}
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
 */export function HomeHeader({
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
  nearbyStores,
  sponsoredStores,
  adBanners,
  adViewerSalt,
  promoIndex,
  formatPaise,
  startVoice,
  setParchiTab,
  setParchiOpen,
  loadCatalogue,
}: Props) {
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
                  <Ionicons
                    name="person"
                    size={20}
                    color={BRAND_COLORS.charcoalBlack}
                  />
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
                  backgroundColor: zone.serviceable
                    ? surface.surface2
                    : STATUS_COLORS.warningBgLight,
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
                  {zone.serviceable ? 'Delivering to' : t.outsideServiceArea}
                </Text>
                <Text
                  style={[styles.locationMain, { color: surface.textPrimary }]}
                  numberOfLines={1}
                >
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
                <View style={[styles.activeFilterChip, { backgroundColor: surface.surface2, borderColor: surface.border }]}>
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

            {/* Shop By Category — Stitch 2x3 grid */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                {t.homeShopByCategory}
              </Text>
              <Pressable
                onPress={() =>
                  navigation.navigate('CategoryDeepDive', {
                    category: selectedCategory === 'All' ? undefined : selectedCategory,
                  })
                }
                accessibilityRole="button"
                style={styles.seeAllBtn}
              >
                <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
                  {t.homeExploreAll}
                </Text>
                <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.catGrid}>
              {TOP_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      setSearchQuery('');
                      setSelectedCategory(active ? 'All' : cat.id);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.catGridTile,
                      {
                        backgroundColor: surface.surface1,
                        borderColor: active
                          ? BRAND_COLORS.goldenYellow
                          : surface.border,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.catIconBox,
                        { backgroundColor: active ? BRAND_COLORS.goldenYellowGlow : cat.tintBg },
                      ]}
                    >
                      <Ionicons name={cat.icon} size={24} color={cat.tint} />
                    </View>
                    <Text
                      style={[styles.catGridLabel, { color: surface.textPrimary }]}
                      numberOfLines={1}
                    >
                      {cat.label}
                    </Text>
                    <Text style={[styles.catGridSub, { color: surface.textMuted }]} numberOfLines={1}>
                      {cat.sub}
                    </Text>
                  </Pressable>
                );
              })}

              {/* Request-It — special gold tile (real custom-request flow) */}
              <Pressable
                onPress={() => navigation.navigate('RequestIt')}
                accessibilityRole="button"
                accessibilityLabel="Request-It custom order"
                style={styles.catGridTileRequest}
              >
                <LinearGradient
                  colors={[SURFACE_DARK.background, BRAND_GRADIENTS.goldHalo[0]]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.catGridTileRequestGradient}
                >
                  <View style={styles.catIconBoxGold}>
                    <Ionicons name="flash" size={24} color={BRAND_COLORS.goldenYellow} />
                  </View>
                  <Text style={styles.catGridLabelGold}>Request-It</Text>
                  <View style={styles.catGridSpecialChip}>
                    <Text style={styles.catGridSpecialText}>SPECIAL</Text>
                  </View>
                </LinearGradient>
              </Pressable>
            </View>

            {/* W33 Phase 1: Your Usuals — repeat purchase rail (Blinkit "Your
                usuals" pattern, sirf real order history se). */}
            {regularProducts.length > 0
              ? renderThemedRow(
                  t.homeUsualsTitle,
                  'repeat',
                  regularProducts,
                  t.homeUsualsBadge,
                )
              : null}

            {/* Zaff Fresh — hamara apna fruits godown (own supply) */}
            <View style={styles.zaffFreshWrap}>
              <LinearGradient
                colors={['#0E7A38', '#16A34A', '#4ADE80']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.zaffFreshGradient}
              >
                <View style={styles.zaffFreshLeft}>
                  <View style={styles.zaffFreshBadge}>
                    <Ionicons name="leaf" size={10} color="#0E2A16" />
                    <Text style={styles.zaffFreshBadgeText}>ZAFF FRESH · OWN SUPPLY</Text>
                  </View>
                  <Text style={styles.zaffFreshTitle}>Our own fruits godown</Text>
                  <Text style={styles.zaffFreshSub} numberOfLines={2}>
                    {t.homeFreshGodownBody}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setSelectedCategory('All');
                      setSearchQuery('Zaff Fresh');
                      setHomeToast(t.homeGodownCatalogueToast);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Shop Zaff Fresh fruits"
                    style={({ pressed }) => [
                      styles.zaffFreshCta,
                      { opacity: pressed ? 0.9 : 1 },
                    ]}
                  >
                    <Text style={styles.zaffFreshCtaText}>Shop fresh fruits</Text>
                    <Ionicons name="arrow-forward" size={14} color="#0E2A16" />
                  </Pressable>
                </View>
                <View style={styles.zaffFreshArt}>
                  <Text style={styles.zaffFreshArtText}>🍎🍌🍊</Text>
                </View>
              </LinearGradient>
            </View>

            {/* Zaff Fresh — godown direct row */}
            {renderThemedRow(
              t.homeZaffFreshTitle,
              'leaf-outline',
              products.filter((pr) =>
                pr.store_name.toLowerCase().includes('zaff fresh'),
              ),
              t.homeDirectSupplyBadge,
            )}

            {/* Fresh from the mandi — fresh harvest row */}
            {renderThemedRow(
              t.homeMandiTitle,
              'leaf-outline',
              products.filter((pr) => {
                const c = pr.category_name.toLowerCase();
                return c.includes('fruit') || c.includes('vegg');
              }).slice(0, 8),
              t.homeDirectHarvestBadge,
            )}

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
                {(nearbyStores.length === 1
                  ? t.homeVerifiedPartnersOne
                  : t.homeVerifiedPartnersMany
                )
                  .replace('{count}', String(nearbyStores.length))
                  .replace('{city}', zone.city)}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.rowScroll}
              >
                {sponsoredStores.map((ad) => (
                  <Pressable
                    key={`sp-${ad.campaign_id}`}
                    onPress={() => {
                      void supabase.rpc('record_ad_event', {
                        p_campaign_id: ad.campaign_id,
                        p_event_type: 'click',
                        p_viewer_key: adViewerSalt,
                      });
                      setSelectedCategory('All');
                      setSearchQuery(ad.store_name);
                      setHomeToast(`${ad.store_name} catalogue is shown below · Sponsored`);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Sponsored: ${ad.store_name}`}
                    style={[
                      styles.storeCard,
                      {
                        backgroundColor: 'rgba(255,199,3,0.10)',
                        borderColor: 'rgba(255,199,3,0.55)',
                        borderWidth: 1.5,
                      },
                    ]}
                  >
                    <View style={styles.storeCardTop}>
                      <View style={[styles.storeAvatar, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                        <Ionicons name="megaphone" size={18} color={BRAND_COLORS.charcoalBlack} />
                      </View>
                      <View style={[styles.storeOpenChip, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                        <Text style={[styles.storeOpenText, { color: BRAND_COLORS.charcoalBlack }]}>SPONSORED</Text>
                      </View>
                    </View>
                    <Text style={[styles.storeName, { color: surface.textPrimary }]} numberOfLines={2}>
                      {ad.headline}
                    </Text>
                    <Text style={[styles.storeMetaRow, { color: surface.textMuted }]} numberOfLines={1}>
                      {ad.store_name}
                    </Text>
                  </Pressable>
                ))}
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
                    style={[styles.storeCard, { backgroundColor: surface.surface1, borderColor: surface.border }]}
                  >
                    <View style={styles.storeCardTop}>
                      <View style={[styles.storeAvatar, { backgroundColor: BRAND_COLORS.goldenYellowGlow }]}>
                        <Ionicons name="storefront" size={18} color={BRAND_COLORS.goldenYellowPressed} />
                      </View>
                      <View
                        style={[
                          styles.storeOpenChip,
                          { backgroundColor: st.is_open ? 'rgba(22,163,74,0.14)' : 'rgba(220,38,38,0.14)' },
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
                      <Text style={[styles.storeMetaText, { color: surface.textMuted }]}>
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

            {/* Daily Morning Essentials */}
            {renderThemedRow(
              t.homeEssentialsTitle,
              'sunny-outline',
              products.filter((pr) => pr.category_name.toLowerCase().includes('dairy')).slice(0, 8),
              t.homeBefore7Badge,
            )}

            {/* Steal Deals Under ₹99 */}
            {renderThemedRow(
              t.homeStealDealsTitle,
              'pricetag-outline',
              products
                .filter((pr) => pr.selling_price_paise <= 9900 && pr.available_to_sell > 0)
                .slice(0, 8),
              t.homeFastMovingBadge,
            )}

            {/* Makrana Marble & Bulk Concierge (Stitch dark card) */}
            <View style={styles.conciergeCard}>
              <LinearGradient
                colors={['#121316', '#242018']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.conciergeGradient}
              >
                <View style={styles.conciergeBadge}>
                  <Text style={styles.conciergeBadgeText}>◆ MAKRANA MARBLE & BULK CONCIERGE</Text>
                </View>
                <Text style={styles.conciergeTitle}>
                  {t.homeConciergeTitle}
                </Text>
                <Text style={styles.conciergeSub}>
                  {t.homeBulkConciergeBody}
                </Text>
                <Pressable
                  onPress={() => navigation.navigate('RequestIt')}
                  accessibilityRole="button"
                  accessibilityLabel={t.homeRequestProduct}
                  style={({ pressed }) => [
                    styles.conciergeCta,
                    { opacity: pressed ? 0.9 : 1 },
                  ]}
                >
                  <Ionicons name="sparkles" size={15} color={BRAND_COLORS.charcoalBlack} />
                  <Text style={styles.conciergeCtaText}>{t.homeRequestProduct}</Text>
                </Pressable>
              </LinearGradient>
            </View>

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
              {adBanners.length > 0 ? (
                <View style={{ marginTop: SPACING.sm, gap: SPACING.xs }}>
                  {adBanners.slice(0, 3).map((b) => (
                    <Pressable
                      key={`adbn-${b.campaign_id}`}
                      onPress={() => {
                        void supabase.rpc('record_ad_event', {
                          p_campaign_id: b.campaign_id,
                          p_event_type: 'click',
                          p_viewer_key: adViewerSalt,
                        });
                        setSelectedCategory('All');
                        setSearchQuery(b.store_name);
                        setHomeToast(`${b.store_name} · Sponsored`);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Sponsored banner: ${b.headline}`}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        borderWidth: 1.5,
                        borderColor: 'rgba(255,199,3,0.55)',
                        backgroundColor: 'rgba(255,199,3,0.10)',
                        borderRadius: RADII.lg,
                        paddingHorizontal: SPACING.md,
                        paddingVertical: SPACING.sm,
                      }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 12,
                          backgroundColor: BRAND_COLORS.goldenYellow,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="megaphone" size={17} color={BRAND_COLORS.charcoalBlack} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', color: surface.textPrimary }}>
                          {b.headline}
                        </Text>
                        <Text numberOfLines={1} style={{ fontSize: TYPOGRAPHY.bodySm.fontSize, color: surface.textMuted }}>
                          {b.store_name} · Slot {b.banner_slot}
                        </Text>
                      </View>
                      <View
                        style={{
                          paddingHorizontal: 7,
                          paddingVertical: 3,
                          borderRadius: 999,
                          backgroundColor: BRAND_COLORS.goldenYellow,
                        }}
                      >
                        <Text style={{ fontSize: 9, fontWeight: '900', color: BRAND_COLORS.charcoalBlack }}>SPONSORED</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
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

            {/* Trending Right Now Section Header */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                {t.homeTrendingNow}
              </Text>
              <Pressable
                onPress={() => navigation.navigate('CategoryDeepDive', { category: undefined })}
                accessibilityRole="button"
                style={styles.seeAllBtn}
              >
                <Text style={[styles.seeAllText, { color: surface.textPrimary }]}>
                  {t.homeSeeAll}
                </Text>
                <Ionicons name="arrow-forward" size={15} color={surface.textPrimary} />
              </Pressable>
            </View>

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
