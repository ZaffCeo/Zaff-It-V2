/**
 * ADD DELIVERY ADDRESS — the full-screen form behind "Add address".
 *
 * Extracted from `AddressBookScreen` in Pass 25 (structure rule 7: a screen
 * renders one screen). The modal was 304 lines — the largest left in the app —
 * inside a screen file that was 799. The list is now a ~490-line screen and this
 * is its own file.
 *
 * ── HOW THIS WAS MOVED (worth knowing before editing it) ────────────────────
 * The JSX was **copied verbatim and re-indented**, then only *identifiers* were
 * renamed to props (`searchQuery` → `query`, `applyGeoResult` → `onPickResult`,
 * `newLabel` → `form.label`, …). No markup, style key, colour or string was
 * retyped, so this renders pixel-identically to what it replaced.
 *
 * A first attempt at this extraction was written from scratch: it invented
 * `styles.labelRow` and `styles.saveBtn` (neither exists), dropped the
 * "Makrana Serviceable" badge and the split city/pincode row. It was thrown away
 * — refactors are allowed to move code, not to redecorate it. If you touch this
 * file, keep that rule.
 *
 * ── WHAT STAYS IN THE SCREEN ────────────────────────────────────────────────
 * All eighteen `useState`s, the geocode edge-function call, and
 * `handleSaveNewAddress()`. The form writes to the same store the list reads, so
 * exactly one component may own that write. This file renders; the screen decides.
 */
import React from 'react';
import { Text, TextInput } from '@/components/LocalizedText';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, STATUS_COLORS } from '@zaff-it/shared/tokens';
import { PrimaryButton } from '@/components/StateViews';
import { styles } from './addressBookStyles';
import type { GeoResult } from './addressBookTypes';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';

export type AddressLabel = 'Home' | 'Work' | 'Other';

/** The form's values and setters, passed as one object so the prop list reads
 *  like the form itself instead of eighteen separate callbacks. */
export interface AddressForm {
  label: AddressLabel;
  setLabel: (v: AddressLabel) => void;
  recipient: string;
  setRecipient: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  line1: string;
  setLine1: (v: string) => void;
  landmark: string;
  setLandmark: (v: string) => void;
  city: string;
  setCity: (v: string) => void;
  pincode: string;
  setPincode: (v: string) => void;
  instructions: string;
  setInstructions: (v: string) => void;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  form: AddressForm;
  query: string;
  onQuery: (v: string) => void;
  onSearch: () => void;
  searching: boolean;
  results: readonly GeoResult[];
  onPickResult: (r: GeoResult) => void;
  /** Shared slot: the lookup error and the save validation error both land here. */
  error: string | null;
  saving: boolean;
  serviceable: boolean;
  onSave: () => void;
  surface: {
    background: string;
    surface1: string;
    surface2: string;
    border: string;
    textPrimary: string;
    textMuted: string;
  };
}

export const AddAddressModal: React.FC<Props> = ({
  visible,
  onClose,
  form,
  query,
  onQuery,
  onSearch,
  searching,
  results,
  onPickResult,
  error,
  saving,
  serviceable,
  onSave,
  surface,
}) => {
  /*
   * Round 156: the form's own nine strings. They were the last English-only copy on a
   * screen a customer reaches straight from the header, and placeholders are exactly the
   * copy that goes unread in a second language — the label over a blank field is the only
   * instruction there is.
   */
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);

  useOverlayPresence(visible);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={[styles.safe, { backgroundColor: surface.background }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <View style={[styles.header, { borderBottomColor: surface.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
              {t.addrAddTitle}
            </Text>
            <Pressable
              hitSlop={3}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.addrCloseA11y}
              style={[styles.backBtn, { borderColor: surface.border }]}
            >
              <Ionicons name="close" size={22} color={surface.textPrimary} />
            </Pressable>
          </View>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.scrollContent}>
            {/* OSM Nominatim Search */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                Search Area (OpenStreetMap Nominatim)
              </Text>
              <View style={styles.searchRow}>
                <TextInput
                  value={query}
                  onChangeText={onQuery}
                  placeholder="e.g. Station Road, Marble Mandi, Borawar"
                  placeholderTextColor={surface.textMuted}
                  returnKeyType="search"
                  onSubmitEditing={onSearch}
                  style={[
                    styles.input,
                    styles.searchInput,
                    {
                      backgroundColor: surface.surface2,
                      borderColor: surface.border,
                      color: surface.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  onPress={onSearch}
                  disabled={searching}
                  accessibilityState={{ disabled: searching }}
                  accessibilityRole="button"
                  accessibilityLabel={t.addrSearchOsm}
                  style={styles.searchBtn}
                >
                  {searching ? (
                    <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                  ) : (
                    <Ionicons name="search" size={20} color={BRAND_COLORS.charcoalBlack} />
                  )}
                </Pressable>
              </View>

              {error !== null ? (
                <Text style={[styles.errorText, { color: STATUS_COLORS.error }]}>{error}</Text>
              ) : null}

              {results.length > 0 ? (
                <View style={styles.geoList}>
                  {results.map((item, idx) => (
                    <Pressable
                      key={`${item.name}-${idx}`}
                      onPress={() => onPickResult(item)}
                      accessibilityRole="button"
                      accessibilityLabel={item.name}
                      style={[
                        styles.geoRow,
                        {
                          backgroundColor: surface.surface2,
                          borderColor: surface.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={item.type === 'store' ? 'storefront-outline' : 'pin-outline'}
                        size={18}
                        color={BRAND_COLORS.electricGreen}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.geoText, { color: surface.textPrimary }]}
                          numberOfLines={1}
                        >
                          {item.name}
                        </Text>
                        <Text
                          style={[styles.geoTextSub, { color: surface.textMuted }]}
                          numberOfLines={1}
                        >
                          {item.full}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Address Form */}
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <View style={styles.addrTopRow}>
                <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                  {t.addrDetails}
                </Text>
                <View
                  style={[
                    styles.serviceBadge,
                    {
                      backgroundColor: serviceable
                        ? STATUS_COLORS.successBgLight
                        : STATUS_COLORS.warningBgLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.serviceBadgeText,
                      {
                        color: serviceable
                          ? STATUS_COLORS.successTextLight
                          : STATUS_COLORS.warningTextLight,
                      },
                    ]}
                  >
                    {serviceable ? 'Makrana Serviceable' : 'Check Zone'}
                  </Text>
                </View>
              </View>

              <View style={styles.chipRow}>
                {(['Home', 'Work', 'Other'] as const).map((lbl) => {
                  const active = form.label === lbl;
                  return (
                    <Pressable
                      key={lbl}
                      onPress={() => form.setLabel(lbl)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={lbl}
                      style={[
                        styles.labelChip,
                        {
                          backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface2,
                          borderColor: active ? BRAND_COLORS.goldenYellowPressed : surface.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.labelChipText,
                          {
                            color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary,
                          },
                        ]}
                      >
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                value={form.recipient}
                onChangeText={form.setRecipient}
                placeholder={t.addrRecipient}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={form.phone}
                onChangeText={form.setPhone}
                placeholder={t.addrPhone}
                placeholderTextColor={surface.textMuted}
                keyboardType="phone-pad"
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={form.line1}
                onChangeText={form.setLine1}
                placeholder={t.addrHouse}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={form.landmark}
                onChangeText={form.setLandmark}
                placeholder={t.addrLandmark}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <View style={styles.splitRow}>
                <TextInput
                  value={form.city}
                  onChangeText={form.setCity}
                  placeholder="City"
                  placeholderTextColor={surface.textMuted}
                  style={[
                    styles.input,
                    styles.splitInput,
                    {
                      backgroundColor: surface.surface2,
                      borderColor: surface.border,
                      color: surface.textPrimary,
                    },
                  ]}
                />
                <TextInput
                  value={form.pincode}
                  onChangeText={form.setPincode}
                  placeholder="Pincode"
                  placeholderTextColor={surface.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={[
                    styles.input,
                    styles.splitInput,
                    {
                      backgroundColor: surface.surface2,
                      borderColor: surface.border,
                      color: surface.textPrimary,
                    },
                  ]}
                />
              </View>
              <TextInput
                value={form.instructions}
                onChangeText={form.setInstructions}
                placeholder={t.addrInstructions}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
            </View>

            <PrimaryButton
              label="Save & Use Address"
              onPress={onSave}
              loading={saving}
              variant="success"
              icon="checkmark-circle-outline"
              mode="light"
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};
