/**
 * Explore v3 — Makrana's town discovery hub, rebuilt from scratch.
 *
 * Brings together every live & showcase vertical in one warm-cream, frosted-glass
 * surface: Command Hero (zone switcher, Coin Wallet, Account, Smart Search +
 * Zaffy AI + Parchi scan, intent lenses), IST-aware Town Pulse, Illustrated
 * Bento Showcase (Move, Food, Pros, Meds, ReUse, Property, Laundry, Custom Jobs),
 * Quick Errands Strip, Zone-filtered Karigars & Licensed Pharmacies, 1-tap Viral
 * Share & Zaff Pro loop, Local Shops Directory, and Universal Search/Zaffy bridge.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '@/components/LocalizedText';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import type { CustomerStackParamList } from '@/navigation/types';
import { PressableScale, ScreenShell, SectionReveal } from '@/shared/ui';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { formatINR } from '@zaff-it/shared/money';
import { BRAND_COLORS, BRAND_FAMILY, RADII, SPACING } from '@zaff-it/shared/tokens';

import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useAppStore } from '@/store/useAppStore';
import { SectionHead } from '@/features/home/components/SectionHead';
import { ExploreCommandHero } from '@/features/explore/ExploreCommandHero';
import { ExploreBentoGrid } from '@/features/explore/ExploreBentoGrid';
import { ExploreViralStrip } from '@/features/explore/ExploreViralStrip';
import {
  MascotScene,
  OpenStateLine,
  SampleDataNote,
  TrustBadges,
  ZoneStrip,
} from '@/features/explore/ExploreKit';
import {
  availableNowCount,
  matchesZoneAndQuery,
  sortByAvailability,
  visibleBusinesses,
} from '@/features/explore/exploreLogic';
import {
  buildExploreErrands,
  buildExploreVerticals,
  currentIstHour,
  filterExploreErrands,
  filterExploreVerticals,
  resolveTownPulse,
  type ExploreErrandAction,
  type ExploreLens,
  type ExploreVerticalRoute,
} from '@/features/explore/exploreDiscovery';
import {
  karigars as karigarRows,
  localBusinesses as businessRows,
  pharmacies as pharmacyRows,
  zoneLabel,
} from '@/features/explore/exploreSeed';
import type { ExploreZone } from '@/features/explore/exploreTypes';
import { styles as kitStyles, surface } from '@/features/explore/exploreStyles';
import { exploreV3Styles as v3 } from '@/features/explore/exploreDiscoveryStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

const ERRAND_ICON: Record<ExploreErrandAction['id'], keyof typeof Ionicons.glyphMap> = {
  parcel: 'cube-outline',
  print: 'print-outline',
  parchi: 'document-text-outline',
  rx: 'medkit-outline',
  zaffy: 'chatbubble-ellipses-outline',
};

export const ExploreScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<Nav>();
  const onScrollChrome = useAutoHideBar();
  const bottomBarHeight = useBottomBarHeight();

  const [zone, setZone] = useState<ExploreZone>('all');
  const [lens, setLens] = useState<ExploreLens>('all');
  const [query, setQuery] = useState('');

  const seed = useMemo(
    () => ({
      karigars: karigarRows(t),
      pharmacies: pharmacyRows(t),
      businesses: businessRows(t),
    }),
    [t],
  );

  const openKarigarTotal = useMemo(() => availableNowCount(seed.karigars), [seed.karigars]);
  const openPharmacyTotal = useMemo(() => availableNowCount(seed.pharmacies), [seed.pharmacies]);

  const verticals = useMemo(
    () => filterExploreVerticals(buildExploreVerticals(t, openKarigarTotal), lens, query),
    [t, openKarigarTotal, lens, query],
  );

  const errands = useMemo(() => filterExploreErrands(buildExploreErrands(t), query), [t, query]);

  const karigars = useMemo(
    () => sortByAvailability(matchesZoneAndQuery(seed.karigars, zone, query)).slice(0, 3),
    [seed.karigars, zone, query],
  );

  const pharmacies = useMemo(
    () => sortByAvailability(matchesZoneAndQuery(seed.pharmacies, zone, query)).slice(0, 2),
    [seed.pharmacies, zone, query],
  );

  const businesses = useMemo(
    () => visibleBusinesses(seed.businesses, zone, query),
    [seed.businesses, zone, query],
  );

  const pulse = useMemo(
    () => resolveTownPulse(currentIstHour(), openKarigarTotal, openPharmacyTotal, t),
    [openKarigarTotal, openPharmacyTotal, t],
  );

  const zoneDisplay = zone === 'all' ? t.explore2ZoneAll : zoneLabel(t, zone);
  const openInZoneCount = useMemo(() => {
    const zoneK = availableNowCount(seed.karigars.filter((k) => zone === 'all' || k.zone === zone));
    const zoneP = availableNowCount(
      seed.pharmacies.filter((p) => zone === 'all' || p.zone === zone),
    );
    return zoneK + zoneP;
  }, [seed.karigars, seed.pharmacies, zone]);

  const openVertical = (route: ExploreVerticalRoute) => {
    navigation.navigate(route as never);
  };

  const openErrand = (item: ExploreErrandAction) => {
    if (item.route === 'ZaffyChat') {
      navigation.navigate('ZaffyChat', {
        initialQuery: query.trim() || undefined,
        fromScreen: 'services',
      });
      return;
    }
    navigation.navigate(item.route as never);
  };

  const trimmedQuery = query.trim();
  const hasAnyResults =
    verticals.length > 0 || karigars.length > 0 || pharmacies.length > 0 || businesses.length > 0;

  const showPros = lens === 'all' || lens === 'pros_repair';
  const showMeds = lens === 'all' || lens === 'food_care';

  return (
    <ScreenShell>
      <ScrollView
        contentContainerStyle={[
          v3.scroll,
          { paddingBottom: SPACING.xxxl + bottomBarHeight + SPACING.md },
        ]}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1. Aurora Command Hero + Zone Switcher + Smart Omni Search + Lenses */}
        <ExploreCommandHero
          t={t}
          zone={zone}
          zoneName={zoneDisplay}
          openCount={openInZoneCount}
          query={query}
          lens={lens}
          onChangeQuery={setQuery}
          onSelectZone={setZone}
          onSelectLens={setLens}
          onOpenWallet={() => navigation.navigate('Wallet')}
          onOpenAccount={() => navigation.navigate('AccountTab' as never)}
          onScan={() => navigation.navigate('RequestIt', {})}
          onOpenZaffy={() =>
            navigation.navigate('ZaffyChat', {
              initialQuery: trimmedQuery || undefined,
              fromScreen: 'services',
            })
          }
        />

        {/* 2. Honest Time-of-Day Makrana Pulse */}
        <SectionReveal index={0}>
          <View style={v3.pulseStrip} testID="explore-town-pulse">
            <View style={v3.pulseIconBox}>
              <Ionicons
                name={pulse.window === 'night' ? 'moon-outline' : 'sunny-outline'}
                size={18}
                color={surface.greenChipText}
              />
            </View>
            <View style={v3.pulseBody}>
              <Text style={v3.pulseHeadline} numberOfLines={2}>
                {pulse.headline}
              </Text>
              <Text style={v3.pulseSub} numberOfLines={1}>
                {translateTemplate(t.explore3ZoneSummary, language, {
                  zone: zoneDisplay,
                  n: String(openInZoneCount),
                })}
              </Text>
            </View>
          </View>
        </SectionReveal>

        {/* 3. Illustrated Multi-Vertical Bento Showcase */}
        {verticals.length > 0 ? (
          <SectionReveal index={1} style={v3.sectionWrap}>
            <SectionHead
              title={t.explore2Ecosystem}
              icon="compass-outline"
              surface={surface}
              topGap={0}
              padHorizontal={0}
            />
            <ExploreBentoGrid cards={verticals} onSelect={openVertical} />
          </SectionReveal>
        ) : null}

        {/* 4. Quick Errands Strip */}
        {errands.length > 0 ? (
          <SectionReveal index={2} style={{ gap: SPACING.sm }}>
            <View style={{ paddingHorizontal: SPACING.screenPadding }}>
              <SectionHead
                title={t.explore2Utilities}
                icon="flash-outline"
                surface={surface}
                topGap={0}
                padHorizontal={0}
              />
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={v3.errandsRow}
            >
              {errands.map((u) => (
                <PressableScale
                  key={u.id}
                  testID={`explore-errand-${u.id}`}
                  onPress={() => openErrand(u)}
                  containerStyle={v3.errandChip}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('{x0}. {x1}', language, {
                    x0: u.title,
                    x1: u.subtitle,
                  })}
                >
                  {u.id === 'zaffy' ? (
                    <ZaffyMark size={15} color={surface.textPrimary} />
                  ) : (
                    <Ionicons name={ERRAND_ICON[u.id]} size={16} color={BRAND_FAMILY.brandInk} />
                  )}
                  <Text style={v3.errandChipText} numberOfLines={1}>
                    {u.title}
                  </Text>
                </PressableScale>
              ))}
            </ScrollView>
          </SectionReveal>
        ) : null}

        {/* 5. Zone Strip + Trusted Karigars Near You */}
        {showPros ? (
          <SectionReveal index={3} style={{ gap: SPACING.sm }}>
            <View style={{ paddingHorizontal: SPACING.screenPadding }}>
              <SectionHead
                title={t.explore2Services}
                icon="location-outline"
                surface={surface}
                topGap={0}
                padHorizontal={0}
              />
            </View>
            <ZoneStrip selected={zone} onSelect={setZone} t={t} />
            <View style={v3.sectionWrap}>
              <SectionHead
                title={t.explore2NearYou}
                icon="construct-outline"
                surface={surface}
                topGap={SPACING.xs}
                padHorizontal={0}
                trailing={
                  <Pressable
                    onPress={() => navigation.navigate('ZaffPros', {})}
                    accessibilityRole="button"
                    accessibilityLabel={t.explore2A11ySeeAllKarigars}
                    hitSlop={8}
                  >
                    <Text style={v3.sectionLink}>{t.explore2SeeAll}</Text>
                  </Pressable>
                }
              />
              {karigars.length === 0 ? (
                <Text style={kitStyles.empty}>{t.explore2NoKarigar}</Text>
              ) : (
                karigars.map((k) => (
                  <PressableScale
                    key={k.id}
                    testID={`explore-karigar-${k.id}`}
                    onPress={() => navigation.navigate('ZaffPros', { kind: k.kind })}
                    containerStyle={kitStyles.cardRow}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                      x0: k.name,
                      x1: k.roleLabel,
                    })}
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
                    <View style={kitStyles.rowBody}>
                      <Text style={kitStyles.rowTitle} numberOfLines={1}>
                        {k.name}
                      </Text>
                      <Text style={kitStyles.rowSub} numberOfLines={2}>
                        {k.roleLabel} · {k.zoneLabel}
                        {k.distanceKm ? ` · ${k.distanceKm} km` : ''}
                      </Text>
                      <OpenStateLine openState={k.openState} />
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <Text style={kitStyles.metaText}>{t.explore3VisitFeeLabel}</Text>
                      <Text style={kitStyles.price}>
                        {formatINR(k.visitFeeInr * 100, { trimZeros: true })}
                      </Text>
                    </View>
                  </PressableScale>
                ))
              )}
            </View>
          </SectionReveal>
        ) : null}

        {/* 6. Licensed Pharmacies */}
        {showMeds && pharmacies.length > 0 ? (
          <SectionReveal index={4} style={v3.sectionWrap}>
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
                  <Text style={v3.sectionLink}>{t.explore2RxUpload}</Text>
                </Pressable>
              }
            />
            {pharmacies.map((p) => (
              <PressableScale
                key={p.id}
                testID={`explore-pharmacy-${p.id}`}
                onPress={() => navigation.navigate('ZaffMeds')}
                containerStyle={kitStyles.cardRow}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                  x0: p.name,
                  x1: p.zoneLabel,
                })}
              >
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: RADII.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: surface.offChipBg,
                  }}
                >
                  <Ionicons name="medkit" size={19} color={surface.greenChipText} />
                </View>
                <View style={kitStyles.rowBody}>
                  <Text style={kitStyles.rowTitle} numberOfLines={2}>
                    {p.name}
                  </Text>
                  <Text style={kitStyles.rowSub} numberOfLines={1}>
                    {p.licenseLabel} · {p.zoneLabel} · {p.deliveryEtaLabel}
                  </Text>
                  <OpenStateLine openState={p.openState} />
                  <TrustBadges
                    verified={p.verified}
                    insured={false}
                    verifiedLabel={t.explore2Licensed}
                    t={t}
                  />
                </View>
                <Ionicons name="chevron-forward" size={17} color={surface.textMuted} />
              </PressableScale>
            ))}
          </SectionReveal>
        ) : null}

        {/* 7. Viral Growth Loop (1-Tap Share + Invite + Zaff Pro Club) */}
        {lens === 'all' && trimmedQuery.length === 0 ? (
          <SectionReveal index={5}>
            <ExploreViralStrip
              t={t}
              onOpenInvite={() => navigation.navigate('Invite')}
              onOpenPro={() => navigation.navigate('Pro')}
            />
          </SectionReveal>
        ) : null}

        {/* 8. Local Shops Directory + Multi-Channel Search Bridge */}
        <SectionReveal index={6} style={v3.sectionWrap}>
          <SectionHead
            title={t.explore2Businesses}
            icon="storefront-outline"
            surface={surface}
            topGap={0}
            padHorizontal={0}
          />
          {businesses.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
              {businesses.map((b) => (
                <PressableScale
                  key={b.id}
                  testID={`explore-biz-${b.id}`}
                  onPress={() => navigation.navigate('RequestIt', { initialRequest: b.shopName })}
                  style={{ width: '48%', flexGrow: 1 }}
                  containerStyle={[kitStyles.card, { minHeight: 96, gap: 4 }]}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                    x0: b.shopName,
                    x1: b.categoryLabel,
                  })}
                >
                  <Text style={kitStyles.rowTitle} numberOfLines={2}>
                    {b.shopName}
                  </Text>
                  <Text style={kitStyles.rowSub} numberOfLines={2}>
                    {b.categoryLabel}
                  </Text>
                  <Text style={kitStyles.metaText}>
                    {b.zoneLabel} ·{' '}
                    {translateTemplate(t.explore3OutletsCount, language, {
                      n: String(b.outletCount),
                    })}
                  </Text>
                  <OpenStateLine openState={b.openState} />
                </PressableScale>
              ))}
            </View>
          ) : null}

          {businesses.length === 0 || !hasAnyResults ? (
            <View style={v3.bridgeCard} testID="explore-search-bridge">
              <MascotScene size={72} />
              <Text style={v3.bridgeTitle}>
                {trimmedQuery.length > 0 ? t.explore3EmptyMatchTitle : t.explore2NoBusiness}
              </Text>
              <Text style={kitStyles.rowSub}>{t.explore2EcoProsSub}</Text>
              <View style={v3.bridgeBtnRow}>
                {trimmedQuery.length > 0 ? (
                  <PressableScale
                    onPress={() =>
                      navigation.navigate('ZaffyChat', {
                        initialQuery: trimmedQuery,
                        fromScreen: 'services',
                      })
                    }
                    containerStyle={v3.bridgePrimaryBtn}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate(t.explore3ZaffyBridgeCta, language, {
                      query: trimmedQuery,
                    })}
                  >
                    <ZaffyMark size={15} color={BRAND_FAMILY.onBrand} />
                    <Text style={v3.escapeCtaText}>
                      {translateTemplate(t.explore3ZaffyBridgeCta, language, {
                        query: trimmedQuery,
                      })}
                    </Text>
                  </PressableScale>
                ) : null}

                <PressableScale
                  onPress={() =>
                    navigation.navigate('UniversalSearch', {
                      initialQuery: trimmedQuery || undefined,
                    })
                  }
                  containerStyle={v3.bridgeSecondaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t.explore3SearchStoreCta}
                >
                  <Ionicons name="search-outline" size={15} color={surface.textPrimary} />
                  <Text style={v3.errandChipText}>{t.explore3SearchStoreCta}</Text>
                </PressableScale>

                <PressableScale
                  onPress={() =>
                    navigation.navigate('RequestIt', { initialRequest: trimmedQuery || undefined })
                  }
                  containerStyle={v3.bridgeSecondaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t.explore2RequestService}
                >
                  <Text style={v3.errandChipText}>{t.explore2RequestService}</Text>
                  <Ionicons name="arrow-forward" size={14} color={surface.textPrimary} />
                </PressableScale>
              </View>
            </View>
          ) : null}
        </SectionReveal>

        <SampleDataNote t={t} what={t.explore2SampleWhatExplore} />

        {/* 9. Honest Escape Hatch CTA */}
        <SectionReveal index={7} style={v3.sectionWrap}>
          <PressableScale
            testID="explore-request-escape"
            onPress={() =>
              navigation.navigate('RequestIt', {
                initialRequest: trimmedQuery || undefined,
              })
            }
            containerStyle={v3.escapeCard}
            accessibilityRole="button"
            accessibilityLabel={t.explore2A11yRequestService}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={v3.escapeTitle}>{t.explore2RequestTitle}</Text>
              <Text style={v3.escapeSub}>{t.explore2RequestBody}</Text>
            </View>
            <View style={v3.escapeCta}>
              <Text style={v3.escapeCtaText}>{t.explore2RequestService}</Text>
              <Ionicons name="arrow-forward" size={13} color={BRAND_FAMILY.onBrand} />
            </View>
          </PressableScale>
        </SectionReveal>
      </ScrollView>
    </ScreenShell>
  );
};
