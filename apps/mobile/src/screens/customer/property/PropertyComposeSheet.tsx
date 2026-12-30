/**
 * "Apni listing daalo" — the owner's form.
 *
 * Short on purpose: intent, type, bedrooms, locality, price, deposit, brokerage, title,
 * and one photo. Every field that is here is one the browse screen actually filters on
 * or the card actually prints; a form that asks for a facing and an age is a form people
 * abandon halfway, and a half-filled listing is worse than none.
 *
 * Three things the form refuses to do, each because the alternative is a lie:
 *
 *   * it will not ask for bedrooms on a plot or a shop, and the payload stores `null`
 *     there rather than a zero that a filter would later believe;
 *   * it hides the deposit box on a sale — token money is the fraud this vertical is
 *     built around avoiding;
 *   * it defaults brokerage to zero and says so in the helper line. Zero is the honest
 *     answer for most owners and the card prints it as ₹0.
 *
 * The photo is optional and the sheet says when one failed to upload, because a listing
 * that quietly lost its picture reads as an owner who did not bother.
 */
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { WARM } from '@zaff-it/shared/warm';

import { Text } from '@/components/LocalizedText';
import {
  EMPTY_PROPERTY_DRAFT,
  PROPERTY_DRAFT_TYPES,
  draftToRow,
  isHomeType,
  validateDraft,
  type PropertyDraft,
  type PropertyDraftType,
} from '@/features/property/propertyCompose';
import { createPropertyListing } from '@/features/property/useProperties';
import { pickAndUploadPropertyPhoto } from '@/features/property/usePropertyPhoto';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { UgcGuidelinesNote } from '@/features/ugc/UgcSafetyControls';

import { propertyStyles as styles } from './propertyStyles';

interface Props {
  visible: boolean;
  onClose: () => void;
  onPosted: () => void;
}

const TYPE_KEY: Record<PropertyDraftType, string> = {
  flat: 'propertyTypeFlat',
  house: 'propertyTypeHouse',
  room: 'propertyTypeRoom',
  pg: 'propertyTypePg',
  shop: 'propertyTypeShop',
  office: 'propertyTypeOffice',
  godown: 'propertyTypeGodown',
  plot: 'propertyTypePlot',
  workshop: 'propertyTypeWorkshop',
};

export const PropertyComposeSheet: React.FC<Props> = ({ visible, onClose, onPosted }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [draft, setDraft] = useState<PropertyDraft>(EMPTY_PROPERTY_DRAFT);
  const [errors, setErrors] = useState<ReturnType<typeof validateDraft>>({});
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoState, setPhotoState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [state, setState] = useState<'idle' | 'posting' | 'posted' | 'login' | 'failed'>('idle');

  const patch = (next: Partial<PropertyDraft>) => setDraft((d) => ({ ...d, ...next }));
  const label = (key: string) => (t as unknown as Record<string, string>)[key] ?? key;
  const errorText = (code: string | undefined) => {
    if (!code) return null;
    const map: Record<string, string> = {
      title_length: t.propertyComposeErrTitle,
      locality_length: t.propertyComposeErrLocality,
      price: t.propertyComposeErrPrice,
      price_sale: t.propertyComposeErrPriceSale,
      price_rent: t.propertyComposeErrPriceRent,
      money: t.propertyComposeErrMoney,
      bhk: t.propertyComposeErrBhk,
    };
    return map[code] ?? t.propertyComposeErrMoney;
  };

  const addPhoto = async () => {
    setPhotoState('busy');
    const outcome = await pickAndUploadPropertyPhoto();
    if (outcome.status === 'picked') {
      setPhotos((prev) => [...prev, outcome.url].slice(0, 4));
      setPhotoState('idle');
      return;
    }
    setPhotoState(outcome.status === 'cancelled' ? 'idle' : 'failed');
  };

  const submit = async () => {
    if (state === 'posting') return;
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setState('posting');
    const result = await createPropertyListing(draftToRow(draft, 'pending', photos));
    if (result.ok) {
      setState('posted');
      onPosted();
      return;
    }
    setState(result.reason === 'login' ? 'login' : 'failed');
  };

  const close = () => {
    setState('idle');
    setErrors({});
    setDraft(EMPTY_PROPERTY_DRAFT);
    setPhotos([]);
    setPhotoState('idle');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetTopRow}>
            <Text style={styles.sheetTitle}>{t.propertyComposeTitle}</Text>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel={t.propertyClose}
              style={styles.sheetCloseBtn}
            >
              <Ionicons name="close" size={22} color={WARM.muted} />
            </Pressable>
          </View>

          {state === 'posted' ? (
            <View style={styles.sentBox}>
              <Ionicons name="checkmark-circle" size={18} color={WARM.cta} />
              <Text style={styles.sentText}>{t.propertyComposePosted}</Text>
            </View>
          ) : (
            <ScrollView
              style={styles.composeScroll}
              contentContainerStyle={styles.composeBody}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.label}>{t.propertyIntentLabel}</Text>
              <View style={styles.chipRow}>
                {(['rent', 'sale', 'commercial'] as const).map((intent) => (
                  <Pressable
                    key={intent}
                    onPress={() => patch({ intent })}
                    accessibilityRole="button"
                    accessibilityLabel={label(
                      `propertyIntent${intent === 'rent' ? 'Rent' : intent === 'sale' ? 'Sale' : 'Commercial'}`,
                    )}
                    style={[styles.chip, draft.intent === intent ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.intent === intent ? styles.chipTextActive : null,
                      ]}
                    >
                      {label(
                        `propertyIntent${intent === 'rent' ? 'Rent' : intent === 'sale' ? 'Sale' : 'Commercial'}`,
                      )}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{t.propertyTypeLabel}</Text>
              <View style={styles.chipRow}>
                {PROPERTY_DRAFT_TYPES.map((type) => (
                  <Pressable
                    key={type}
                    onPress={() =>
                      patch({
                        propertyType: type,
                        bhk: isHomeType(type) ? (draft.bhk ?? 2) : null,
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={label(TYPE_KEY[type])}
                    style={[styles.chip, draft.propertyType === type ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.propertyType === type ? styles.chipTextActive : null,
                      ]}
                    >
                      {label(TYPE_KEY[type])}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {isHomeType(draft.propertyType) && (
                <>
                  <Text style={styles.label}>{t.propertyBhkLabel}</Text>
                  <View style={styles.chipRow}>
                    {[1, 2, 3, 4, 5].map((count) => (
                      <Pressable
                        key={count}
                        onPress={() => patch({ bhk: count })}
                        accessibilityRole="button"
                        accessibilityLabel={`${count} ${t.propertyBhkLabel}`}
                        style={[styles.chip, draft.bhk === count ? styles.chipActive : null]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            draft.bhk === count ? styles.chipTextActive : null,
                          ]}
                        >
                          {String(count)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {errorText(errors.bhk) ? (
                    <Text style={styles.errorText}>{errorText(errors.bhk)}</Text>
                  ) : null}
                </>
              )}

              <Text style={styles.label}>{t.propertyComposeTitleField}</Text>
              <TextInput
                value={draft.title}
                onChangeText={(title) => patch({ title })}
                placeholder={t.propertyComposeTitlePlaceholder}
                placeholderTextColor={WARM.faint}
                maxLength={80}
                style={styles.input}
                accessibilityLabel={t.propertyComposeTitleField}
              />
              {errorText(errors.title) ? (
                <Text style={styles.errorText}>{errorText(errors.title)}</Text>
              ) : null}

              <Text style={styles.label}>{t.propertyComposeLocality}</Text>
              <TextInput
                value={draft.locality}
                onChangeText={(locality) => patch({ locality })}
                placeholder={t.propertyComposeLocalityPlaceholder}
                placeholderTextColor={WARM.faint}
                maxLength={60}
                style={styles.input}
                accessibilityLabel={t.propertyComposeLocality}
              />
              {errorText(errors.locality) ? (
                <Text style={styles.errorText}>{errorText(errors.locality)}</Text>
              ) : null}

              <Text style={styles.label}>
                {draft.intent === 'sale' ? t.propertyComposePriceSale : t.propertyComposePriceRent}
              </Text>
              <TextInput
                value={draft.priceRupees}
                onChangeText={(priceRupees) => patch({ priceRupees })}
                placeholder="4500"
                placeholderTextColor={WARM.faint}
                keyboardType="number-pad"
                maxLength={10}
                style={styles.input}
                accessibilityLabel={t.propertyComposePriceRent}
              />
              {errorText(errors.priceRupees) ? (
                <Text style={styles.errorText}>{errorText(errors.priceRupees)}</Text>
              ) : null}

              {draft.intent !== 'sale' && (
                <>
                  <Text style={styles.label}>{t.propertyComposeDeposit}</Text>
                  <TextInput
                    value={draft.depositRupees}
                    onChangeText={(depositRupees) => patch({ depositRupees })}
                    placeholder="9000"
                    placeholderTextColor={WARM.faint}
                    keyboardType="number-pad"
                    maxLength={10}
                    style={styles.input}
                    accessibilityLabel={t.propertyComposeDeposit}
                  />
                  {errorText(errors.depositRupees) ? (
                    <Text style={styles.errorText}>{errorText(errors.depositRupees)}</Text>
                  ) : null}
                </>
              )}

              <Text style={styles.label}>{t.propertyComposeBrokerage}</Text>
              <TextInput
                value={draft.brokerageRupees}
                onChangeText={(brokerageRupees) => patch({ brokerageRupees })}
                placeholder="0"
                placeholderTextColor={WARM.faint}
                keyboardType="number-pad"
                maxLength={10}
                style={styles.input}
                accessibilityLabel={t.propertyComposeBrokerage}
              />
              <Text style={styles.meta}>{t.propertyComposeBrokerageHint}</Text>
              {errorText(errors.brokerageRupees) ? (
                <Text style={styles.errorText}>{errorText(errors.brokerageRupees)}</Text>
              ) : null}

              <Pressable
                onPress={() => void addPhoto()}
                disabled={photoState === 'busy' || photos.length >= 4}
                accessibilityState={{ disabled: photoState === 'busy' || photos.length >= 4 }}
                accessibilityRole="button"
                accessibilityLabel={t.propertyComposePhoto}
                style={styles.photoButton}
              >
                <Ionicons name="camera-outline" size={16} color={WARM.ink} />
                <Text style={styles.photoButtonText}>
                  {photos.length > 0
                    ? t.propertyComposePhotoCount.replace('{n}', String(photos.length))
                    : t.propertyComposePhoto}
                </Text>
              </Pressable>
              {photos.length > 0 ? (
                <View style={styles.photoPreviewRow}>
                  {photos.map((uri, idx) => (
                    <View key={`${uri}-${idx}`} style={styles.photoThumbWrap}>
                      <Image source={{ uri }} style={styles.photoThumb} contentFit="cover" />
                      <Pressable
                        onPress={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        accessibilityRole="button"
                        accessibilityLabel={t.propertyClose}
                        hitSlop={10}
                        style={styles.photoRemoveBtn}
                      >
                        <Ionicons name="close-circle" size={20} color={WARM.ink} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}

              {photoState === 'failed' ? (
                <Text style={styles.errorText}>{t.propertyComposePhotoFailed}</Text>
              ) : null}

              <UgcGuidelinesNote />

              <Pressable
                onPress={() => void submit()}
                disabled={state === 'posting'}
                accessibilityState={{ disabled: state === 'posting' }}
                accessibilityRole="button"
                accessibilityLabel={t.propertyComposeSubmit}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryText}>{t.propertyComposeSubmit}</Text>
              </Pressable>

              {state === 'login' ? (
                <Text style={styles.errorText}>{t.propertyComposeLogin}</Text>
              ) : null}
              {state === 'failed' ? (
                <Text style={styles.errorText}>{t.propertyComposeFailed}</Text>
              ) : null}

              <Text style={styles.note}>{t.propertyNoMoneyNote}</Text>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
