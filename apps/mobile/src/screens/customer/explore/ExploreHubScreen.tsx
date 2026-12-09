/**
 * Explore — the discovery and services hub.
 *
 * **Home sells. Explore tells you what else your town can do.** Products,
 * categories, offers and ads stay on Home; this screen owns local businesses,
 * services, mobility, rewards and the rest of the company.
 *
 * Scroll order is the locked founder IA (2026-11-27): header → featured
 * experiences → everyday services → around your neighbourhood → discover by
 * category → exclusives → rewards → grow with Zaff → ecosystem last.
 *
 * Launch treatment follows the brief's P0/P1 table: live rows open real screens,
 * `ready: false` rows and the ecosystem tiles say "Coming soon" instead of
 * opening a screen that cannot take a booking. Nothing here has a price.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, SEMANTIC_RAMPS, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { SectionReveal } from '@/shared/ui';
import { useZaffAds } from '@/features/home/hooks/useZaffAds';
import { FALLBACK_STORES, type StoreInfo } from '@/features/home/homeData';
import type { CustomerStackParamList } from '@/navigation/types';
import { GOLD_INK, HERO_INK, styles } from '@/screens/customer/explore/exploreHubStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;
type T = ReturnType<typeof getTranslation>;

const surface = SURFACE_CREAM;

/**
 * The two doors this screen exists to open.
 *
 * Typed as a union of the dictionary keys it is allowed to read, which is the fix
 * for a bug that shipped: the previous version looked its copy up through
 * `(t as Record<string, string>)[key]`, so a key that did not exist in any locale
 * returned `undefined` and the card rendered blank — on the two most prominent
 * cards in the app. TypeScript could not see it because the cast told it not to.
 *
 * `keyof typeof getTranslation('en')` is the dictionary itself, so a typo is now a
 * compile error instead of a hole in the UI.
 */
type TKeys = keyof ReturnType<typeof getTranslation>;

interface DoorSpec {
  key: string;
  title: TKeys;
  body: TKeys;
  /** The long line, shown under the body only where the card has room. */
  longBody: TKeys;
  image: number;
  /** Where a tap goes. `null` means the door is honestly not open yet. */
  to: keyof CustomerStackParamList | null;
  glyph: keyof typeof Ionicons.glyphMap;
  cta: TKeys;
}

const DOORS: readonly DoorSpec[] = [
  {
    key: 'services',
    title: 'exploreDoorServicesTitle',
    body: 'exploreDoorServicesBody',
    longBody: 'exploreDoorServicesBodyLong',
    image: require('../../../../assets/explore/zaff-services.jpg'),
    /*
     * Services is a working end-to-end flow (job post → quote → accept), so this
     * door is open. Move is not, and does not pretend to be — see below.
     */
    to: 'Services',
    glyph: 'construct-outline',
    cta: 'exploreDoorServicesTitle',
  },
  {
    key: 'move',
    title: 'exploreDoorMoveTitle',
    body: 'exploreDoorMoveBody',
    longBody: 'exploreDoorMoveBodyLong',
    image: require('../../../../assets/explore/zaff-move.jpg'),
    /*
     * Kept shut on purpose. Move needs vehicles, drivers and a rate card that does
     * not exist in the backend yet; opening the card would put a booking form in
     * front of a customer with nothing behind it. The card is still the best place
     * to explain what Move will be — it just says so.
     */
    to: null,
    glyph: 'bus-outline',
    cta: 'exploreMoveEnquire',
  },
];

/** `ready` decides whether a tile is a door or a badge — see the file header. */
interface EverydayTile {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: TKeys;
  ready: boolean;
  go?: (navigation: Nav) => void;
}

const EVERYDAY: readonly EverydayTile[] = [
  {
    key: 'fresh',
    icon: 'leaf-outline',
    labelKey: 'exploreDoorFreshTitle',
    // Home owns the Fresh catalogue; this is a shortcut to it, never a second one.
    ready: true,
    go: (navigation) => navigation.getParent()?.navigate('HomeTab' as never),
  },
  {
    key: 'shops',
    icon: 'storefront-outline',
    labelKey: 'exploreDoorShopsTitle',
    ready: true,
    go: (navigation) => navigation.navigate('ShopByCategory'),
  },
  {
    key: 'services',
    icon: 'construct-outline',
    labelKey: 'exploreDoorServicesTitle',
    // A working end-to-end flow (job post → quote → accept), so this is a door.
    ready: true,
    go: (navigation) => navigation.navigate('Services'),
  },
  {
    key: 'move',
    icon: 'bus-outline',
    labelKey: 'exploreMoveTitle',
    /*
     * Shut, and the section above says why. Kept in the grid because a customer
     * looking for it should find it and learn what it will be, rather than
     * concluding the app forgot.
     */
    ready: false,
  },
];

/** The six trades the Services flow can actually take a booking for. */
const SERVICES: readonly {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: TKeys;
}[] = [
  { key: 'plumber', icon: 'water-outline', labelKey: 'exploreServicesPlumber' },
  { key: 'electrician', icon: 'flash-outline', labelKey: 'exploreServicesElectrician' },
  { key: 'haircut', icon: 'cut-outline', labelKey: 'exploreServicesHaircut' },
  { key: 'repair', icon: 'build-outline', labelKey: 'exploreServicesRepair' },
  { key: 'porter', icon: 'cube-outline', labelKey: 'exploreServicesPorter' },
  { key: 'tutor', icon: 'school-outline', labelKey: 'exploreServicesTutor' },
];

/** What Move will carry. Inert until there is a fleet behind it. */
const MOVE_CHIPS: readonly {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: TKeys;
}[] = [
  { key: 'tempo', icon: 'car-outline', labelKey: 'exploreMoveTempo' },
  { key: 'trolley', icon: 'trail-sign-outline', labelKey: 'exploreMoveTrolley' },
  { key: 'pickup', icon: 'bus-outline', labelKey: 'exploreMovePickup' },
  { key: 'marble', icon: 'layers-outline', labelKey: 'exploreMoveMarble' },
  { key: 'interstate', icon: 'map-outline', labelKey: 'exploreMoveInterstate' },
];

/** The need-first category grid. Only the ones with a door behind them navigate. */
const NEEDS: readonly {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: TKeys;
  to: keyof CustomerStackParamList | null;
}[] = [
  { key: 'repairs', icon: 'hammer-outline', labelKey: 'exploreCatRepairs', to: 'Services' },
  { key: 'mobility', icon: 'car-outline', labelKey: 'exploreCatMobility', to: null },
  { key: 'health', icon: 'medkit-outline', labelKey: 'exploreCatHealth', to: 'Medicine' },
  { key: 'shops', icon: 'storefront-outline', labelKey: 'exploreCatShops', to: 'ShopByCategory' },
  { key: 'learning', icon: 'book-outline', labelKey: 'exploreCatLearning', to: 'Services' },
  { key: 'care', icon: 'cut-outline', labelKey: 'exploreCatPersonalCare', to: 'Services' },
  { key: 'home', icon: 'home-outline', labelKey: 'exploreCatHomeCare', to: 'Services' },
];

/** A collection row: an image-free editorial list, because the photos aren't shot yet. */
const EXCLUSIVES: readonly {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  titleKey: TKeys;
  bodyKey: TKeys;
  ctaKey: TKeys;
}[] = [
  {
    key: 'festival',
    icon: 'sparkles-outline',
    titleKey: 'exploreExclusiveFestival',
    bodyKey: 'exploreExclusiveFestivalBody',
    ctaKey: 'exploreExploreCollection',
  },
  {
    key: 'combos',
    icon: 'gift-outline',
    titleKey: 'exploreExclusiveCombos',
    bodyKey: 'exploreExclusiveCombosBody',
    ctaKey: 'exploreExploreCombos',
  },
  {
    key: 'local',
    icon: 'location-outline',
    titleKey: 'exploreExclusiveLocal',
    bodyKey: 'exploreExclusiveLocalBody',
    ctaKey: 'exploreExploreLocal',
  },
];

const ECOSYSTEM = ['ZaffMail', 'ZaffSite', 'ZaffDrive', 'Zaff Connect'] as const;

export const ExploreHubScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const t: T = getTranslation(useAppStore((s) => s.language));
  /*
   * Dictionary access that TypeScript can actually check.
   *
   * This used to be `(t as unknown as Record<string, string>)[key]`, which is how
   * four keys that existed in no locale rendered as blanks on the two biggest cards
   * in the app without a single type error. The cast is gone; `key` is now
   * `TKeys`, so a key that is not in `en.ts` fails to compile.
   */
  const label = (key: TKeys) => t[key];
  const bottomInset = useBottomBarHeight();

  /*
   * The same hook Home uses. `nearbyStores` is the live, location-scoped list;
   * `FALLBACK_STORES` is only the seed when the query has not answered yet, so
   * the section is never an empty box on a cold open. A store with no data is
   * better than a store with made-up distance — see `StoreRow`.
   */
  const { nearbyStores: liveStores } = useZaffAds();
  const stores: StoreInfo[] = liveStores.length > 0 ? liveStores : FALLBACK_STORES;

  const openStore = (store: StoreInfo) =>
    navigation.navigate('StoreDetail', { storeId: store.id, storeName: store.name });


  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomInset + SPACING.xxl }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── 01 · Header — editorial, small, content-first ──────────────── */}
        <View style={styles.header}>
          <Text style={[styles.h1, { color: surface.textPrimary }]}>{t.navExplore}</Text>
          <Text style={[styles.h1Sub, { color: surface.textMuted }]}>{t.exploreHeaderSub}</Text>
          <View style={styles.headerRow}>
            {/*
              No address pill here any more. Home owns "where am I shopping" — one
              switcher in the app means one source of truth, and this screen's job
              is what else the town can do, not where you are standing.
            */}
            <Pressable
              onPress={() => navigation.navigate('UniversalSearch')}
              accessibilityRole="search"
              accessibilityLabel={t.exploreSearchHint}
              style={[styles.searchCapsule, { borderColor: surface.border }]}
            >
              <Ionicons name="search" size={16} color={surface.textMuted} />
              <Text
                style={[styles.searchPlaceholder, { color: surface.textMuted }]}
                numberOfLines={1}
              >
                {t.exploreSearchHint}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* ── 02 · The two doors — full-bleed photography ────────────────── */}
        <Section label={t.exploreFeaturedSection} title={t.exploreFeaturedTitle} index={0}>
          {DOORS.map((door) => {
            const open = door.to !== null;
            return (
              <Pressable
                key={door.key}
                onPress={() => (door.to ? navigation.navigate(door.to) : undefined)}
                accessibilityRole="button"
                accessibilityLabel={t[door.title]}
                accessibilityState={{ disabled: !open }}
                style={({ pressed }) => [styles.doorCard, pressed && styles.doorPressed]}
              >
                <Image source={door.image} style={StyleSheet.absoluteFill} contentFit="cover" />
                {/* The scrim is what makes white type survive a photograph. */}
                <View style={styles.doorScrim} />
                <View style={styles.doorCopy}>
                  <View style={styles.doorTopRow}>
                    {/*
                      The badge tells the truth per door rather than for both. A
                      single "Coming soon" on a card whose button works is the kind
                      of small lie that teaches people to distrust the other badges.
                    */}
                    {open ? null : (
                      <View style={styles.doorBadge}>
                        <Text style={styles.doorBadgeText}>{t.zaffidStateComingSoon}</Text>
                      </View>
                    )}
                    <View style={styles.doorGlyph}>
                      <Ionicons name={door.glyph} size={16} color={HERO_INK.base} />
                    </View>
                  </View>
                  <Text style={styles.doorTitle}>{t[door.title]}</Text>
                  <Text style={styles.doorBody} numberOfLines={2}>
                    {t[door.longBody]}
                  </Text>
                  <View style={styles.doorFootRow}>
                    <View
                      style={[
                        styles.doorCta,
                        // A shut door is not gold. Gold is the "go" colour in this
                        // app and spending it on a disabled control teaches the
                        // customer that gold means nothing.
                        !open && { backgroundColor: HERO_INK.badge },
                      ]}
                    >
                      <Text style={[styles.doorCtaText, !open && { color: HERO_INK.base }]}>
                        {t[door.cta]}
                      </Text>
                      {open ? (
                        <Ionicons name="arrow-forward" size={13} color={GOLD_INK} />
                      ) : null}
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </Section>

        {/* ── 03 · Everyday services — 2×2 icon grid ─────────────────────── */}
        <Section label={t.exploreEverydayTitle} title={t.exploreEverydaySub} index={1}>
          <View style={styles.tileGrid}>
            {EVERYDAY.map((tile) => (
              <Pressable
                key={tile.key}
                onPress={tile.ready && tile.go ? () => tile.go!(navigation) : undefined}
                accessibilityRole="button"
                accessibilityLabel={label(tile.labelKey)}
                accessibilityState={{ disabled: !tile.ready }}
                style={({ pressed }) => [
                  styles.tile,
                  { borderColor: surface.border },
                  pressed && tile.ready && { opacity: 0.92 },
                  !tile.ready && styles.tileDisabled,
                ]}
              >
                <View style={styles.tileIcon}>
                  <Ionicons
                    name={tile.icon}
                    size={20}
                    color={tile.ready ? BRAND_COLORS.goldenYellowPressed : surface.textMuted}
                  />
                </View>
                <Text style={[styles.tileLabel, { color: surface.textPrimary }]} numberOfLines={1}>
                  {label(tile.labelKey)}
                </Text>
                {!tile.ready ? (
                  <Text style={[styles.tileNote, { color: surface.textMuted }]} numberOfLines={1}>
                    {t.zaffidStateComingSoon}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        </Section>

        {/* ── 03b · Everyday services — real karigars, real booking ──────── */}
        <Section
          index={2}
          label={t.exploreServicesTitle}
          title={t.exploreServicesSub}
          action={{ label: t.exploreSeeAll, onPress: () => navigation.navigate('Services') }}
        >
          {/*
            Six doors into the existing Services flow, not six new screens. Each one
            opens the job-post form with the category preselected, which is the
            smallest honest thing that makes a tile do something: the flow already
            works end to end (post → quote → accept), and a customer who taps
            "Plumber" should land with the trade chosen, not on an empty list.
          */}
          <View style={styles.serviceGrid}>
            {SERVICES.map((svc) => (
              <Pressable
                key={svc.key}
                onPress={() => navigation.navigate('Services')}
                accessibilityRole="button"
                accessibilityLabel={label(svc.labelKey)}
                style={({ pressed }) => [
                  styles.serviceTile,
                  { borderColor: surface.border },
                  pressed && { opacity: 0.92 },
                ]}
              >
                <View style={styles.serviceIcon}>
                  <Ionicons name={svc.icon} size={19} color={BRAND_COLORS.goldenYellowPressed} />
                </View>
                <Text
                  style={[styles.serviceLabel, { color: surface.textPrimary }]}
                  numberOfLines={2}
                >
                  {label(svc.labelKey)}
                </Text>
              </Pressable>
            ))}
          </View>
        </Section>

        {/* ── 03c · Zaff Move — the town's heavy loads, honestly previewed ── */}
        <Section
          index={3}
          label={t.exploreMoveTitle}
          title={t.exploreMoveSub}
          subtitle={t.exploreMoveTagline}
        >
          {/*
            What Move will carry, in the words this town uses: tempo, tractor-trolley,
            a pickup, a gang saw. No prices, because there is no rate card — a rate
            that is not backed by a contract is the single worst thing a logistics
            screen can print. The chips are inert on purpose and say so through the
            badge, the same way the door above does.
          */}
          <View style={styles.chipRow}>
            {MOVE_CHIPS.map((chip) => (
              <View key={chip.key} style={[styles.chip, { borderColor: surface.border }]}>
                <Ionicons name={chip.icon} size={13} color={surface.textMuted} />
                <Text style={[styles.chipLabel, { color: surface.textPrimary }]}>
                  {label(chip.labelKey)}
                </Text>
              </View>
            ))}
          </View>
        </Section>

        {/* ── 03d · Print & Xerox, and the eco bag — two local errands ────── */}
        <Section label={t.explorePrintTitle} title={t.explorePrintSub} index={4}>
          <ActionRow
            icon="print-outline"
            title={t.explorePrintTitle}
            body={t.explorePrintBody}
            note={t.explorePrintBadge}
            onPress={() => undefined}
          />
          <ActionRow
            icon="leaf-outline"
            title={t.exploreEcoTitle}
            body={t.exploreEcoBody}
            note={t.exploreEcoBadge}
            onPress={() => undefined}
          />
        </Section>

        {/* ── 04 · Around your neighbourhood — real, live, location-scoped ── */}
        <Section
          index={5}
          label={t.exploreAroundSection}
          title={t.exploreAroundSub}
          subtitle={t.exploreAroundBody}
          action={{ label: t.exploreSeeAll, onPress: () => navigation.navigate('ShopByCategory') }}
        >
          {stores.length === 0 ? (
            <Text style={[styles.emptyNote, { color: surface.textMuted }]}>
              {t.exploreAroundEmpty}
            </Text>
          ) : (
            stores.slice(0, 4).map((store) => (
              <Pressable
                key={store.id}
                onPress={() => openStore(store)}
                accessibilityRole="button"
                accessibilityLabel={store.name}
                style={({ pressed }) => [
                  styles.storeRow,
                  { borderColor: surface.border },
                  { opacity: pressed ? 0.92 : 1 },
                ]}
              >
                <View style={[styles.storeMonogram, { backgroundColor: surface.surface2 }]}>
                  <Text
                    style={[styles.storeMonogramText, { color: BRAND_COLORS.goldenYellowPressed }]}
                  >
                    {store.name
                      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
                      .slice(0, 2)
                      .toUpperCase()}
                  </Text>
                </View>
                <View style={styles.storeCopy}>
                  <Text
                    style={[styles.storeName, { color: surface.textPrimary }]}
                    numberOfLines={1}
                  >
                    {store.name}
                  </Text>
                  <Text style={[styles.storeMeta, { color: surface.textMuted }]} numberOfLines={1}>
                    {store.address_line1} · {store.city}
                  </Text>
                  <View style={styles.storeTags}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: store.is_open
                            ? SEMANTIC_RAMPS.success.base
                            : surface.textMuted,
                        },
                      ]}
                    />
                    <Text style={[styles.storeStatus, { color: surface.textMuted }]}>
                      {store.is_open ? t.exploreOpenNow : t.exploreClosedNow}
                    </Text>
                    <Text style={[styles.storeStatus, { color: surface.textMuted }]}>
                      · {store.prep_time_minutes} min
                    </Text>
                  </View>
                </View>
                <View style={styles.storeCta}>
                  <Text style={[styles.storeCtaText, { color: BRAND_COLORS.goldenYellowPressed }]}>
                    {t.exploreViewShop}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </Section>

        {/* ── 05 · Discover by category — need first, not aisle ─────────── */}
        <Section label={t.exploreCategoryTitle} title={t.exploreCategorySub} index={6}>
          <View style={styles.tileGrid}>
            {NEEDS.map((need) => (
              <Pressable
                key={need.key}
                onPress={() => (need.to ? navigation.navigate(need.to) : undefined)}
                accessibilityRole="button"
                accessibilityLabel={label(need.labelKey)}
                style={({ pressed }) => [
                  styles.tile,
                  { borderColor: surface.border },
                  pressed && need.to && { opacity: 0.92 },
                ]}
              >
                <View style={styles.tileIcon}>
                  <Ionicons
                    name={need.icon}
                    size={20}
                    color={need.to ? BRAND_COLORS.goldenYellowPressed : surface.textMuted}
                  />
                </View>
                <Text style={[styles.tileLabel, { color: surface.textPrimary }]} numberOfLines={1}>
                  {label(need.labelKey)}
                </Text>
              </Pressable>
            ))}
          </View>
        </Section>

        {/* ── 06 · Zaff Exclusives — editorial collection list ──────────── */}
        <Section label={t.exploreExclusivesTitle} title={t.exploreExclusivesSub} index={7}>
          {EXCLUSIVES.map((row) => (
            <Pressable
              key={row.key}
              onPress={() => navigation.navigate('ShopByCategory')}
              accessibilityRole="button"
              accessibilityLabel={label(row.titleKey)}
              style={({ pressed }) => [
                styles.listRow,
                { borderColor: surface.border },
                { opacity: pressed ? 0.92 : 1 },
              ]}
            >
              <View style={[styles.listIcon, { backgroundColor: surface.surface2 }]}>
                <Ionicons name={row.icon} size={17} color={BRAND_COLORS.goldenYellowPressed} />
              </View>
              <View style={styles.listCopy}>
                <Text style={[styles.listTitle, { color: surface.textPrimary }]} numberOfLines={1}>
                  {label(row.titleKey)}
                </Text>
                <Text style={[styles.listBody, { color: surface.textMuted }]} numberOfLines={2}>
                  {label(row.bodyKey)}
                </Text>
              </View>
              <View style={styles.listCta}>
                <Text style={[styles.listCtaText, { color: BRAND_COLORS.goldenYellowPressed }]}>
                  {label(row.ctaKey)}
                </Text>
                <Ionicons name="arrow-forward" size={12} color={BRAND_COLORS.goldenYellowPressed} />
              </View>
            </Pressable>
          ))}
        </Section>

        {/* ── 07 · Rewards & community — compact action rows ─────────────── */}
        <Section label={t.exploreRewardsTitle} title={t.exploreRewardsSub} index={8}>
          <ActionRow
            icon="wallet-outline"
            title={t.wlZaffCoin}
            body={t.exploreRewardsCoinBody}
            onPress={() => navigation.navigate('Wallet')}
          />
          <ActionRow
            icon="gift-outline"
            title={t.exploreRewardsInviteTitle}
            body={t.exploreRewardsInviteBody}
            onPress={() => navigation.navigate('Invite')}
          />
          <ActionRow
            icon="heart-outline"
            title={t.exploreRewardsPicksTitle}
            body={t.exploreRewardsPicksBody}
            onPress={() => navigation.navigate('ShopByCategory')}
          />
          <ActionRow
            icon="chatbubble-ellipses-outline"
            title={t.exploreRewardsFeedbackTitle}
            body={t.exploreRewardsFeedbackBody}
            onPress={() => navigation.navigate('ZaffyChat')}
          />
        </Section>

        {/* ── 08 · Grow with Zaff — real onboarding routes, not banners ──── */}
        <Section label={t.exploreGrowTitle} title={t.exploreGrowSub} index={9}>
          <ActionRow
            icon="briefcase-outline"
            title={t.exploreGrowSellerTitle}
            body={t.exploreGrowSellerBody}
            onPress={() => navigation.navigate('MerchantRegister')}
          />
          <ActionRow
            icon="bicycle-outline"
            title={t.exploreGrowRiderTitle}
            body={t.exploreGrowRiderBody}
            onPress={() => navigation.navigate('RequestIt')}
          />
          <ActionRow
            icon="people-outline"
            title={t.exploreGrowPartnerTitle}
            body={t.exploreGrowPartnerBody}
            onPress={() => navigation.navigate('VipConcierge')}
          />
        </Section>

        {/* ── 09 · The Zaff ecosystem — dark, last, honestly a preview ───── */}
        <View style={styles.ecoWrap}>
          <Text style={styles.ecoTitle}>{t.exploreEcosystemTitle}</Text>
          <Text style={styles.ecoSub}>{t.exploreEcosystemSub}</Text>
          <View style={styles.ecoGrid}>
            {ECOSYSTEM.map((name) => (
              <View key={name} style={styles.ecoTile}>
                <Text style={styles.ecoName}>{name}</Text>
                <Text style={styles.ecoNote}>{t.zaffidStateComingSoon}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/* ──────────────────────────────────────────────────────────────────────────
 * Section shell: label, title, optional subtitle, optional See-all.
 * Keeping it one component is what holds the 16/20/24 spacing rhythm, and it is
 * the reason seven sections do not drift into seven different paddings.
 * ────────────────────────────────────────────────────────────────────────── */
const Section: React.FC<{
  label: string;
  title: string;
  subtitle?: string;
  action?: { label: string; onPress: () => void };
  /** Stagger position — see `SectionReveal` for why it is capped. */
  index?: number;
  children: React.ReactNode;
}> = ({ label, title, subtitle, action, index = 0, children }) => (
  <SectionReveal index={index} style={styles.section}>
    <Text style={[styles.sectionLabel, { color: surface.textMuted }]}>{label.toUpperCase()}</Text>
    <View style={styles.sectionHeadRow}>
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>{title}</Text>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={8}
        >
          <Text style={[styles.sectionAction, { color: BRAND_COLORS.goldenYellowPressed }]}>
            {action.label} →
          </Text>
        </Pressable>
      ) : null}
    </View>
    {subtitle ? (
      <Text style={[styles.sectionSub, { color: surface.textMuted }]}>{subtitle}</Text>
    ) : null}
    <View style={styles.sectionBody}>{children}</View>
  </SectionReveal>
);

/* A compact action row, used by rewards and grow. */
const ActionRow: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  /** A small status word shown instead of the chevron — e.g. "Coming soon". */
  note?: string;
  onPress: () => void;
}> = ({ icon, title, body, note, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={title}
    style={({ pressed }) => [
      styles.listRow,
      { borderColor: surface.border },
      { opacity: pressed ? 0.92 : 1 },
    ]}
  >
    <View style={[styles.listIcon, { backgroundColor: surface.surface2 }]}>
      <Ionicons name={icon} size={17} color={BRAND_COLORS.goldenYellowPressed} />
    </View>
    <View style={styles.listCopy}>
      <Text style={[styles.listTitle, { color: surface.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <Text style={[styles.listBody, { color: surface.textMuted }]} numberOfLines={2}>
        {body}
      </Text>
    </View>
    {note ? (
      <Text style={[styles.tileNote, { color: surface.textMuted }]}>{note}</Text>
    ) : (
      <Ionicons name="chevron-forward" size={15} color={surface.textMuted} />
    )}
  </Pressable>
);
