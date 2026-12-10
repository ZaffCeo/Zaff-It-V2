/**
 * Zaff Meds — prescription upload and licensed Makrana pharmacies.
 *
 * ## The one thing this screen will not do
 *
 * It will not sell a Schedule H medicine without a prescription. The Rx card is the
 * first thing on the page, it explains the two steps (upload → pharmacist checks),
 * and the confirmation line under the list says a pharmacist verifies the
 * prescription *and* availability before dispatch. That sentence is the difference
 * between a medicine service and a vending machine.
 *
 * ## Upload
 *
 * `expo-image-picker` is already in the tree (Home and Request-It use it), so this
 * adds no dependency. A photo is staged locally and previewed; sending it to a
 * pharmacist is a real request through Request-It while the pharmacy flow is seed
 * data, so the prescription reaches a human rather than a `null` column.
 *
 * ## Licences are shown, not claimed
 *
 * Every store card carries "Licensed store" because that is the check the operator
 * performed before onboarding it. There is no "Genuine medicines ✓" badge: that is
 * the kind of unearned trust mark this project keeps refusing to print.
 */

import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';

import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';

import {
  ExploreHeader,
  OpenStateLine,
  SampleDataNote,
  TrustBadges,
  ZoneStrip,
} from '@/features/explore/ExploreKit';
import { inZone, sortByAvailability } from '@/features/explore/exploreLogic';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { pharmacies as pharmacyRows } from '@/features/explore/exploreSeed';
import type { ExploreZone } from '@/features/explore/exploreTypes';
import { ON_GOLD, styles, surface } from '@/features/explore/exploreStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

export const ZaffMedsScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const t = getTranslation(useAppStore((s) => s.language));
  const seedPharmacies = useMemo(() => pharmacyRows(t), [t]);
  const [zone, setZone] = useState<ExploreZone>('all');
  const [rxUri, setRxUri] = useState<string | null>(null);
  const [rxName, setRxName] = useState<string | null>(null);

  const stores = useMemo(
    () => sortByAvailability(seedPharmacies.filter((p) => inZone(p, zone))),
    [seedPharmacies, zone],
  );

  const pick = async (from: 'camera' | 'library') => {
    /*
     * Permission is requested by the picker itself; a denial comes back as
     * `granted: false` rather than throwing, so the screen simply stays as it was.
     * That is the honest outcome — no dialog saying "allow camera" when the customer
     * may have decided against it.
     */
    const result =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ quality: 0.6, mediaTypes: ['images'] });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;
    setRxUri(asset.uri);
    setRxName(asset.fileName ?? 'parchi.jpg');
  };

  const sendRx = () => {
    /*
     * While the pharmacy flow is seed data, the prescription goes to the real
     * Request-It queue — a person sees it. The file name is included so the operator
     * knows which upload to ask for; the image itself stays on the device and is
     * shared by the customer in that thread.
     */
    navigation.navigate('RequestIt', {
      initialRequest: `Zaff Meds prescription${rxName ? ` (${rxName})` : ''} — pharmacist please check`,
    });
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ExploreHeader
        title={t.explore2MedsTitle}
        subtitle={t.explore2MedsSub}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.zonePill}>
            <Ionicons name="medkit" size={11} color={ON_GOLD} />
            <Text style={styles.zonePillText}>
              {t.explore2Stores.replace('{n}', String(stores.length))}
            </Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: SPACING.lg }]}>
        {/* ── Rx card ─────────────────────────────────────────────────────── */}
        <View style={[styles.section, { gap: SPACING.sm }]}>
          <View
            style={{
              backgroundColor: SURFACE_DARK.background,
              borderRadius: RADII.lg,
              padding: SPACING.lg,
              gap: SPACING.sm,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary }}>
                  {t.explore2MedsRxTitle}
                </Text>
                <Text style={{ ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary }}>
                  {t.explore2MedsRxSub}
                </Text>
              </View>
              <Ionicons name="shield-checkmark" size={30} color={BRAND_COLORS.goldMid} />
            </View>

            <View style={{ flexDirection: 'row', gap: SPACING.md, flexWrap: 'wrap' }}>
              <Step n={1} text={t.explore2MedsStep1} />
              <Step n={2} text={t.explore2MedsStep2} />
              <Step n={3} text={t.explore2MedsStep3} />
            </View>

            {rxUri ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: SPACING.sm,
                  backgroundColor: 'rgba(255,255,255,0.07)',
                  borderRadius: RADII.md,
                  padding: SPACING.sm,
                }}
              >
                <Image
                  source={{ uri: rxUri }}
                  style={{ width: 44, height: 44, borderRadius: RADII.sm }}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={{ ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary }}
                    numberOfLines={1}
                  >
                    {rxName}
                  </Text>
                  <Text style={{ ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary }}>
                    {t.explore2MedsRxReady}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setRxUri(null);
                    setRxName(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t.a11yRemoveRxPhoto}
                  hitSlop={10}
                >
                  <Ionicons name="close-circle" size={20} color={SURFACE_DARK.textSecondary} />
                </Pressable>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <Pressable
                onPress={() => (rxUri ? sendRx() : pick('camera'))}
                accessibilityRole="button"
                accessibilityLabel={rxUri ? 'Send prescription' : 'Photograph the prescription'}
                style={({ pressed }) => [
                  styles.cta,
                  { flex: 1, minHeight: 48 },
                  pressed && styles.btnPressed,
                ]}
              >
                <Ionicons name="camera" size={17} color={ON_GOLD} />
                <Text style={styles.ctaText}>
                  {rxUri ? t.explore2MedsSend : t.explore2MedsCamera}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => pick('library')}
                accessibilityRole="button"
                accessibilityLabel={t.a11yChooseRxGallery}
                style={({ pressed }) => [
                  styles.cta,
                  {
                    minHeight: 48,
                    backgroundColor: 'rgba(255,255,255,0.10)',
                  },
                  pressed && styles.btnPressed,
                ]}
              >
                <Ionicons name="images-outline" size={17} color={BRAND_COLORS.pureWhite} />
                <Text style={[styles.ctaText, { color: BRAND_COLORS.pureWhite }]}>
                  {t.explore2MedsGallery}
                </Text>
              </Pressable>
            </View>
          </View>

          <SampleDataNote what={t.explore2SampleWhatPharmacies} />
        </View>

        <ZoneStrip selected={zone} onSelect={setZone} t={t} />

        {/* ── Stores ─────────────────────────────────────────────────────── */}
        <View style={[styles.section, { gap: SPACING.sm }]}>
          <Text style={styles.sectionTitle}>{t.explore2MedsStores}</Text>
          {stores.length === 0 ? (
            <Text style={styles.empty}>{t.explore2MedsEmpty}</Text>
          ) : (
            stores.map((p) => (
              <View key={p.id} style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {p.zoneLabel}
                      {p.distanceKm !== null ? ` · ${p.distanceKm} km` : ''}
                    </Text>
                  </View>
                  <Text style={styles.price}>{p.deliveryEtaLabel}</Text>
                </View>

                <View style={{ flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' }}>
                  <TrustBadges
                    verified={p.verified}
                    insured={false}
                    verifiedLabel={p.licenseLabel}
                  />
                  {p.supportsRxUpload ? (
                    <View style={styles.badge}>
                      <Ionicons name="document-text" size={11} color={surface.greenChipText} />
                      <Text style={styles.badgeText}>{t.explore2RxUpload}</Text>
                    </View>
                  ) : null}
                  {p.keepsColdChain ? (
                    <View style={styles.badge}>
                      <Ionicons name="snow" size={11} color={surface.greenChipText} />
                      <Text style={styles.badgeText}>{t.explore2ColdChain}</Text>
                    </View>
                  ) : null}
                </View>

                <OpenStateLine openState={p.openState} />

                <Pressable
                  onPress={() =>
                    navigation.navigate('RequestIt', {
                      initialRequest: `${p.name} (${p.zoneLabel}) se dawa chahiye`,
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${p.name}`}
                  style={({ pressed }) => [
                    styles.ctaDark,
                    { minHeight: 44 },
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Text style={styles.ctaDarkText}>{t.explore2MedsSelectStore}</Text>
                  <Ionicons name="arrow-forward" size={14} color={BRAND_COLORS.pureWhite} />
                </Pressable>
              </View>
            ))
          )}

          <Text style={[styles.metaText, { textAlign: 'center' }]}>
            {t.explore2MedsPharmacistNote}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const Step: React.FC<{ n: number; text: string }> = ({ n, text }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: BRAND_COLORS.goldMid,
      }}
    >
      <Text style={{ ...TYPOGRAPHY.labelMd, fontSize: 9, color: BRAND_COLORS.goldMid }}>{n}</Text>
    </View>
    <Text style={{ ...TYPOGRAPHY.bodySm, fontSize: 11, color: SURFACE_DARK.textSecondary }}>
      {text}
    </Text>
  </View>
);
