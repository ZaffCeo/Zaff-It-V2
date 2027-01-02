/**
 * Explore v3 — Makrana's town discovery hub.
 *
 * One zone control in the hero, one search bar, a Bento showcase of all town
 * verticals, and one "Near you" list that switches between karigars, pharmacies
 * and shops. The page ends with one request CTA.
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
import { formatINR } from '@zaff-it/shared/money';
import { BRAND_COLORS, BRAND_FAMILY, RADII, SPACING } from '@zaff-it/shared/tokens';

import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useAppStore } from '@/store/useAppStore';
import { SectionHead } from '@/features/home/components/SectionHead';
import { ExploreCommandHero } from '@/features/explore/ExploreCommandHero';
import { ExploreBentoGrid } from '@/features/explore/ExploreBentoGrid';
import { ExploreViralStrip } from '@/features/explore/ExploreViralStrip';
import { OpenStateLine, SampleDataNote } from '@/features/explore/ExploreKit';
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
type NearTab = 'karigars' | 'pharmacies' | 'shops';

const ERRAND_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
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
  const [nearTab, setNearTab] = useState<NearTab>('karigars');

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

  const zoneSummaryText = translateTemplate(t.explore3ZoneSummary, language, {
    zone: zoneDisplay,
    n: String(openInZoneCount),
  });

  const nearTabs = useMemo(() => {
    const tabs: Array<{ id: NearTab; label: string }> = [];
    if (lens === 'all' || lens === 'pros_repair') {
      tabs.push({ id: 'karigars', label: t.explore3TabKarigars });
    }
    if (lens === 'all' || lens === 'food_care') {
      tabs.push({ id: 'pharmacies', label: t.explore3TabPharmacies });
    }
    if (lens === 'all' || lens === 'buy_sell_stay') {
      tabs.push({ id: 'shops', label: t.explore3TabShops });
    }
    return tabs;
  }, [lens, t]);

  const activeTab = nearTabs.some((tab) => tab.id === nearTab) ? nearTab : nearTabs[0]?.id;
  const trimmedQuery = query.trim();

  const openVertical = (route: ExploreVerticalRoute) => {
    navigation.navigate(route as never);
  };

  const openErrand = (id: string, route: 'ZaffMove' | 'RequestIt' | 'ZaffMeds' | 'ZaffyChat') => {
    if (route === 'RequestIt') {
      navigation.navigate('RequestIt', {
        initialRequest: id === 'print' ? t.explore2UtilPrint : trimmedQuery || undefined,
      });
      return;
    }
    if (route === 'ZaffyChat') {
      navigation.navigate('ZaffyChat', {
        initialQuery: trimmedQuery || undefined,
        fromScreen: 'services',
      });
      return;
    }
    navigation.navigate(route as never);
  };

  const emptyNearText =
    trimmedQuery.length > 0
      ? t.explore3EmptyMatchTitle
      : activeTab === 'karigars'
        ? t.explore2NoKarigar
        : activeTab === 'pharmacies'
          ? t.explore3NoPharmacy
          : t.explore2NoBusiness;

  const seeAllLink =
    activeTab === 'karigars'
      ? {
          label: t.explore2SeeAll,
          a11y: t.explore2A11ySeeAllKarigars,
          onPress: () => navigation.navigate('ZaffPros', {}),
        }
      : activeTab === 'pharmacies'
        ? {
            label: t.explore2SeeAll,
            a11y: t.explore2A11yOpenMeds,
            onPress: () => navigation.navigate('ZaffMeds'),
          }
        : null;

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
        {/* 1. Clean Editorial Hero: zone switcher, live town status, search, intent lenses */}
        <ExploreCommandHero
          t={t}
          zone={zone}
          zoneName={zoneDisplay}
          openCount={openInZoneCount}
          pulseHeadline={pulse.headline}
          zoneSummaryText={zoneSummaryText}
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

        {/* 2. Quick Errands Rail (1-tap Parcels, Print/Xerox, Custom Parchi, Rx, Ask Zaffy) */}
        {(lens === 'all' || trimmedQuery.length > 0) && errands.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={v3.errandRow}
            testID="explore-errands-rail"
          >
            {errands.map((item) => (
              <PressableScale
                key={item.id}
                testID={`explore-errand-${item.id}`}
                onPress={() => openErrand(item.id, item.route)}
                containerStyle={v3.errandChip}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${item.subtitle}`}
              >
                <Ionicons
                  name={ERRAND_ICONS[item.id] ?? 'flash-outline'}
                  size={15}
                  color={BRAND_COLORS.goldenYellowPressed}
                />
                <Text style={v3.errandChipText} numberOfLines={1}>
                  {item.title}
                </Text>
              </PressableScale>
            ))}
          </ScrollView>
        ) : null}

        {/* 3. Illustrated Multi-Vertical Bento Showcase */}
        {verticals.length > 0 ? (
          <SectionReveal index={0} style={v3.sectionWrap}>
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

        {/* 4. Smart Search Bridge (Store Catalogue + Ask Zaffy) when typing a query */}
        {trimmedQuery.length > 0 ? (
          <View style={v3.sectionWrap} testID="explore-search-bridge">
            <View style={v3.bridgeCard}>
              <Text style={v3.bridgeTitle} numberOfLines={1}>
                {trimmedQuery}
              </Text>
              <View style={v3.bridgeBtnRow}>
                <PressableScale
                  onPress={() =>
                    navigation.navigate('UniversalSearch', { initialQuery: trimmedQuery })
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
                  <Text style={v3.escapeCtaText} numberOfLines={1}>
                    {translateTemplate(t.explore3ZaffyBridgeCta, language, {
                      query: trimmedQuery,
                    })}
                  </Text>
                </PressableScale>
              </View>
            </View>
          </View>
        ) : null}

        {/* 5. One Near-you list: karigars, pharmacies and shops */}
        {activeTab ? (
          <SectionReveal index={1} style={v3.sectionWrap}>
            <SectionHead
              title={t.explore2NearYou}
              icon="location-outline"
              surface={surface}
              topGap={0}
              padHorizontal={0}
              trailing={
                seeAllLink ? (
                  <Pressable
                    onPress={seeAllLink.onPress}
                    accessibilityRole="button"
                    accessibilityLabel={seeAllLink.a11y}
                    hitSlop={8}
                  >
                    <Text style={v3.sectionLink}>{seeAllLink.label}</Text>
                  </Pressable>
                ) : undefined
              }
            />

            {nearTabs.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={v3.lensRow}
              >
                {nearTabs.map((tab) => {
                  const active = tab.id === activeTab;
                  return (
                    <PressableScale
                      key={tab.id}
                      testID={`explore-near-tab-${tab.id}`}
                      onPress={() => setNearTab(tab.id)}
                      containerStyle={active ? [v3.lensChip, v3.lensChipActive] : v3.lensChip}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={tab.label}
                    >
                      <Text
                        style={[v3.lensChipText, active && v3.lensChipTextActive]}
                        numberOfLines={1}
                      >
                        {tab.label}
                      </Text>
                    </PressableScale>
                  );
                })}
              </ScrollView>
            ) : null}

            {activeTab === 'karigars' ? (
              karigars.length === 0 ? (
                <Text style={kitStyles.empty}>{emptyNearText}</Text>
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
              )
            ) : null}

            {activeTab === 'pharmacies' ? (
              pharmacies.length === 0 ? (
                <Text style={kitStyles.empty}>{emptyNearText}</Text>
              ) : (
                pharmacies.map((p) => (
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
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={surface.textMuted} />
                  </PressableScale>
                ))
              )
            ) : null}

            {activeTab === 'shops' ? (
              businesses.length === 0 ? (
                <Text style={kitStyles.empty}>{emptyNearText}</Text>
              ) : (
                businesses.map((b) => (
                  <PressableScale
                    key={b.id}
                    testID={`explore-biz-${b.id}`}
                    onPress={() => navigation.navigate('RequestIt', { initialRequest: b.shopName })}
                    containerStyle={kitStyles.cardRow}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('{x0}, {x1}', language, {
                      x0: b.shopName,
                      x1: b.categoryLabel,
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
                      <Ionicons name="storefront" size={19} color={BRAND_COLORS.inkDeep} />
                    </View>
                    <View style={kitStyles.rowBody}>
                      <Text style={kitStyles.rowTitle} numberOfLines={1}>
                        {b.shopName}
                      </Text>
                      <Text style={kitStyles.rowSub} numberOfLines={1}>
                        {b.categoryLabel} · {b.zoneLabel} ·{' '}
                        {translateTemplate(t.explore3OutletsCount, language, {
                          n: String(b.outletCount),
                        })}
                      </Text>
                      <OpenStateLine openState={b.openState} />
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={surface.textMuted} />
                  </PressableScale>
                ))
              )
            ) : null}
          </SectionReveal>
        ) : null}

        {/* 6. Viral Growth Loop (1-Tap Share + Invite + Zaff Pro Club) */}
        {lens === 'all' && trimmedQuery.length === 0 ? (
          <SectionReveal index={2}>
            <ExploreViralStrip
              t={t}
              onOpenInvite={() => navigation.navigate('Invite')}
              onOpenPro={() => navigation.navigate('Pro')}
            />
          </SectionReveal>
        ) : null}

        <SampleDataNote t={t} what={t.explore2SampleWhatExplore} />

        {/* 7. One request CTA */}
        <SectionReveal index={3} style={v3.sectionWrap}>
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
