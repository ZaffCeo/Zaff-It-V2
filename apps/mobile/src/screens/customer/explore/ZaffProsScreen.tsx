/**
 * Zaff Pros — verified karigars, filtered by zone and trade.
 *
 * ## Why there is no star rating
 *
 * The spec is blunt about it and the founder repeated it: no fabricated ratings, no
 * mock review counts. In a town where the customer and the karigar often know each
 * other, a row of gold stars is not a harmless placeholder — it is the exact signal
 * people are learning to trust. So the card carries what Zaff actually knows:
 * background-checked, insured, which zone, how far, when they can come, and the
 * visit fee that is *not* the repair price.
 *
 * ## Selection
 *
 * A trade can be chosen from the strip or arrive as a route param from the hub
 * (`ZaffPros({ kind })`). The param seeds state rather than driving it, so tapping a
 * different chip is not fighting the navigator.
 */

import React, { useMemo, useState } from 'react';
import { Text, TextInput } from '@/components/LocalizedText';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, SPACING } from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import {
  ExploreHeader,
  OpenStateLine,
  SampleDataNote,
  TrustBadges,
  ZoneStrip,
} from '@/features/explore/ExploreKit';
import {
  availableNowCount,
  matchesZoneAndQuery,
  sortByAvailability,
} from '@/features/explore/exploreLogic';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { karigars as karigarRows, serviceCategories } from '@/features/explore/exploreSeed';
import type { ExploreZone, ServiceKind } from '@/features/explore/exploreTypes';
import { styles, surface } from '@/features/explore/exploreStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;
type Route = RouteProp<CustomerStackParamList, 'ZaffPros'>;

/** `all` is a filter value; the trade strip needs its own. */
type KindFilter = ServiceKind | 'all';

export const ZaffProsScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const t = getTranslation(useAppStore((s) => s.language));

  /* Built from the dictionary so the chips and cards follow a language switch. */
  const seedKarigars = useMemo(() => karigarRows(t), [t]);
  const trades = useMemo(() => serviceCategories(t), [t]);

  const [zone, setZone] = useState<ExploreZone>('all');
  const [kind, setKind] = useState<KindFilter>(
    (route.params?.kind as ServiceKind | undefined) ?? 'all',
  );
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const inTrade = kind === 'all' ? seedKarigars : seedKarigars.filter((k) => k.kind === kind);
    return sortByAvailability(matchesZoneAndQuery(inTrade, zone, query));
  }, [kind, zone, query, seedKarigars]);

  const openNow = useMemo(() => availableNowCount(results), [results]);

  const request = (line: string) => navigation.navigate('RequestIt', { initialRequest: line });

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ExploreHeader
        title={t.explore2ProsTitle}
        subtitle={t.explore2ProsSub}
        onBack={() => {
          if (navigation.canGoBack()) navigation.goBack();
          else navigation.navigate('CustomerTabs');
        }}
        right={
          <View style={styles.zonePill}>
            <Ionicons name="shield-checkmark" size={11} color={BRAND_COLORS.goldInkDeep} />
            <Text style={styles.zonePillText}>{t.explore2ProsInsured}</Text>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: SPACING.md }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ paddingHorizontal: SPACING.screenPadding }}>
          <View style={[styles.searchWrap, { backgroundColor: surface.surface1 }]}>
            <Ionicons name="search" size={16} color={surface.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t.explore2ProsSearch}
              placeholderTextColor={surface.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
            />
          </View>
        </View>

        <ZoneStrip selected={zone} onSelect={setZone} t={t} />

        {/* ── Trades ──────────────────────────────────────────────────────── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: SPACING.sm, paddingHorizontal: SPACING.screenPadding }}
        >
          <TradeChip
            label={t.explore2ProsAll}
            on={kind === 'all'}
            onPress={() => setKind('all')}
            a11yLabel={t.explore2ProsTradeA11y.replace('{trade}', t.explore2ProsAll)}
          />
          {trades.map((c) => (
            <TradeChip
              key={c.id}
              label={c.title}
              on={kind === c.id}
              onPress={() => setKind(c.id)}
              a11yLabel={t.explore2ProsTradeA11y.replace('{trade}', c.title)}
            />
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: SPACING.screenPadding }}>
          <SampleDataNote t={t} what={t.explore2SampleWhatKarigars} />
        </View>

        {/* ── The list ─────────────────────────────────────────────────────── */}
        <View style={[styles.section, { gap: SPACING.sm }]}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>
              {kind === 'all' ? t.explore2NearYou : trades.find((c) => c.id === kind)?.title}
            </Text>
            <Text style={styles.sectionLink}>
              {openNow} {t.explore2OpenNow}
            </Text>
          </View>

          {results.length === 0 ? (
            <View style={[styles.card, { alignItems: 'center', paddingVertical: SPACING.xl }]}>
              <Ionicons name="search-outline" size={30} color={surface.textMuted} />
              <Text style={styles.empty}>{t.explore2ProsEmpty}</Text>
              <Pressable
                onPress={() => {
                  setZone('all');
                  setKind('all');
                  setQuery('');
                }}
                accessibilityRole="button"
                accessibilityLabel={t.a11yClearFilters}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text style={styles.sectionLink}>{t.explore2ProsClear}</Text>
              </Pressable>
            </View>
          ) : (
            results.map((k) => (
              <View key={k.id} style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.md }}>
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: RADII.full,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: surface.creamDeep,
                    }}
                  >
                    <Ionicons name="construct" size={20} color={BRAND_COLORS.inkDeep} />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {k.name}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {k.roleLabel}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.metaText, { color: surface.textSecondary }]} numberOfLines={2}>
                  {k.handlesLabel}
                </Text>

                <View style={styles.metaRow}>
                  <Ionicons name="location-outline" size={12} color={surface.textMuted} />
                  <Text style={styles.metaText}>
                    {k.zoneLabel}
                    {k.distanceKm !== null ? ` · ${k.distanceKm} km` : ''}
                  </Text>
                  <Text style={styles.metaDot}>·</Text>
                  <Text style={styles.metaText}>{k.etaLabel}</Text>
                </View>

                <OpenStateLine openState={k.openState} />
                <TrustBadges verified={k.verified} insured={k.insured} t={t} />

                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: SPACING.xs,
                    gap: SPACING.sm,
                  }}
                >
                  <View>
                    <Text style={styles.metaText}>{t.explore2VisitFee}</Text>
                    <Text style={[styles.price, { fontVariant: ['tabular-nums'] }]}>
                      {formatINR(k.visitFeeInr * 100, { trimZeros: true })}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      request(
                        `${k.name} — ${k.roleLabel} (${k.zoneLabel}) — ${t.explore2VisitFee} ${formatINR(k.visitFeeInr * 100, { trimZeros: true })}`,
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel={t.explore2ProsScheduleA11y.replace('{name}', k.name)}
                    style={({ pressed }) => [
                      styles.ctaDark,
                      { minHeight: 44, flex: 1, maxWidth: 180 },
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <Text style={styles.ctaDarkText}>{t.explore2ProsSchedule}</Text>
                    <Ionicons name="arrow-forward" size={14} color={BRAND_COLORS.pureWhite} />
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        <View style={{ paddingHorizontal: SPACING.screenPadding }}>
          <Text style={[styles.metaText, { textAlign: 'center' }]}>{t.explore2VisitOnly}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const TradeChip: React.FC<{
  label: string;
  on: boolean;
  onPress: () => void;
  /** Screen-reader label, translated by the caller that has the dictionary. */
  a11yLabel: string;
}> = ({ label, on, onPress, a11yLabel }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityState={{ selected: on }}
    accessibilityLabel={a11yLabel}
    style={[styles.chip, { minHeight: 44, justifyContent: 'center' }, on && styles.chipOn]}
  >
    <Text style={[styles.chipText, { fontSize: 13 }, on && styles.chipTextOn]} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);
