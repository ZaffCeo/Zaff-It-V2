/**
 * The ReUse posting sheet, extracted from `ReUseScreen` and grown one field: photos.
 *
 * ## What it asks for
 *
 * Nothing more than the table needs — a name, what it is, sell/rent/both, a price
 * (or day rate), the condition, the area, how it changes hands — plus up to three
 * photos. The same rules the database enforces are checked here first so a seller
 * reads "enter a price of at least ₹10" instead of an error they cannot act on.
 *
 * ## Why the photos are optional but the button is not hidden when they fail
 *
 * A listing without a picture still posts (the grid falls back to a drawn tile).
 * But a photo the seller chose that silently did not upload would be the worse
 * outcome, so a failed upload says so under the strip and the post still works.
 *
 * The screen owns visibility; the sheet owns its draft and resets it each time it
 * opens, so a half-typed draft never leaks into the next listing.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { withBusy } from '@/shared/utils/withBusy';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  EMPTY_DRAFT,
  REUSE_CATEGORIES,
  REUSE_CONDITIONS,
  REUSE_DELIVERY_MODES,
  draftToRow,
  validateDraft,
  type ReuseCategory,
  type ReuseCondition,
  type ReuseDeal,
  type ReuseDeliveryMode,
  type ReuseDraft,
} from '@/core/reuse/reuseModel';
import {
  addReusePhoto,
  canAddReusePhoto,
  pickReusePhoto,
  removeReusePhoto,
  reusePhotoUrl,
} from '@/core/reuse/listingPhotos';
import { styles } from './reuseStyles';
import { sellerStyles } from './reuseSellerStyles';
import { UgcGuidelinesNote } from '@/features/ugc/UgcSafetyControls';

export type ReuseComposerProps = {
  visible: boolean;
  userId: string | null;
  zoneId: string | null;
  onClose: () => void;
  /** Posted and saved: the hub reloads and shows its confirmation. */
  onPosted: () => void;
  /** Post or sign-in failed: the hub shows the message in its toast. */
  onFailed: (message: string) => void;
};

export const ReuseComposer: React.FC<ReuseComposerProps> = ({
  visible,
  userId,
  zoneId,
  onClose,
  onPosted,
  onFailed,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [draft, setDraft] = useState<ReuseDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<ReturnType<typeof validateDraft>>({});
  const [posting, setPosting] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoState, setPhotoState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [draftRestored, setDraftRestored] = useState(false);

  const draftKey = `@zaff_reuse_draft_${userId ?? 'anon'}`;

  /* Restore a saved draft on open so a half-typed listing survives a network drop or
   * an accidental close; otherwise start clean. */
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(draftKey);
        if (cancelled) return;
        if (raw) {
          const parsed = JSON.parse(raw) as { draft?: ReuseDraft; photos?: string[] };
          setDraft(parsed.draft ?? EMPTY_DRAFT);
          setPhotos(Array.isArray(parsed.photos) ? parsed.photos : []);
          setDraftRestored(true);
        } else {
          setDraft(EMPTY_DRAFT);
          setPhotos([]);
          setDraftRestored(false);
        }
      } catch {
        setDraft(EMPTY_DRAFT);
        setPhotos([]);
        setDraftRestored(false);
      }
      setErrors({});
      setPosting(false);
      setPhotoState('idle');
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, draftKey]);

  /* Auto-save the in-progress draft so it can be restored later. */
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(draftKey, JSON.stringify({ draft, photos })).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timer);
  }, [visible, draft, photos, draftKey]);

  const categoryLabel = (slug: string) => {
    const map = t as unknown as Record<string, string>;
    return map[`reuseCat_${slug}`] ?? slug;
  };
  const conditionLabel = (condition: ReuseCondition) =>
    ({
      new: t.reuseConditionNew,
      like_new: t.reuseConditionLikeNew,
      good: t.reuseConditionGood,
      fair: t.reuseConditionFair,
    })[condition];

  const addPhoto = async () => {
    if (!userId) {
      onFailed(t.reuseSignIn);
      return;
    }
    if (!canAddReusePhoto(photos)) return;
    setPhotoState('busy');
    const outcome = await pickReusePhoto();
    if (outcome.status === 'picked') {
      setPhotos((prev) => addReusePhoto(prev, outcome.path));
      setPhotoState('idle');
      return;
    }
    setPhotoState(outcome.status === 'cancelled' ? 'idle' : 'failed');
  };

  const post = async () => {
    const messages = {
      title: t.reuseErrTitle,
      price: t.reuseErrPrice,
      rent: t.reuseErrRent,
      deposit: t.reuseErrDeposit,
      floor: t.reuseErrFloor,
      description: t.reuseErrDescription,
    };
    const found = validateDraft(draft, messages);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (!isSupabaseConfigured() || !userId) {
      onFailed(t.reuseSignIn);
      return;
    }
    /* `withBusy` clears the flag in `finally`: a rejected insert (offline, DNS, a
     * thrown fetch) must not leave the publish button disabled for the sheet's life. */
    const result = await withBusy(setPosting, async () =>
      supabase
        .from('reuse_listings')
        .insert({ ...draftToRow(draft, userId, zoneId), image_paths: photos }),
    );
    if (!result.ok || result.value.error) {
      onFailed(t.reuseCouldNotPost);
      return;
    }
    AsyncStorage.removeItem(draftKey).catch(() => undefined);
    onPosted();
  };

  const discardDraft = () => {
    AsyncStorage.removeItem(draftKey).catch(() => undefined);
    setDraft(EMPTY_DRAFT);
    setPhotos([]);
    setErrors({});
    setDraftRestored(false);
  };

  const health = useMemo(() => {
    let total = 0;
    let done = 0;
    const req = (ok: boolean) => {
      total += 1;
      if (ok) done += 1;
    };
    req(draft.title.trim().length > 0);
    req(draft.area.trim().length > 0);
    if (draft.deal !== 'rent') {
      req(draft.priceRupees.trim().length > 0 && Number(draft.priceRupees) > 0);
      req(draft.minOfferRupees.trim().length > 0);
    }
    if (draft.deal !== 'sell') {
      req(draft.rentRupees.trim().length > 0 && Number(draft.rentRupees) > 0);
      req(draft.depositRupees.trim().length > 0);
    }
    const score = total === 0 ? 100 : Math.round((done / total) * 100);
    return { score, missing: total - done };
  }, [draft]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{t.reuseFormTitle}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.reuseClose}
              hitSlop={10}
            >
              <Ionicons name="close" size={22} color={WARM.muted} />
            </Pressable>
          </View>

          {draftRestored ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: SPACING.md,
                paddingVertical: SPACING.xs,
              }}
            >
              <Text style={styles.note}>{t.reuseDraftRestored}</Text>
              <Pressable
                onPress={discardDraft}
                accessibilityRole="button"
                accessibilityLabel={t.reuseDraftDiscard}
              >
                <Text style={styles.note}>{t.reuseDraftDiscard}</Text>
              </Pressable>
            </View>
          ) : null}

          <ScrollView contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xl }}>
            <TextInput
              value={draft.title}
              onChangeText={(title) => setDraft((d) => ({ ...d, title }))}
              placeholder={t.reuseFormNamePlaceholder}
              placeholderTextColor={WARM.faint}
              style={[styles.input, errors.title ? styles.inputError : null]}
              maxLength={80}
            />
            {errors.title ? <Text style={styles.error}>{errors.title}</Text> : null}

            <View>
              <Text style={styles.label}>{t.reusePhotosLabel}</Text>
              <View style={sellerStyles.photoRow}>
                {photos.map((path) => (
                  <View key={path} style={sellerStyles.photoTile}>
                    <Image
                      source={{ uri: reusePhotoUrl(path) ?? undefined }}
                      style={sellerStyles.photoImg}
                      contentFit="cover"
                      accessible={false}
                    />
                    <Pressable
                      onPress={() => setPhotos((prev) => removeReusePhoto(prev, path))}
                      accessibilityRole="button"
                      accessibilityLabel={t.reusePhotoRemove}
                      hitSlop={9}
                      style={sellerStyles.photoRemove}
                    >
                      <Ionicons name="close" size={14} color={WARM.surface} />
                    </Pressable>
                  </View>
                ))}
                {canAddReusePhoto(photos) ? (
                  <Pressable
                    onPress={() => void addPhoto()}
                    disabled={photoState === 'busy'}
                    accessibilityState={{ disabled: photoState === 'busy' }}
                    accessibilityRole="button"
                    accessibilityLabel={t.reusePhotoAdd}
                    style={sellerStyles.photoAdd}
                  >
                    {photoState === 'busy' ? (
                      <ActivityIndicator color={WARM.cta} size="small" />
                    ) : (
                      <Ionicons name="camera-outline" size={22} color={WARM.cta} />
                    )}
                    <Text style={sellerStyles.photoAddText}>
                      {photoState === 'busy' ? t.reusePhotoUploading : t.reusePhotoAdd}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {photoState === 'failed' ? (
                <Text style={styles.error}>{t.reusePhotoFailed}</Text>
              ) : null}
            </View>

            <Text style={styles.label}>{t.reuseFormCategory}</Text>
            <View style={styles.chips}>
              {REUSE_CATEGORIES.map((slug) => (
                <Pressable
                  key={slug}
                  onPress={() => setDraft((d) => ({ ...d, category: slug as ReuseCategory }))}
                  accessibilityRole="button"
                  accessibilityLabel={categoryLabel(slug)}
                  accessibilityState={{ selected: draft.category === slug }}
                  style={[styles.chip, draft.category === slug ? styles.chipActive : null]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.category === slug ? styles.chipTextActive : null,
                    ]}
                  >
                    {categoryLabel(slug)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>{t.reuseFormDeal}</Text>
            <View style={styles.chips}>
              {(
                [
                  ['sell', t.reuseDealSell],
                  ['rent', t.reuseDealRent],
                  ['both', t.reuseDealBoth],
                ] as Array<[ReuseDeal, string]>
              ).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setDraft((d) => ({ ...d, deal: value }))}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: draft.deal === value }}
                  style={[styles.chip, draft.deal === value ? styles.chipActive : null]}
                >
                  <Text
                    style={[styles.chipText, draft.deal === value ? styles.chipTextActive : null]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {draft.deal !== 'rent' ? (
              <View>
                <Text style={styles.label}>{t.reuseFormPrice}</Text>
                <TextInput
                  value={draft.priceRupees}
                  onChangeText={(priceRupees) => setDraft((d) => ({ ...d, priceRupees }))}
                  keyboardType="number-pad"
                  placeholder="e.g. 1200"
                  placeholderTextColor={WARM.faint}
                  style={[styles.input, errors.priceRupees ? styles.inputError : null]}
                />
                {errors.priceRupees ? <Text style={styles.error}>{errors.priceRupees}</Text> : null}
              </View>
            ) : null}

            {draft.deal !== 'sell' ? (
              <View>
                <Text style={styles.label}>{t.reuseFormRent}</Text>
                <TextInput
                  value={draft.rentRupees}
                  onChangeText={(rentRupees) => setDraft((d) => ({ ...d, rentRupees }))}
                  keyboardType="number-pad"
                  placeholder="50"
                  placeholderTextColor={WARM.faint}
                  style={[styles.input, errors.rentRupees ? styles.inputError : null]}
                />
                {errors.rentRupees ? <Text style={styles.error}>{errors.rentRupees}</Text> : null}
                <Text style={styles.label}>{t.reuseFormDeposit}</Text>
                <TextInput
                  value={draft.depositRupees}
                  onChangeText={(depositRupees) => setDraft((d) => ({ ...d, depositRupees }))}
                  keyboardType="number-pad"
                  placeholder="500"
                  placeholderTextColor={WARM.faint}
                  style={[styles.input, errors.depositRupees ? styles.inputError : null]}
                />
                {errors.depositRupees ? (
                  <Text style={styles.error}>{errors.depositRupees}</Text>
                ) : null}
              </View>
            ) : null}

            {draft.deal !== 'rent' ? (
              <View>
                <Text style={styles.label}>{t.reuseFormFloor}</Text>
                <Text style={styles.floorHint}>{t.reuseFormFloorHint}</Text>
                <TextInput
                  value={draft.minOfferRupees}
                  onChangeText={(minOfferRupees) => setDraft((d) => ({ ...d, minOfferRupees }))}
                  keyboardType="number-pad"
                  placeholder={t.reuseFormFloorPlaceholder}
                  placeholderTextColor={WARM.faint}
                  style={[styles.input, errors.minOfferRupees ? styles.inputError : null]}
                />
                {errors.minOfferRupees ? (
                  <Text style={styles.error}>{errors.minOfferRupees}</Text>
                ) : null}
              </View>
            ) : null}

            <View>
              <Text style={styles.label}>{t.reuseFormDelivery}</Text>
              <View style={styles.chips}>
                {(
                  REUSE_DELIVERY_MODES.map((value) => [
                    value,
                    {
                      doorstep_check: t.reuseDeliveryDoorstep,
                      self_pickup: t.reuseDeliveryPickup,
                      loader_addon: t.reuseDeliveryLoader,
                    }[value],
                  ]) as Array<[ReuseDeliveryMode, string]>
                ).map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setDraft((d) => ({ ...d, deliveryMode: value }))}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: draft.deliveryMode === value }}
                    style={[styles.chip, draft.deliveryMode === value ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.deliveryMode === value ? styles.chipTextActive : null,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <Text style={styles.label}>{t.reuseFormCondition}</Text>
            <View style={styles.chips}>
              {REUSE_CONDITIONS.map((value) => (
                <Pressable
                  key={value}
                  onPress={() => setDraft((d) => ({ ...d, condition: value }))}
                  accessibilityRole="button"
                  accessibilityLabel={conditionLabel(value)}
                  accessibilityState={{ selected: draft.condition === value }}
                  style={[styles.chip, draft.condition === value ? styles.chipActive : null]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      draft.condition === value ? styles.chipTextActive : null,
                    ]}
                  >
                    {conditionLabel(value)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>{t.reuseFormArea}</Text>
            <TextInput
              value={draft.area}
              onChangeText={(area) => setDraft((d) => ({ ...d, area }))}
              placeholder={t.reuseFormAreaPlaceholder}
              placeholderTextColor={WARM.faint}
              style={styles.input}
              maxLength={40}
            />

            <Text style={styles.note}>{t.reuseCashNote}</Text>

            <UgcGuidelinesNote />

            <View
              style={{
                padding: SPACING.sm,
                borderRadius: 12,
                backgroundColor: WARM.surface,
              }}
            >
              <Text style={styles.label}>
                {t.reuseHealthTitle}: {health.score}%
              </Text>
              <Text style={styles.note}>
                {health.missing > 0
                  ? t.reuseHealthMissingCount.replace('{n}', String(health.missing))
                  : t.reuseHealthReady}
              </Text>
            </View>

            <Pressable
              onPress={() => void post()}
              disabled={posting}
              accessibilityState={{ disabled: posting }}
              accessibilityRole="button"
              accessibilityLabel={t.reusePublish}
              style={[styles.publish, posting ? styles.publishBusy : null]}
            >
              {posting ? (
                <ActivityIndicator color={WARM.surface} />
              ) : (
                <Text style={styles.publishText}>{t.reusePublish}</Text>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
