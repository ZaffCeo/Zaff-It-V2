/**
 * Name-edit modal — the 30-day rule made visible.
 *
 * Extracted from AccountComplianceScreen. All behaviour (draft, saving, the
 * two-free-changes-then-30-days rule, the server error) already lived in
 * `useProfileName`; this file is the presentation of that state and holds none of
 * its own. The hook is the single prop, so the rule can never be enforced in one
 * place and explained in another.
 */
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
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
  const surface = SURFACE_CREAM;
  const t = getTranslation(useAppStore((s) => s.language));
  const tooShort = state.draft.trim().length < 2;
  const disabled = state.saving || tooShort;

  return (
    <Modal visible={state.modalOpen} transparent animationType="fade" onRequestClose={state.close}>
      {/* The scrim dismisses and is announced as such; the card is a dialog, not
       * a button — an unlabelled tappable card is a dead end for a screen reader. */}
      <Pressable
        style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
        onPress={state.close}
        accessibilityRole="button"
        accessibilityLabel={labels.a11yCloseScrim}
      >
        <View
          accessibilityRole="alert"
          accessibilityViewIsModal
          style={[
            styles.modalCard,
            { backgroundColor: surface.surface1, borderColor: surface.border },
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
            placeholder={t.nmField}
            placeholderTextColor={surface.textMuted}
            maxLength={60}
            style={[
              styles.nameInput,
              {
                backgroundColor: surface.surface2,
                borderColor: surface.borderStrong,
                color: surface.textPrimary,
              },
            ]}
          />

          <View style={styles.modalBtnRow}>
            <Pressable
              onPress={state.close}
              accessibilityRole="button"
              accessibilityLabel={labels.a11yCancel}
              style={[styles.modalCancel, { borderColor: surface.borderStrong }]}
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
              style={[
                styles.modalSave,
                { backgroundColor: BRAND_COLORS.goldenYellow, opacity: disabled ? 0.5 : 1 },
              ]}
            >
              <Text style={[styles.modalSaveText, { color: BRAND_COLORS.charcoalBlack }]}>
                {state.saving ? 'Saving…' : labels.confirmBtn}
              </Text>
            </Pressable>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
};
