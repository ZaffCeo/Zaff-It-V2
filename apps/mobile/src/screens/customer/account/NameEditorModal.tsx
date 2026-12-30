/**
 * Name-edit modal — the 30-day rule made visible.
 *
 * Extracted from AccountComplianceScreen. All behaviour (draft, saving, the
 * two-free-changes-then-30-days rule, the server error) already lived in
 * `useProfileName`; this file is the presentation of that state and holds none of
 * its own. The hook is the single prop, so the rule can never be enforced in one
 * place and explained in another.
 */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import type { ProfileNameState } from '@/features/customer/hooks/useProfileName';
import { styles } from './styles';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export interface NameEditorModalProps {
  state: ProfileNameState;
  /** Localised "Cancel" / "Confirm" — the screen owns the translation. */
  labels: {
    cancelBtn: string;
    confirmBtn: string;
    a11yCloseScrim: string;
    a11yCancel: string;
    a11yConfirm: string;
  };
}

/** The 30-day rule, stated in the customer's terms rather than as a timestamp. */
function limitCopy(state: ProfileNameState): string {
  if (state.changesUsed < 2) {
    return `${2 - state.changesUsed} free changes left — after that, once every 30 days`;
  }
  if (state.nextChangeAt) {
    const when = new Date(state.nextChangeAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
    });
    return `30-day rule: next change after ${when}.`;
  }
  return 'Changes limited — once every 30 days';
}

export const NameEditorModal: React.FC<NameEditorModalProps> = ({ state, labels }) => {
  useOverlayPresence(state.modalOpen);
  const [focused, setFocused] = useState(false);
  const surface = SURFACE_CREAM;
  const t = getTranslation(useAppStore((s) => s.language));
  const tooShort = state.draft.trim().length < 2;
  const disabled = state.saving || tooShort;

  return (
    <Modal visible={state.modalOpen} transparent animationType="fade" onRequestClose={state.close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <Pressable
          style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
          onPress={state.close}
          accessibilityRole="button"
          accessibilityLabel={labels.a11yCloseScrim}
        >
          <View
            onStartShouldSetResponder={() => true}
            accessibilityRole="alert"
            accessibilityViewIsModal
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.borderStrong },
            ]}
          >
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>{t.nmTitle}</Text>

            <View
              style={[
                styles.nameLimitBox,
                { backgroundColor: surface.surface2, borderColor: surface.border },
              ]}
            >
              <Ionicons name="information-circle-outline" size={14} color={surface.textMuted} />
              <Text style={[styles.nameLimitText, { color: surface.textSecondary }]}>
                {limitCopy(state)}
              </Text>
            </View>

            {state.error ? (
              <Text style={[styles.nameErrorText, { color: STATUS_COLORS.error }]}>
                {state.error}
              </Text>
            ) : null}

            <TextInput
              value={state.draft}
              onChangeText={state.setDraft}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={t.nmField}
              placeholderTextColor={surface.textMuted}
              maxLength={60}
              style={[
                styles.nameInput,
                {
                  backgroundColor: surface.surface2,
                  borderColor: focused ? BRAND_COLORS.goldenYellow : surface.borderStrong,
                  color: surface.textPrimary,
                },
              ]}
            />

            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={state.close}
                accessibilityRole="button"
                accessibilityLabel={labels.a11yCancel}
                style={({ pressed }) => [
                  styles.modalCancel,
                  {
                    borderColor: surface.borderStrong,
                    minHeight: TOUCH_TARGETS.minSize,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Text style={[styles.modalCancelText, { color: surface.textSecondary }]}>
                  {labels.cancelBtn}
                </Text>
              </Pressable>
              <Pressable
                onPress={state.save}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={labels.a11yConfirm}
                accessibilityState={{ disabled, busy: state.saving }}
                style={({ pressed }) => [
                  styles.modalSave,
                  {
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    minHeight: TOUCH_TARGETS.minSize,
                    opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={[styles.modalSaveText, { color: BRAND_COLORS.charcoalBlack }]}>
                  {state.saving ? t.loadingText : labels.confirmBtn}
                </Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};
