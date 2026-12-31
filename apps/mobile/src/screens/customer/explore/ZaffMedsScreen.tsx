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
import { translateTemplate } from '@/i18n/phrases';
import { Text } from '@/components/LocalizedText';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';

import type { CustomerStackParamList } from '@/navigation/types';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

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
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

export const ZaffMedsScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<Nav>();
  const t = getTranslation(useAppStore((s) => s.language));
  const seedPharmacies = useMemo(() => pharmacyRows(t), [t]);
  const [zone, setZone] = useState<ExploreZone>('all');
  const [rxUri, setRxUri] = useState<string | null>(null);
  const [rxName, setRxName] = useState<string | null>(null);
  // The picked image itself, so the request carries the prescription and not just
  // its filename. Cleared whenever the photo is replaced or removed.
  const [rxBase64, setRxBase64] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  const stores = useMemo(
    () => sortByAvailability(seedPharmacies.filter((p) => inZone(p, zone))),
    [seedPharmacies, zone],
  );

  const pick = async (from: 'camera' | 'library') => {
    /*
     * `launchCameraAsync` does NOT prompt on a fresh iOS install: expo-image-picker
     * checks the existing grant and rejects. So the screen asks first, and treats a
     * refusal as a state it can show rather than a crash it cannot.
     */
    setPickError(null);
    try {
      if (from === 'camera') {
        const existing = await ImagePicker.getCameraPermissionsAsync();
        if (!existing.granted) {
          const ok = await confirmPermissionDisclosure('camera', language);
          if (!ok) return;
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            setPickError(t.explore2MedsCameraDenied);
            return;
          }
        }
      } else {
        const existing = await ImagePicker.getMediaLibraryPermissionsAsync();
        if (!existing.granted) {
          const ok = await confirmPermissionDisclosure('library', language);
          if (!ok) return;
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            setPickError(t.explore2MedsCameraDenied);
            return;
          }
        }
      }
      const result =
        from === 'camera'
          ? await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true, exif: false })
          : await ImagePicker.launchImageLibraryAsync({
              quality: 0.6,
              base64: true,
              exif: false,
              mediaTypes: ['images'],
            });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      setRxUri(asset.uri);
      /*
       * The base64 is what makes the attachment real. `RequestIt` stores a ticket;
       * a local `file://` URI means nothing to the operator on the other side, so the
       * image travels with the request as text the queue can actually open.
       */
      setRxBase64(asset.base64 ?? null);
      setRxName(asset.fileName ?? 'parchi.jpg');
    } catch {
      setPickError(t.explore2MedsCameraFailed);
    }
  };

  const sendRx = () => {
    /*
     * While the pharmacy flow is seed data, the prescription goes to the real
     * Request-It queue — a person sees it. The photo travels **with** the request:
     * sending only a filename made the operator ask the customer to describe their
     * own prescription, which is a support ticket pretending to be a service.
     */
    navigation.navigate('RequestIt', {
      initialRequest: t.explore2MedsRxRequest.replace('{file}', rxName ?? 'parchi.jpg'),
      ...(rxBase64 ? { attachmentBase64: rxBase64, attachmentName: rxName ?? 'parchi.jpg' } : {}),
    });
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ExploreHeader
        title={t.explore2MedsTitle}
        subtitle={t.explore2MedsSub}
        onBack={() => {
          if (navigation.canGoBack()) navigation.goBack();
          else navigation.navigate('CustomerTabs');
        }}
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
                    setRxBase64(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t.a11yRemoveRxPhoto}
                  hitSlop={10}
                >
                  <Ionicons name="close-circle" size={20} color={SURFACE_DARK.textSecondary} />
                </Pressable>
              </View>
            ) : null}

            {pickError ? (
              <Text
                style={{ ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright }}
                accessibilityRole="alert"
              >
                {pickError}
              </Text>
            ) : null}

            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <Pressable
                onPress={() => (rxUri ? sendRx() : pick('camera'))}
                accessibilityRole="button"
                accessibilityLabel={rxUri ? t.explore2MedsSend : t.explore2MedsCamera}
                style={({ pressed }) => [
                  styles.cta,
                  { flex: 1, minHeight: 48 },
                  pressed && styles.btnPressed,
                ]}
              >
                <Ionicons name="camera" size={17} color={ON_GOLD} />
                <Text style={styles.ctaText}>
                  {rxUri
                    ? rxBase64
                      ? t.explore2MedsSend
                      : t.explore2MedsSending
                    : t.explore2MedsCamera}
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

          <SampleDataNote t={t} what={t.explore2SampleWhatPharmacies} />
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
                    t={t}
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
                  accessibilityLabel={translateTemplate('Select {x0}', language, { x0: p.name })}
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
      <Text style={{ ...TYPOGRAPHY.labelMd, fontSize: 11, color: BRAND_COLORS.goldMid }}>{n}</Text>
    </View>
    <Text style={{ ...TYPOGRAPHY.bodySm, fontSize: 11, color: SURFACE_DARK.textSecondary }}>
      {text}
    </Text>
  </View>
);
