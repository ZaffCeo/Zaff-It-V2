/**
 * Explore — the town's services hub.
 *
 * The founder's design (2026-12-10) and the spec that came with it define this
 * screen as *the* place for everything that is not groceries: rides and cargo,
 * verified karigars, pharmacies, quick errands and the local directory. Home keeps
 * selling; this screen answers "what else can Zaff do in Makrana".
 *
 * ## What is real on this screen today
 *
 * Two things, and the screen is built around saying which is which:
 *
 *   - **Request-It** and **Print & Xerox** open real, working flows (`RequestIt`
 *     takes a list or a photo and reaches a human).
 *   - **Move, Pros and Meds** open real screens that quote, filter and explain —
 *     backed by seed data, with a visible seal saying booking is not live yet.
 *
 * The alternative was four "coming soon" tiles, which is what the old hub had. A
 * customer cannot tell you what is wrong with a product they cannot see.
 *
 * ## Scrolling
 *
 * A `ScrollView`, not a FlashList: this is a fixed set of sections, ~12 cards, and
 * virtualisation would cost more than it saves. The long lists (karigars, pharmacy
 * stock) live inside the sub-screens, where a list is honestly long.
 */

import React, { useMemo, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { Text } from '@/components/LocalizedText';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';

import type { CustomerStackParamList } from '@/navigation/types';
import { ScreenShell, SectionReveal } from '@/shared/ui';
import {
  BRAND_COLORS,
  BRAND_FAMILY,
  CARD,
  RADII,
  RADIUS_ROLE,
  SPACING,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { ExploreHero } from '@/features/explore/ExploreHero';
import { SectionHead } from '@/features/home/components/SectionHead';
import {
  MascotScene,
  OpenStateLine,
  SampleDataNote,
  TrustBadges,
  ZoneStrip,
} from '@/features/explore/ExploreKit';
import {
  availableNowCount,
  sortByAvailability,
  visibleBusinesses,
} from '@/features/explore/exploreLogic';
import {
  ecosystem,
  karigars as karigarRows,
  localBusinesses as businessRows,
  pharmacies as pharmacyRows,
  quickUtilities,
  zoneLabel,
} from '@/features/explore/exploreSeed';
import type { ExploreZone, EcosystemCard } from '@/features/explore/exploreTypes';
import { ON_PHOTO, styles, surface } from '@/features/explore/exploreStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

/** Glyph per ecosystem card — the data layer stays icon-library-free. */
/**
 * The header's location pill cycles the three zones.
 *
 * It has no picker sheet yet, and a control that opens nothing is worse than one
 * that does a small true thing: the same zones the strip below filters by, in the
 * same order, so tapping the pill is a shortcut for the strip rather than a
 * decoration. Replace this with the sheet when the sheet exists.
 */
const ZONE_ORDER: ExploreZone[] = ['all', 'station_rd', 'marble_mandi', 'borawar'];
function nextZone(current: ExploreZone): ExploreZone {
  const at = ZONE_ORDER.indexOf(current);
  return ZONE_ORDER[(at + 1) % ZONE_ORDER.length];
}

const ECOSYSTEM_GLYPH: Record<EcosystemCard['glyph'], keyof typeof Ionicons.glyphMap> = {
  auto: 'car-sport',
  tools: 'construct',
  meds: 'medkit',
};

export const ExploreScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<Nav>();
  const t = getTranslation(useAppStore((s) => s.language));
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();
  const [zone, setZone] = useState<ExploreZone>('all');
  const [query, setQuery] = useState('');

  /*
   * The seed lists are built from the dictionary, not imported as constants, so a
   * language switch re-renders them. `useMemo` on `t` because a picker change is the
   * only thing that can invalidate them, and the arrays are re-created otherwise on
   * every keystroke in the search box.
   */
  const seed = useMemo(
    () => ({
      ecosystem: ecosystem(t),
      karigars: karigarRows(t),
      pharmacies: pharmacyRows(t),
      quickUtilities: quickUtilities(t),
      businesses: businessRows(t),
    }),
    [t],
  );

  /*
   * The hub's zones filter the hub's own sections, not the sub-screens: Move, Pros
   * and Meds each carry the strip themselves so a customer who deep-links into
   * Meds is not stuck with whatever the hub had selected.
   */
  const karigars = useMemo(
    () =>
      sortByAvailability(seed.karigars.filter((k) => zone === 'all' || k.zone === zone)).slice(
        0,
        2,
      ),
    [zone, seed],
  );
  const pharmacies = useMemo(
    () => seed.pharmacies.filter((p) => zone === 'all' || p.zone === zone).slice(0, 1),
    [zone, seed],
  );
  const businesses = useMemo(
    () => visibleBusinesses(seed.businesses, zone, query),
    [seed, zone, query],
  );
  const openKarigars = useMemo(() => availableNowCount(seed.karigars), [seed]);

  const go = (route: EcosystemCard['route']) => navigation.navigate(route);

  return (
    <ScreenShell>
      {/*
        The floating dock overlaps whatever scrolls under it. The shared `scroll`
        style stays dock-agnostic because pushed screens have no dock; this tab
        root adds the measured height, so the last card can clear the bar instead
        of ending underneath it.
      */}
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: SPACING.xxxl + bottomBarHeight + SPACING.md },
        ]}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Hero: where you are, what this is, how to search it ──────────── */}
        <ExploreHero
          title={t.explore2Title}
          subtitle={t.explore2Sub}
          zoneName={zone === 'all' ? t.explore2ZoneAll : zoneLabel(t, zone)}
          searchHint={t.explore2SearchHint}
          scanLabel={t.a11yScanParchi}
          clearLabel={t.exploreClearSearch}
          walletLabel={t.a11yOpenWalletChip}
          accountLabel={t.a11yOpenAccountChip}
          query={query}
          onChangeQuery={setQuery}
          onOpenWallet={() => navigation.navigate('Wallet' as never)}
          onOpenAccount={() => navigation.navigate('AccountTab' as never)}
          onScan={() => navigation.navigate('RequestIt', {})}
          onOpenZone={() => setZone(nextZone(zone))}
        />
        {/* ── Ecosystem: three doors, all open ─────────────────────────────── */}
        <SectionReveal index={0} style={styles.section}>
          <SectionHead
            title={t.explore2Ecosystem}
            icon="compass-outline"
            surface={surface}
            topGap={0}
            padHorizontal={0}
          />
          <View style={{ gap: SPACING.sm }}>
            {seed.ecosystem.map((card) => (
              <Pressable
                key={card.id}
                onPress={() => go(card.route)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('{x0}. {x1}. {x2}', language, {
                  x0: card.title,
                  x1: card.subtitle,
                  x2: card.stateLabel,
                })}
                style={({ pressed }) => [styles.door, pressed && styles.btnPressed]}
              >
                <View style={styles.doorIcon}>
                  <Ionicons
                    name={ECOSYSTEM_GLYPH[card.glyph]}
                    size={21}
                    color={BRAND_COLORS.inkDeep}
                  />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.doorTitle} numberOfLines={1}>
                    {card.title}
                  </Text>
                  {/*
                    Subtitle and state share one line, subtitle first and allowed to
                    shrink. As a separate right-hand column the state line squeezed
                    the subtitle to "Prescriptions and sto…" and then truncated
                    itself to "3 licensed …" — two clips for one row. Inline, the
                    subtitle keeps its width and the state degrades last.
                  */}
                  <View style={styles.doorMeta}>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {card.subtitle}
                    </Text>
                    <View style={styles.doorState}>
                      <View style={styles.stateDot} />
                      <Text style={styles.doorStateText} numberOfLines={1}>
                        {card.stateLabel}
                      </Text>
                    </View>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
              </Pressable>
            ))}
          </View>
        </SectionReveal>

        {/* ── Quick utilities: the errands that are actually live ──────────── */}
        <SectionReveal index={1} style={styles.section}>
          <SectionHead
            title={t.explore2Utilities}
            icon="flash-outline"
            surface={surface}
            topGap={0}
            padHorizontal={0}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -SPACING.screenPadding }}
            contentContainerStyle={{
              gap: SPACING.sm,
              paddingHorizontal: SPACING.screenPadding,
              paddingVertical: 2,
            }}
          >
            {seed.quickUtilities.map((u) => {
              const iconName: keyof typeof Ionicons.glyphMap =
                u.id === 'send_parcel'
                  ? 'cube-outline'
                  : u.id === 'print_xerox'
                    ? 'print-outline'
                    : u.id === 'request_parchi'
                      ? 'document-text-outline'
                      : 'flash-outline';
              return (
                <Pressable
                  key={u.id}
                  onPress={() => navigation.navigate(u.route, {} as never)}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('{x0}. {x1}', language, {
                    x0: u.title,
                    x1: u.subtitle,
                  })}
                  style={({ pressed }) => [
                    styles.chip,
                    CARD.flat.layers.ambient,
                    { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Ionicons name={iconName} size={15} color={BRAND_FAMILY.brandInk} />
                  <Text style={styles.chipText} numberOfLines={1}>
                    {u.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </SectionReveal>

        {/* ── Zone filter — one control, shared by every section below ─────── */}
        <SectionReveal index={2} style={{ gap: SPACING.sm }}>
          <SectionHead
            title={t.explore2Services}
            icon="location-outline"
            surface={surface}
            topGap={0}
          />
          <ZoneStrip selected={zone} onSelect={setZone} t={t} />
          <Text style={[styles.sectionSub, { paddingHorizontal: SPACING.screenPadding }]}>
            {zone === 'all'
              ? `Makrana + Borawar · ${openKarigars} karigar abhi available`
              : `${zoneLabel(t, zone)} · ${openKarigars > 0 ? t.explore2EcoProsSub : t.explore2NoKarigar}`}
          </Text>
        </SectionReveal>

        {/* ── Available near you: real people, real state ──────────────────── */}
        <SectionReveal index={3} style={styles.section}>
          <SectionHead
            title={t.explore2NearYou}
            icon="construct-outline"
            surface={surface}
            topGap={0}
            padHorizontal={0}
            trailing={
              <Pressable
                onPress={() => navigation.navigate('ZaffPros', {})}
                accessibilityRole="button"
                accessibilityLabel={t.explore2A11ySeeAllKarigars}
                hitSlop={8}
              >
                <Text style={styles.sectionLink}>{t.explore2SeeAll}</Text>
              </Pressable>
            }
          />
          {karigars.length === 0 ? (
            <Text style={styles.empty}>{t.explore2NoKarigar}</Text>
          ) : (
            karigars.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => navigation.navigate('ZaffPros', { kind: k.kind })}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                  x0: k.name,
                  x1: k.roleLabel,
                })}
                style={({ pressed }) => [styles.cardRow, pressed && styles.btnPressed]}
              >
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: RADII.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: surface.creamDeep,
                  }}
                >
                  <Ionicons name="construct" size={19} color={BRAND_COLORS.inkDeep} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {k.name}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={2}>
                    {k.roleLabel} · {k.zoneLabel}
                    {k.distanceKm ? ` · ${k.distanceKm} km` : ''}
                  </Text>
                  <OpenStateLine openState={k.openState} />
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={styles.metaText}>Visit</Text>
                  <Text style={styles.price}>
                    {formatINR(k.visitFeeInr * 100, { trimZeros: true })}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </SectionReveal>

        {/* ── Meds: one store, honest licence line ─────────────────────────── */}
        <SectionReveal index={4} style={styles.section}>
          <SectionHead
            title={t.explore2Meds}
            icon="medkit-outline"
            surface={surface}
            topGap={0}
            padHorizontal={0}
            trailing={
              <Pressable
                onPress={() => navigation.navigate('ZaffMeds')}
                accessibilityRole="button"
                accessibilityLabel={t.explore2A11yOpenMeds}
                hitSlop={8}
              >
                <Text style={styles.sectionLink}>{t.explore2RxUpload}</Text>
              </Pressable>
            }
          />
          {pharmacies.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => navigation.navigate('ZaffMeds')}
              accessibilityRole="button"
              accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                x0: p.name,
                x1: p.zoneLabel,
              })}
              style={({ pressed }) => [styles.cardRow, pressed && styles.btnPressed]}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: RADII.full,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: surface.creamDeep,
                }}
              >
                <Ionicons name="medkit" size={19} color={BRAND_COLORS.inkDeep} />
              </View>
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={2}>
                  {p.name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {p.licenseLabel} · {p.zoneLabel} · {p.deliveryEtaLabel}
                </Text>
                {/*
                  A shut shop on the hub has to say so. The old card showed the
                  licence and the delivery window for a store whose door was closed —
                  the customer found out only after tapping through. The reopening
                  time is on the row, not buried in the sub-screen.
                */}
                <OpenStateLine openState={p.openState} />
                <TrustBadges
                  verified={p.verified}
                  insured={false}
                  verifiedLabel={t.explore2Licensed}
                  t={t}
                />
              </View>
              <Ionicons name="chevron-forward" size={17} color={surface.textMuted} />
            </Pressable>
          ))}
        </SectionReveal>

        {/* ── Local directory: shops, not SKUs ─────────────────────────────── */}
        <SectionReveal index={5} style={styles.section}>
          <SectionHead
            title={t.explore2Businesses}
            icon="storefront-outline"
            surface={surface}
            topGap={0}
            padHorizontal={0}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
            {businesses.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => navigation.navigate('RequestIt', { initialRequest: b.shopName })}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                  x0: b.shopName,
                  x1: b.categoryLabel,
                })}
                style={({ pressed }) => [
                  styles.card,
                  { width: '48%', flexGrow: 1, gap: 4, minHeight: 96 },
                  pressed && styles.btnPressed,
                ]}
              >
                <Text style={styles.rowTitle} numberOfLines={2}>
                  {b.shopName}
                </Text>
                <Text style={styles.rowSub} numberOfLines={2}>
                  {b.categoryLabel}
                </Text>
                <Text style={styles.metaText}>
                  {b.zoneLabel} · {b.outletCount} listings
                </Text>
                <OpenStateLine openState={b.openState} />
              </Pressable>
            ))}
          </View>
          {/*
            Empty is a state, not a gap. The house rule puts the full mascot in
            empty states and the small mark in chrome, so a search that finds
            nothing in the directory gets the mascot plus the one action that
            helps — ask for the shop — instead of a grey line of text.
          */}
          {businesses.length === 0 ? (
            <View style={styles.emptyState}>
              <MascotScene size={72} />
              <Text style={styles.empty}>{t.explore2NoBusiness}</Text>
              <Pressable
                onPress={() => navigation.navigate('RequestIt', { initialRequest: query.trim() })}
                accessibilityRole="button"
                accessibilityLabel={t.explore2RequestService}
                style={({ pressed }) => [styles.cta, pressed && styles.btnPressed]}
              >
                <Text style={styles.ctaText}>{t.explore2RequestService}</Text>
                <Ionicons name="arrow-forward" size={14} color={BRAND_FAMILY.onBrand} />
              </Pressable>
            </View>
          ) : null}
        </SectionReveal>

        {/*
          The honesty seal sits at the bottom of the page now, not under the hero.
          It is not less true for being last: a customer who scrolls past every
          live row and reaches "is anything real here?" is exactly the moment the
          sentence is worth reading, and the first thing a returning customer sees
          should be the town's services, not a disclaimer about them.
        */}
        <SampleDataNote t={t} what={t.explore2SampleWhatExplore} />

        {/* ── Can't find it: the honest escape hatch ──────────────────────── */}
        <SectionReveal index={6} style={styles.section}>
          <Pressable
            onPress={() => navigation.navigate('RequestIt', {})}
            accessibilityRole="button"
            accessibilityLabel={t.explore2A11yRequestService}
            style={({ pressed }) => [
              {
                backgroundColor: SURFACE_DARK.background,
                borderRadius: RADIUS_ROLE.card,
                padding: SPACING.lg,
                flexDirection: 'row',
                alignItems: 'center',
                gap: SPACING.md,
              },
              pressed && styles.btnPressed,
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ ...TYPOGRAPHY.titleMd, color: ON_PHOTO }}>
                {t.explore2RequestTitle}
              </Text>
              <Text style={{ ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary }}>
                {t.explore2RequestBody}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: BRAND_COLORS.goldenYellow,
                borderRadius: RADII.full,
                paddingHorizontal: SPACING.md,
                minHeight: 36,
              }}
            >
              <Text style={{ ...TYPOGRAPHY.labelMd, color: BRAND_FAMILY.onBrand }}>
                {t.explore2RequestService}
              </Text>
              <Ionicons name="arrow-forward" size={13} color={BRAND_FAMILY.onBrand} />
            </View>
          </Pressable>
        </SectionReveal>
      </ScrollView>
    </ScreenShell>
  );
};
