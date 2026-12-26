/**
 * "Service Provider — apply" — the supply half of the Services flow.
 *
 * Extracted from `ServicesScreen` in Pass 14 (structure rule 7). Like
 * `PostJobModal`, it is a **form only**: the screen owns `applyName`,
 * `applyServices`, `applyExp`, `applyBusy` and `applyErr`, because `submitApply()`
 * lives there next to `isProvider`, which the whole screen reads to decide what to
 * render. Two owners of one submission is the bug this split must not create.
 *
 * The services list is passed in rather than imported so the screen stays the one
 * place that declares which services a provider can offer.
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { getTranslation } from '@/i18n';
import { Text, TextInput } from '@/components/LocalizedText';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { brandAlpha, BRAND_COLORS } from '@zaff-it/shared/tokens';
import { styles } from './servicesStyles';
import type { ServiceOption, SurfaceTokens } from './serviceTypes';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';

interface Props {
  visible: boolean;
  onClose: () => void;
  services: readonly ServiceOption[];
  name: string;
  onName: (v: string) => void;
  selected: readonly string[];
  onToggleService: (key: string) => void;
  experience: string;
  onExperience: (v: string) => void;
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
  surface: SurfaceTokens;
  dark: boolean;
}

export const ProviderApplyModal: React.FC<Props> = ({
  visible,
  onClose,
  services,
  name,
  onName,
  selected,
  onToggleService,
  experience,
  onExperience,
  submitting,
  error,
  onSubmit,
  surface,
  dark,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  useOverlayPresence(visible);
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              Service Provider — apply
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.proApplyCloseA11y}
            >
              <Ionicons name="close" size={22} color={surface.textMuted} />
            </Pressable>
          </View>
          <Text style={[styles.applyIntro, { color: surface.textMuted }]}>
            ₹199 per month. Jobs unlock after document and identity verification. Payment is
            captured when the job is marked complete; a no-show earns ₹50 compensation.
          </Text>
          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>
            {t.proApplyYourName}
          </Text>
          <TextInput
            value={name}
            onChangeText={onName}
            placeholder="e.g. Ramesh Kumar"
            placeholderTextColor={surface.textMuted}
            style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          />
          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>
            {t.proApplyYourServices}
          </Text>
          <View style={styles.catGrid}>
            {services.map((sv) => {
              const on = selected.includes(sv.key);
              return (
                <Pressable
                  key={sv.key}
                  onPress={() => onToggleService(sv.key)}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('Service {x0}', language, { x0: sv.label })}
                  style={[
                    styles.catChip,
                    {
                      borderColor: on ? BRAND_COLORS.goldenYellow : surface.border,
                      backgroundColor: on ? (dark ? brandAlpha(0.12) : '#FFF9E3') : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.catChipText,
                      { color: on ? BRAND_COLORS.goldPressedText : surface.textPrimary },
                    ]}
                  >
                    {sv.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>
            Experience (optional)
          </Text>
          <TextInput
            value={experience}
            onChangeText={onExperience}
            placeholder="e.g. 5 years of electrical work, in Makrana"
            placeholderTextColor={surface.textMuted}
            multiline
            style={[
              styles.input,
              styles.inputMulti,
              { color: surface.textPrimary, borderColor: surface.border },
            ]}
          />
          {!!error && <Text style={styles.postErr}>{error}</Text>}
          <Pressable
            onPress={onSubmit}
            disabled={submitting}
            accessibilityState={{ disabled: submitting, busy: submitting }}
            accessibilityRole="button"
            accessibilityLabel={t.proApplySubmitA11y}
            style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#121416" />
            ) : (
              <>
                <Ionicons name="shield-checkmark" size={16} color="#121416" />
                <Text style={styles.submitBtnText}>Apply</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};
