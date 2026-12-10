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
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';

import type { CustomerStackParamList } from '@/navigation/types';
import { SectionReveal } from '@/shared/ui';
import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  BrandMark,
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
import { ON_GOLD, ON_PHOTO, styles, surface } from '@/features/explore/exploreStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

/** Glyph per ecosystem card — the data layer stays icon-library-free. */
/**
 * Hero mascot width budget, in dp.
 *
 * The source art is 2.71:1; `MascotScene` draws it at `size × 2.71`. On a 360dp
 * phone anything above ~140dp starves the headline, so the box is capped here and
 * the copy reserves this much — see the hero for the arithmetic.
 */
const MASCOT_W = 132;

const ECOSYSTEM_GLYPH: Record<EcosystemCard['glyph'], keyof typeof Ionicons.glyphMap> = {
  auto: 'car-sport',
  tools: 'construct',
  meds: 'medkit',
};

export const ExploreScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const t = getTranslation(useAppStore((s) => s.language));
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
    <SafeAreaView style={styles.screen} edges={['top']}>
      {/*
        The floating dock overlaps whatever scrolls under it. The shared `scroll`
        style stays dock-agnostic because pushed screens have no dock; this tab
        root adds the measured height, so the last card can clear the bar instead
        of ending underneath it.
      */}
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: SPACING.xxxl + bottomBarHeight }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Hero: gold, the mascot, and what the town can do ─────────────── */}
        <View style={[styles.goldHead, { paddingBottom: SPACING.xl, gap: SPACING.sm }]}>
          <View style={styles.headRow}>
            <View style={styles.headLeft}>
              {/*
                Explore is a tab root, so the stack usually has nothing to pop —
                `canGoBack()` is false on a cold start. A back control that does
                nothing is worse than none, so it falls back to Home, which is
                where a customer would go to leave Explore anyway.
              */}
              <Pressable
                onPress={() => {
                  if (navigation.canGoBack()) navigation.goBack();
                  else navigation.navigate('HomeTab' as never);
                }}
                accessibilityRole="button"
                accessibilityLabel={t.a11yBack}
                hitSlop={8}
                style={styles.headIconBtn}
              >
                <Ionicons name="arrow-back" size={19} color={ON_GOLD} />
              </Pressable>
              <BrandMark size={26} />
              <View style={styles.zonePill}>
                <Ionicons name="location" size={12} color={ON_GOLD} />
                <Text style={styles.zonePillText} numberOfLines={1}>
                  Makrana · Borawar
                </Text>
                <Ionicons name="chevron-down" size={12} color={ON_GOLD} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              {/*
                This used to read `1,240` for every customer, guests included —
                a made-up wallet balance on the first screen they see. Explore
                has no wallet state of its own, and a fake number here is worse
                than no number: a customer could plan a purchase around it. The
                pill is now a plain entry point; Wallet tells the true state
                (guest = zero, signed-in = loading, never a guess).
              */}
              <Pressable
                onPress={() => navigation.navigate('Wallet' as never)}
                accessibilityRole="button"
                accessibilityLabel={t.a11yOpenWalletChip}
                style={styles.zonePill}
              >
                <Ionicons name="wallet-outline" size={13} color={ON_GOLD} />
                <Text style={styles.zonePillText}>{t.explore2Wallet}</Text>
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate('AccountTab' as never)}
                accessibilityRole="button"
                accessibilityLabel={t.a11yOpenAccountChip}
                style={styles.headIconBtn}
              >
                <Ionicons name="person-circle-outline" size={21} color={ON_GOLD} />
              </Pressable>
            </View>
          </View>

          {/*
            The mascot is **absolutely** placed in the hero's bottom-right corner, not
            laid out beside the copy.
            
            As a flex sibling it took `size × 2.4` = 269dp of a 360dp phone, leaving the
            heading about 51dp — "Explore Your City." broke mid-word and the subtitle
            stacked one word per line. Absolute placement gives the copy the full column
            (it keeps a `paddingRight` worth the mascot's visual mass) and the mascot
            simply overlaps from the corner, which is what the founder's design does.
            It is also `pointerEvents="none"`: decoration must never eat a tap on the
            search field underneath.
          */}
          {/*
            ── The overlap fix ────────────────────────────────────────────────
            `MascotScene size={116}` was 116 × 2.4 = **278dp wide** (the source art
            is 640×236, a 2.71:1 scene). The copy column only reserved
            `paddingRight: 128`, so the mascot reached 150dp into the headline and
            the subtitle — that is the "content overlap" on the hero.

            Three rules now, and the numbers are the point:

              * the mascot never takes more than `MASCOT_W` = 132dp;
              * the copy reserves exactly that plus a gap, so the two can never
                share a pixel;
              * the heading **wraps** instead of shrinking to a sliver — at 360dp
                the column is 360 − 32 (padding) − 132 − 12 = 184dp, which fits
                "Explore" / "Your City." on two lines at 30px.

            `minHeight` rather than a fixed height because at 1.5× font scale the
            heading is three lines and the block must grow, not clip.
          */}
          <View style={{ position: 'relative', minHeight: 128 }}>
            <View style={{ gap: SPACING.xs, paddingRight: MASCOT_W + SPACING.md }}>
              <Text
                style={{
                  ...TYPOGRAPHY.displayLg,
                  fontSize: 30,
                  lineHeight: 34,
                  color: ON_GOLD,
                }}
                numberOfLines={3}
              >
                {t.explore2Title}
              </Text>
              <Text
                style={{ ...TYPOGRAPHY.bodyMd, color: ON_GOLD, opacity: 0.8 }}
                numberOfLines={3}
              >
                {t.explore2Sub}
              </Text>
            </View>
            <View
              style={{
                position: 'absolute',
                right: -SPACING.screenPadding,
                bottom: 0,
                // The mascot is a scene, not a square: let it crop inside a
                // bounded box instead of dictating width from its aspect ratio.
                width: MASCOT_W,
                height: 104,
                overflow: 'hidden',
              }}
              pointerEvents="none"
            >
              <MascotScene size={104} />
            </View>
          </View>

          {/* Search is a real control: it filters the directory below. */}
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={17} color={surface.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t.explore2SearchHint}
              placeholderTextColor={surface.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
            />
            <Pressable
              onPress={() => navigation.navigate('RequestIt', {})}
              accessibilityRole="button"
              accessibilityLabel={t.a11yScanParchi}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
            >
              <Ionicons name="camera-outline" size={17} color={surface.textSecondary} />
              <Text style={{ ...TYPOGRAPHY.labelMd, color: surface.textSecondary }}>
                {t.explore2ParchiScan}
              </Text>
            </Pressable>
          </View>
        </View>

        <SampleDataNote t={t} what={t.explore2SampleWhatExplore} />

        {/* ── Ecosystem: three doors, all open ─────────────────────────────── */}
        <SectionReveal index={0} style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t.explore2Ecosystem}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
            {seed.ecosystem.map((card) => (
              <Pressable
                key={card.id}
                onPress={() => go(card.route)}
                accessibilityRole="button"
                accessibilityLabel={`${card.title}, ${card.subtitle}`}
                style={({ pressed }) => [
                  styles.card,
                  { flex: 1, alignItems: 'center', gap: SPACING.xs, paddingVertical: SPACING.lg },
                  pressed && styles.btnPressed,
                ]}
              >
                <View
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: RADII.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: surface.creamDeep,
                  }}
                >
                  <Ionicons
                    name={ECOSYSTEM_GLYPH[card.glyph]}
                    size={23}
                    color={BRAND_COLORS.inkDeep}
                  />
                </View>
                <Text style={[styles.rowTitle, { textAlign: 'center' }]} numberOfLines={1}>
                  {card.title}
                </Text>
                <Text style={[styles.rowSub, { textAlign: 'center' }]} numberOfLines={1}>
                  {card.subtitle}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Ionicons name="checkmark-circle" size={11} color={surface.greenChipText} />
                  <Text
                    style={{ ...TYPOGRAPHY.labelMd, fontSize: 10, color: surface.greenChipText }}
                  >
                    {card.stateLabel}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </SectionReveal>

        {/* ── Quick utilities: the errands that are actually live ──────────── */}
        <SectionReveal index={1} style={styles.section}>
          <Text style={styles.sectionTitle}>{t.explore2Utilities}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: SPACING.sm }}
          >
            {seed.quickUtilities.map((u) => (
              <Pressable
                key={u.id}
                onPress={() => navigation.navigate(u.route, {} as never)}
                accessibilityRole="button"
                accessibilityLabel={`${u.title}. ${u.subtitle}`}
                style={({ pressed }) => [
                  styles.chip,
                  { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
                  pressed && styles.btnPressed,
                ]}
              >
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                  }}
                />
                <Text style={styles.chipText} numberOfLines={1}>
                  {u.title}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </SectionReveal>

        {/* ── Zone filter — one control, shared by every section below ─────── */}
        <SectionReveal index={2} style={{ gap: SPACING.sm }}>
          <Text style={[styles.sectionTitle, { paddingHorizontal: SPACING.screenPadding }]}>
            {t.explore2Services}
          </Text>
          <ZoneStrip selected={zone} onSelect={setZone} t={t} />
          <Text style={[styles.sectionSub, { paddingHorizontal: SPACING.screenPadding }]}>
            {zone === 'all'
              ? `Makrana + Borawar · ${openKarigars} karigar abhi available`
              : `${zoneLabel(t, zone)} · ${openKarigars > 0 ? t.explore2EcoProsSub : t.explore2NoKarigar}`}
          </Text>
        </SectionReveal>

        {/* ── Available near you: real people, real state ──────────────────── */}
        <SectionReveal index={3} style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t.explore2NearYou}</Text>
            <Pressable
              onPress={() => navigation.navigate('ZaffPros', {})}
              accessibilityRole="button"
              accessibilityLabel={t.explore2A11ySeeAllKarigars}
              hitSlop={8}
            >
              <Text style={styles.sectionLink}>{t.explore2SeeAll}</Text>
            </Pressable>
          </View>
          {karigars.length === 0 ? (
            <Text style={styles.empty}>{t.explore2NoKarigar}</Text>
          ) : (
            karigars.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => navigation.navigate('ZaffPros', { kind: k.kind })}
                accessibilityRole="button"
                accessibilityLabel={`${k.name}, ${k.roleLabel}`}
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
                  <Text style={styles.rowSub} numberOfLines={1}>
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
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>{t.explore2Meds}</Text>
            <Pressable
              onPress={() => navigation.navigate('ZaffMeds')}
              accessibilityRole="button"
              accessibilityLabel={t.explore2A11yOpenMeds}
              hitSlop={8}
            >
              <Text style={styles.sectionLink}>{t.explore2RxUpload}</Text>
            </Pressable>
          </View>
          {pharmacies.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => navigation.navigate('ZaffMeds')}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${p.zoneLabel}`}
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
                <Text style={styles.rowTitle} numberOfLines={1}>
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
          <Text style={styles.sectionTitle}>{t.explore2Businesses}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
            {businesses.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => navigation.navigate('RequestIt', { initialRequest: b.shopName })}
                accessibilityRole="button"
                accessibilityLabel={`${b.shopName}, ${b.categoryLabel}`}
                style={({ pressed }) => [
                  styles.card,
                  { width: '48%', flexGrow: 1, gap: 4, minHeight: 96 },
                  pressed && styles.btnPressed,
                ]}
              >
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {b.shopName}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {b.categoryLabel}
                </Text>
                <Text style={styles.metaText}>
                  {b.zoneLabel} · {b.outletCount} listings
                </Text>
                <OpenStateLine openState={b.openState} />
              </Pressable>
            ))}
          </View>
          {businesses.length === 0 ? (
            <Text style={styles.empty}>{t.explore2NoBusiness}</Text>
          ) : null}
        </SectionReveal>

        {/* ── Can't find it: the honest escape hatch ──────────────────────── */}
        <SectionReveal index={6} style={styles.section}>
          <Pressable
            onPress={() => navigation.navigate('RequestIt', {})}
            accessibilityRole="button"
            accessibilityLabel={t.explore2A11yRequestService}
            style={({ pressed }) => [
              {
                backgroundColor: SURFACE_DARK.background,
                borderRadius: RADII.lg,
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
              <Text style={{ ...TYPOGRAPHY.labelMd, color: ON_GOLD }}>
                {t.explore2RequestService}
              </Text>
              <Ionicons name="arrow-forward" size={13} color={ON_GOLD} />
            </View>
          </Pressable>
        </SectionReveal>
      </ScrollView>
    </SafeAreaView>
  );
};
