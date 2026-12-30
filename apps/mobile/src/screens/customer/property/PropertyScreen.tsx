/**
 * Zaff Property — the third vertical, and its own app inside Zaff-It.
 *
 * ## Why a screen of its own, not a tab inside ReUse
 *
 * A cycle changes hands once; a house is a months-long relationship and a sale is
 * a years-long contract. The filters are different (locality, sqft, deposit,
 * "kab se khaali"), the money is different (deposit and brokerage are separate
 * asks, not a price), and the only action is "can I see it" — not "buy now".
 * Sharing a screen with ReUse would have meant one screen with two vocabularies.
 *
 * ## What this screen promises, and what it must never promise
 *
 * Browse is free and needs no sign-in. Every listing shows deposit and brokerage
 * as separate lines. Nothing here collects money: no booking amount, no token,
 * no "pay ₹500 to unlock the number" — because that payment is the most common
 * property fraud in India and we have no refund flow to answer it with.
 *
 * A RERA number is shown only when the owner typed one, always with the line that
 * we did not verify it. There is no "ownership verified" badge because ownership
 * verification would mean reading registry documents, which v1 does not do.
 *
 * The services strip (broker, lawyer, typist, stamp) is honest the same way: it
 * takes an ask, and says somebody will call. It does not list professionals who
 * do not exist yet; the asks are how we learn whom to onboard first.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';

import { Text } from '@/components/LocalizedText';
import { CrossLinkRow } from '@/components/CrossLinkRow';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';

import {
  availableLabel,
  countByIntent,
  EMPTY_FILTERS,
  filterProperties,
  moneyLines,
  sortProperties,
  specLine,
  type PropertyFilters,
  type PropertyLeadKind,
  type PropertyListing,
} from '@/features/property/propertyModel';
import { useProperties } from '@/features/property/useProperties';
import { useUserBlocksStore } from '@/features/ugc/userBlocksStore';
import { crossLinksFor } from '@/features/verticals/crossLinks';
import {
  describeFilters,
  isEmptyFilters,
  toPropertyFilters,
  type PropertySearchFilters,
} from '@/features/verticals/savedSearch';
import { useSavedSearches } from '@/features/verticals/useSavedSearches';

import { PropertyItemSheet } from './PropertyItemSheet';
import { PropertyComposeSheet } from './PropertyComposeSheet';
import { PropertyServiceSheet } from './PropertyServiceSheet';
import { propertyStyles as styles } from './propertyStyles';

const SERVICES: Array<{
  kind: PropertyLeadKind;
  icon: keyof typeof Ionicons.glyphMap;
  key: string;
}> = [
  { kind: 'broker', icon: 'people-outline', key: 'propertyServiceBroker' },
  { kind: 'legal', icon: 'document-text-outline', key: 'propertyServiceLegal' },
  { kind: 'typing', icon: 'create-outline', key: 'propertyServiceTyping' },
  { kind: 'stamp', icon: 'ribbon-outline', key: 'propertyServiceStamp' },
];

export const PropertyScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const blockedUserIds = useUserBlocksStore((s) => s.blockedUserIds);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const { data: rawData, loading, error, reload } = useProperties();
  const data = useMemo(
    () => rawData.filter((item) => !blockedUserIds.includes(item.owner_id)),
    [rawData, blockedUserIds],
  );
  const route = useRoute<RouteProp<CustomerStackParamList, 'Property'>>();

  /* A cross-link from Food ("cloud kitchen ki dukaan") or ReUse ("kiraye ka ghar")
   * arrives with the tab already chosen; landing on "all" and making the customer
   * find the chip again is the tap the link existed to save. */
  const [filters, setFilters] = useState<PropertyFilters>(() => ({
    ...EMPTY_FILTERS,
    intent: route.params?.intent ?? EMPTY_FILTERS.intent,
  }));
  const [selected, setSelected] = useState<PropertyListing | null>(null);
  const saved = useSavedSearches('property');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'login' | 'failed'>(
    'idle',
  );
  const [composeOpen, setComposeOpen] = useState(false);
  const [serviceKind, setServiceKind] = useState<PropertyLeadKind | null>(null);

  const counts = useMemo(() => countByIntent(data), [data]);
  const visible = useMemo(() => sortProperties(filterProperties(data, filters)), [data, filters]);

  const intents: Array<{ id: PropertyFilters['intent']; label: string; count: number }> = [
    { id: 'all', label: t.propertyIntentAll, count: counts.all },
    { id: 'rent', label: t.propertyIntentRent, count: counts.rent },
    { id: 'sale', label: t.propertyIntentSale, count: counts.sale },
    { id: 'commercial', label: t.propertyIntentCommercial, count: counts.commercial },
  ];

  const bhkChips: Array<{ value: number | null; label: string }> = [
    { value: null, label: t.propertyBhkAny },
    { value: 2, label: '2+' },
    { value: 3, label: '3+' },
  ];

  const specLabels = {
    bhk: t.propertyBhkLabel,
    sqft: t.propertySqft,
    floor: t.propertyFloor,
    flat: t.propertyTypeFlat,
    house: t.propertyTypeHouse,
    room: t.propertyTypeRoom,
    pg: t.propertyTypePg,
    shop: t.propertyTypeShop,
    office: t.propertyTypeOffice,
    godown: t.propertyTypeGodown,
    plot: t.propertyTypePlot,
    workshop: t.propertyTypeWorkshop,
    unfurnished: t.propertyFurnishUnfurnished,
    semi: t.propertyFurnishSemi,
    furnished: t.propertyFurnishFurnished,
  };

  /* Only the keys the customer actually chose; a saved row full of nulls would be a
   * search that matches the whole market, and an alert for everything is noise. */
  const searchFilters: PropertySearchFilters = {
    ...(filters.intent !== 'all' ? { intent: filters.intent } : {}),
    ...(filters.query.trim() ? { query: filters.query.trim() } : {}),
    ...(filters.minBhk !== null ? { minBhk: filters.minBhk } : {}),
  };
  const canSave = !isEmptyFilters('property', searchFilters);

  const saveSearch = async () => {
    if (saveState === 'saving') return;
    setSaveState('saving');
    const outcome = await saved.save(
      searchFilters,
      describeFilters('property', searchFilters, {
        intentRent: t.propertyIntentRent,
        intentSale: t.propertyIntentSale,
        intentCommercial: t.propertyIntentCommercial,
        /* Property never offers a deal, so these two labels are unreachable; the
         * param exists because one describer serves both verticals. */
        dealSell: t.propertyIntentSale,
        dealRent: t.propertyIntentRent,
        bhk: t.propertyBhkLabel,
        anywhere: t.propertyIntentAll,
      }),
    );
    setSaveState(outcome === 'saved' ? 'saved' : outcome === 'login' ? 'login' : 'failed');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
      >
        <View style={styles.topRow}>
          <Pressable
            onPress={() => {
              if (navigation.canGoBack()) navigation.goBack();
              else navigation.navigate('CustomerTabs');
            }}
            accessibilityRole="button"
            accessibilityLabel={t.a11yBack}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={20} color={WARM.ink} />
          </Pressable>
          <View style={styles.badge}>
            <Ionicons name="home" size={14} color={WARM.ink} />
            <Text style={styles.badgeText}>{t.propertyBadge}</Text>
          </View>
        </View>

        <Text style={styles.heroTitle}>{t.propertyTitle}</Text>
        <Text style={styles.heroSub}>{t.propertySub}</Text>

        {/* The owner's door. A portal where only the platform can post is a catalogue,
            not a marketplace, and the empty-state CTA below is for seekers. */}
        <Pressable
          onPress={() => setComposeOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t.propertyComposeCta}
          style={styles.composeCta}
        >
          <Ionicons name="add-circle-outline" size={16} color={WARM.cta} />
          <Text style={styles.composeCtaText}>{t.propertyComposeCta}</Text>
        </Pressable>

        {error !== null && (
          <ErrorRetryBanner
            message={t.errorGeneric}
            retryLabel={t.retryBtn}
            onRetry={() => void reload()}
          />
        )}
        {loading && <LoadingSkeleton />}

        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={WARM.muted} />
          <TextInput
            value={filters.query}
            onChangeText={(query) => setFilters((prev) => ({ ...prev, query }))}
            placeholder={t.propertySearchPlaceholder}
            placeholderTextColor={WARM.faint}
            style={styles.searchInput}
            accessibilityLabel={t.propertySearchPlaceholder}
            returnKeyType="search"
          />
          {filters.query.length > 0 && (
            <Pressable
              onPress={() => setFilters((prev) => ({ ...prev, query: '' }))}
              accessibilityRole="button"
              accessibilityLabel={t.propertyClearSearch}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={16} color={WARM.faint} />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {intents.map((option) => {
            const active = filters.intent === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => setFilters((prev) => ({ ...prev, intent: option.id }))}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {`${option.label}${option.count > 0 ? ` · ${option.count}` : ''}`}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.bhkRow}>
          {bhkChips.map((chip) => {
            const active = filters.minBhk === chip.value;
            return (
              <Pressable
                key={chip.label}
                onPress={() => setFilters((prev) => ({ ...prev, minBhk: chip.value }))}
                accessibilityRole="button"
                accessibilityLabel={`${t.propertyBhkLabel} ${chip.label}`}
                accessibilityState={{ selected: active }}
                style={[styles.bhkChip, active && styles.bhkChipActive]}
              >
                <Text style={[styles.bhkChipText, active && styles.bhkChipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {saved.rows.length > 0 && (
          <View style={styles.savedWrap}>
            <Text style={styles.savedTitle}>{t.savedSearchesTitle}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {saved.rows.map((row) => (
                <View key={row.id} style={styles.savedChip}>
                  <Pressable
                    onPress={() =>
                      setFilters(toPropertyFilters(row.filters as PropertySearchFilters))
                    }
                    accessibilityRole="button"
                    accessibilityLabel={row.label}
                  >
                    <Text style={styles.savedChipText}>{row.label}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void saved.remove(row.id)}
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

        {canSave && saveState !== 'saved' && (
          <Pressable
            onPress={() => void saveSearch()}
            disabled={saveState === 'saving'}
            accessibilityState={{ disabled: saveState === 'saving' }}
            accessibilityRole="button"
            accessibilityLabel={t.saveSearchCta}
            style={styles.saveCta}
          >
            <Ionicons name="notifications-outline" size={15} color={WARM.cta} />
            <Text style={styles.saveCtaText}>{t.saveSearchCta}</Text>
          </Pressable>
        )}
        {saveState === 'saved' && <Text style={styles.savedNote}>{t.saveSearchSaved}</Text>}
        {saveState === 'login' && (
          <Pressable
            onPress={() => navigation.navigate('LoginOtp')}
            accessibilityRole="button"
            accessibilityLabel={t.saveSearchLogin}
          >
            <Text style={styles.savedNote}>{t.saveSearchLogin}</Text>
          </Pressable>
        )}
        {saveState === 'failed' && <Text style={styles.errorNote}>{t.saveSearchFailed}</Text>}

        {visible.length === 0 && !loading && (error === null || data.length > 0) ? (
          <View style={styles.emptyBox}>
            <Ionicons name="home-outline" size={28} color={WARM.faint} />
            <Text style={styles.emptyTitle}>{t.propertyEmpty}</Text>
            <Text style={styles.emptyBody}>{t.propertyEmptyBody}</Text>
          </View>
        ) : visible.length > 0 ? (
          visible.map((listing) => {
            const money = moneyLines(listing, formatINR, t.propertyRentSuffix);
            return (
              <Pressable
                key={listing.id}
                onPress={() => setSelected(listing)}
                accessibilityRole="button"
                accessibilityLabel={`${listing.title} · ${money.primary}`}
                style={styles.card}
              >
                <View style={styles.cardPhoto}>
                  {listing.photo_urls[0] ? (
                    <Image
                      source={{ uri: listing.photo_urls[0] }}
                      style={styles.cardPhotoFill}
                      contentFit="cover"
                      recyclingKey={listing.id}
                      cachePolicy="memory-disk"
                      transition={null}
                    />
                  ) : (
                    <Ionicons name="home-outline" size={26} color={WARM.faint} />
                  )}
                  {listing.is_demo ? (
                    <View style={styles.sampleTag}>
                      <Text style={styles.sampleTagText}>{t.propertySampleTag}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.cardPrice}>{money.primary}</Text>
                    <Text style={styles.cardLocality} numberOfLines={1}>
                      {listing.locality}
                    </Text>
                  </View>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {listing.title}
                  </Text>
                  <Text style={styles.cardSpec} numberOfLines={1}>
                    {specLine(listing, specLabels)}
                  </Text>
                  <View style={styles.cardFootRow}>
                    {listing.available_from ? (
                      <Text style={styles.cardMeta}>
                        {`${t.propertyAvailableFrom} ${availableLabel(listing.available_from)}`}
                      </Text>
                    ) : (
                      <Text style={styles.cardMeta}>{t.propertyAvailableNow}</Text>
                    )}
                    <Text style={styles.cardMeta}>
                      {`${t.propertyBrokerage} ${money.brokerage}`}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })
        ) : null}

        <Text style={styles.sectionTitle}>{t.propertyServicesTitle}</Text>
        <Text style={styles.sectionSub}>{t.propertyServicesSub}</Text>
        <View style={styles.servicesGrid}>
          {SERVICES.map((service) => (
            <Pressable
              key={service.kind}
              onPress={() => setServiceKind(service.kind)}
              accessibilityRole="button"
              accessibilityLabel={(t as unknown as Record<string, string>)[service.key]}
              style={styles.serviceTile}
            >
              <View style={styles.serviceIcon}>
                <Ionicons name={service.icon} size={18} color={WARM.ink} />
              </View>
              <Text style={styles.serviceLabel} numberOfLines={2}>
                {(t as unknown as Record<string, string>)[service.key]}
              </Text>
            </Pressable>
          ))}
        </View>

        <CrossLinkRow
          links={crossLinksFor({
            vertical: 'property',
            intent: filters.intent === 'all' ? undefined : filters.intent,
          })}
        />

        <Text style={styles.note}>{t.propertyNoMoneyNote}</Text>
      </ScrollView>

      <PropertyItemSheet listing={selected} onClose={() => setSelected(null)} />
      <PropertyServiceSheet kind={serviceKind} onClose={() => setServiceKind(null)} />
      <PropertyComposeSheet
        visible={composeOpen}
        onClose={() => setComposeOpen(false)}
        onPosted={() => void reload()}
      />
    </SafeAreaView>
  );
};
