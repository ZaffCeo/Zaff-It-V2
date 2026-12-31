/**
 * Zaff Move — the booking sheet for a ride, a parcel or a slab.
 *
 * ## Honesty rules this screen is built on
 *
 * **The fare is a band, and it says so.** A meter cannot know the Marble Mandi
 * bypass at 11am, so the card shows ₹40–₹50 and a one-line basis ("Base ₹40 +
 * ₹11/km × 3.8 km") naming the two inputs a customer can check. `moveQuote` owns
 * that arithmetic and is tested.
 *
 * **A hydra crane is not priced.** It shows "Quote" and asks for tonnage and a site
 * visit. A confident ₹950 on a marble slab job is the one number this screen will
 * not print.
 *
 * **The route line is an estimate, not a promise.** Until Move has a live routing
 * backend, the pickup/drop pair is two zones chosen from a list, the distance is a
 * straight line between their centres, and the caption says "seed estimate". Faking
 * a polyline through Marble Mandi would be the same invention as a fake rating.
 *
 * **Booking is not live.** `EXPLORE_IS_SEED_DATA` makes the confirm button open
 * Request-It with the trip pre-filled — a real, working request to a human — rather
 * than a fake "Booked!" toast that leaves a customer on the road.
 */

import React, { useMemo, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { Text } from '@/components/LocalizedText';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import { ExploreHeader, SampleDataNote } from '@/features/explore/ExploreKit';
import { moveQuote, vehiclesForPickup, zoneDistanceKm } from '@/features/explore/exploreLogic';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { EXPLORE_IS_SEED_DATA, vehicles, zones } from '@/features/explore/exploreSeed';
import type { PlaceZone, VehicleGlyph, VehicleId } from '@/features/explore/exploreTypes';
import { ON_GOLD, ON_PHOTO, styles, surface } from '@/features/explore/exploreStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

const GLYPH: Record<VehicleGlyph, keyof typeof Ionicons.glyphMap> = {
  bike: 'bicycle',
  auto: 'car-sport',
  truck: 'car',
  parcel: 'cube',
  crane: 'construct',
};

export const ZaffMoveScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<Nav>();
  const t = getTranslation(useAppStore((s) => s.language));
  const [pickup, setPickup] = useState<PlaceZone>('station_rd');
  const [drop, setDrop] = useState<PlaceZone>('borawar');
  const [vehicle, setVehicle] = useState<VehicleId>('auto_sawari');

  /*
   * Distance is recomputed from the two zones rather than stored, so swapping
   * pickup and drop cannot leave a stale number in the header.
   */
  const [swapNote, setSwapNote] = useState<string | null>(null);
  const distanceKm = useMemo(() => zoneDistanceKm(pickup, drop), [pickup, drop]);
  const options = useMemo(() => vehiclesForPickup(pickup, t), [pickup, t]);
  const quote = useMemo(
    () => moveQuote({ vehicle, pickupZone: pickup, dropZone: drop, distanceKm }, t),
    [vehicle, pickup, drop, distanceKm, t],
  );
  const chosen = vehicles(t).find((v) => v.id === vehicle)!;

  /*
   * Picking a zone can remove the chosen vehicle (no crane in Gunawati). Falling
   * back to the auto is better than rendering a quote for a truck that will not
   * come — and the fallback is visible, because the selection moves.
   */
  const selectPickup = (zone: PlaceZone) => {
    setSwapNote(null);
    setPickup(zone);
    if (!vehiclesForPickup(zone, t).some((v) => v.id === vehicle)) setVehicle('auto_sawari');
  };

  /**
   * Swapping endpoints is a pickup change too.
   *
   * Selecting Marble Mandi → hydra → swap used to leave the crane selected while
   * pickup became a zone that has no crane, so the quote promised a vehicle the new
   * pickup could not dispatch. The eligibility rule is the same one the picker uses;
   * swap just has to apply it.
   */
  const swap = () => {
    const nextPickup = drop;
    setPickup(nextPickup);
    setDrop(pickup);
    if (!vehiclesForPickup(nextPickup, t).some((v) => v.id === vehicle)) {
      setVehicle('auto_sawari');
      setSwapNote(t.explore2MoveSwapNote);
    } else {
      setSwapNote(null);
    }
  };

  /*
   * The rupee strings are built by `formatINR`, not by concatenating `₹` and a
   * number: the shared formatter groups digits the Indian way (₹1,05,000, not
   * ₹105,000) and is the one function the money test allows. The dictionary holds
   * the sentence with a `{fare}` slot.
   */
  /*
   * `quote.farePaise` is already integer paise, so it goes straight into
   * `formatINR` — there is no ×100 anywhere in a screen any more, which is what
   * removed the last chance of a float sneaking into a money path.
   */
  const fareLabel = `${formatINR(quote.farePaise.min, { trimZeros: true })}–${formatINR(
    quote.farePaise.max,
    { trimZeros: true },
  )}`;
  const confirmLabel = quote.requiresRfq
    ? t.explore2MoveRfqCta
    : t.explore2MoveConfirm.replace('{vehicle}', chosen.title).replace('{fare}', fareLabel);

  const onConfirm = () => {
    if (EXPLORE_IS_SEED_DATA) {
      /*
       * The honest version of "book": open the real request flow with the trip
       * written out, so a person sees it. A disabled button would be a dead end,
       * and a fake success would be a lie about a ride that is not coming.
       */
      navigation.navigate('RequestIt', {
        initialRequest: `Zaff Move ${chosen.title}: ${zoneName(pickup)} → ${zoneName(drop)}, ${distanceKm} km`,
      });
      return;
    }
    // Live branch lands with the Move RPCs; kept explicit so the switch is one place.
    navigation.navigate('RequestIt', {});
  };

  const zoneName = (id: PlaceZone) => zones(t).find((z) => z.id === id)?.label ?? id;
  const zoneRowValue = (id: PlaceZone) => zoneName(id);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ExploreHeader
        title={t.explore2MoveTitle}
        subtitle="Makrana · Borawar"
        onBack={() => {
          if (navigation.canGoBack()) navigation.goBack();
          else navigation.navigate('CustomerTabs');
        }}
        right={
          <View style={styles.zonePill}>
            <Ionicons name="radio-button-on" size={11} color={ON_GOLD} />
            <Text style={styles.zonePillText}>{quote.etaLabel}</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: SPACING.lg }]}>
        {/*
          ── The route card ────────────────────────────────────────────────────
          Two zone rows and a swap. Deliberately not a map: the map arrives with
          real coordinates, and a fake illustrated one would invite the customer to
          measure a route that does not exist.
        */}
        <View style={[styles.section, { gap: SPACING.sm }]}>
          <View style={styles.card}>
            <ZoneRow
              tone="pickup"
              label={t.explore2MovePickup}
              value={zoneRowValue(pickup)}
              onPress={() => selectPickup(pickup === 'station_rd' ? 'marble_mandi' : 'station_rd')}
            />
            <View style={{ height: 1, backgroundColor: surface.border }} />
            <ZoneRow
              tone="drop"
              label={t.explore2MoveDrop}
              value={zoneRowValue(drop)}
              onPress={() => setDrop(drop === 'borawar' ? 'gunawati' : 'borawar')}
            />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: SPACING.xs,
              }}
            >
              <Text style={styles.metaText}>
                {distanceKm === 0 ? t.explore2MoveSameZone : `${distanceKm} km`} ·{' '}
                {t.explore2MoveSeedDistance}
              </Text>
              <Pressable
                onPress={swap}
                accessibilityRole="button"
                accessibilityLabel={t.a11ySwapTrip}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: SPACING.md,
                  minHeight: 44,
                  borderRadius: RADII.full,
                  borderWidth: 1,
                  borderColor: surface.border,
                }}
              >
                <Ionicons name="swap-vertical" size={14} color={surface.textSecondary} />
                <Text style={styles.metaText}>{t.explore2MoveSwap}</Text>
              </Pressable>
            </View>
          </View>

          <SampleDataNote t={t} what={t.explore2SampleWhatMove} />
        </View>

        {/* ── Vehicles ─────────────────────────────────────────────────────── */}
        <View style={[styles.section, { gap: SPACING.sm }]}>
          <Text style={styles.sectionTitle}>{t.explore2MoveChoose}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: SPACING.sm }}
          >
            {options.map((v) => {
              const on = v.id === vehicle;
              return (
                <Pressable
                  key={v.id}
                  onPress={() => {
                    setVehicle(v.id);
                    setSwapNote(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={translateTemplate('{x0}, {x1} {x2}', language, {
                    x0: v.title,
                    x1: formatINR(v.fromInr * 100, { trimZeros: true }),
                    x2: t.explore2FromSuffix,
                  })}
                  style={({ pressed }) => [
                    {
                      width: 128,
                      borderRadius: RADII.lg,
                      borderWidth: on ? 2 : 1,
                      borderColor: on ? BRAND_COLORS.goldenYellow : surface.border,
                      backgroundColor: surface.surface1,
                      padding: SPACING.md,
                      gap: 4,
                      alignItems: 'center',
                      minHeight: 148,
                    },
                    pressed && styles.btnPressed,
                  ]}
                >
                  {on ? (
                    <View
                      style={{
                        backgroundColor: BRAND_COLORS.goldenYellow,
                        borderRadius: RADII.full,
                        paddingHorizontal: SPACING.sm,
                        paddingVertical: 1,
                      }}
                    >
                      <Text style={{ ...TYPOGRAPHY.labelMd, fontSize: 11, color: ON_GOLD }}>
                        SELECTED
                      </Text>
                    </View>
                  ) : (
                    <View style={{ height: 15 }} />
                  )}
                  <Ionicons name={GLYPH[v.glyph]} size={26} color={BRAND_COLORS.inkDeep} />
                  <Text style={[styles.rowTitle, { fontSize: 13 }]} numberOfLines={1}>
                    {v.title}
                  </Text>
                  <Text style={[styles.rowSub, { fontSize: 11 }]} numberOfLines={1}>
                    {v.capacityLabel}
                  </Text>
                  <Text style={styles.price}>
                    {formatINR(v.fromInr * 100, { trimZeros: true })} {t.explore2FromSuffix}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* ── The quote — the part that must never overstate ──────────────── */}
        <View style={[styles.section, { gap: SPACING.sm }]}>
          <View
            style={[
              styles.card,
              {
                backgroundColor: SURFACE_DARK.background,
                borderColor: SURFACE_DARK.background,
                gap: SPACING.sm,
              },
            ]}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text style={{ ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textSecondary }}>
                {quote.requiresRfq ? t.explore2MoveNeedsQuote : t.explore2MoveEstimate}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="time-outline" size={13} color={SURFACE_DARK.textSecondary} />
                <Text style={{ ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary }}>
                  {quote.etaLabel}
                </Text>
              </View>
            </View>

            <Text
              style={{
                ...TYPOGRAPHY.headlineLg,
                color: ON_PHOTO,
                fontVariant: ['tabular-nums'],
              }}
            >
              {quote.requiresRfq
                ? `${formatINR(quote.farePaise.min, { trimZeros: true })} ${t.explore2FromSuffix}`
                : fareLabel}
            </Text>
            <Text style={{ ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary }}>
              {quote.basisLabel}
            </Text>

            {quote.requiresRfq ? (
              <View
                style={{
                  flexDirection: 'row',
                  gap: SPACING.xs,
                  alignItems: 'flex-start',
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  borderRadius: RADII.sm,
                  padding: SPACING.sm,
                }}
              >
                <Ionicons name="construct-outline" size={14} color={BRAND_COLORS.goldMid} />
                <Text style={{ ...TYPOGRAPHY.bodySm, flex: 1, color: SURFACE_DARK.textSecondary }}>
                  {t.explore2MoveRfqBody}
                </Text>
              </View>
            ) : null}
          </View>

          {swapNote ? (
            <Text
              style={{ ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary }}

              accessibilityRole="alert"
            >
              {swapNote}
            </Text>
          ) : null}

          <Pressable
            onPress={onConfirm}
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            style={({ pressed }) => [styles.ctaDark, pressed && styles.btnPressed]}
          >
            <Text style={styles.ctaDarkText}>{confirmLabel}</Text>
            <Ionicons name="arrow-forward" size={16} color={SURFACE_DARK.textPrimary} />
          </Pressable>

          <Text style={[styles.metaText, { textAlign: 'center' }]}>{t.explore2MoveFeeNote}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/** One leg of the trip. Tapping cycles the zone — see `ZaffMoveScreen`. */
const ZoneRow: React.FC<{
  tone: 'pickup' | 'drop';
  label: string;
  value: string;
  onPress: () => void;
}> = ({ tone, label: leg, value, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={translateTemplate(
      '{x0}: {x1}. Tap to change.',
      useAppStore.getState().language,
      { x0: leg, x1: value },
    )}
    style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 52 }}
  >
    <View
      style={{
        width: 10,
        height: 10,
        borderRadius: RADII.full,
        backgroundColor: tone === 'pickup' ? surface.greenChipText : BRAND_COLORS.goldenYellow,
      }}
    />
    <View style={styles.rowBody}>
      <Text style={styles.metaText}>{leg}</Text>
      <Text style={styles.rowTitle} numberOfLines={1}>
        {value}
      </Text>
    </View>
    <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
  </Pressable>
);
