/**
 * The admin's reject dialog — used for both KYC applications and return requests.
 *
 * ── WHY IT LIVES IN features/, NOT NEXT TO THE SCREEN ─────────────────────
 * The dependency rule forbids one screen importing another screen's file, and it
 * is right to: a screen is a page, not a library. This dialog is reusable admin UI,
 * so it belongs in `features/admin/components/` and imports the page's stylesheet
 * rather than living beside the page. (That stylesheet is shared chrome and is the
 * next thing to move.)
 *
 * ── WHY ONE COMPONENT FOR TWO FLOWS ────────────────────────────────────────
 * These were two inline `<Modal>` blocks in `AdminApprovalsScreen` that did the
 * same job and had quietly drifted apart: one showed the applicant's name and kind,
 * the other showed an order number; one had a Cancel button, the other did not; one
 * hardcoded `#FFFFFF` as its surface and the other used the token. Drift between
 * two copies of one dialog is not cosmetic — the version without Cancel forced an
 * admin to use the back gesture to back out of a rejection they had started.
 *
 * The differences that are real (what identifies the row, what the confirm says)
 * are props. Everything else is now identical by construction.
 *
 * ── WHY THE SPINNER IS ON THE CONFIRM BUTTON ──────────────────────────────
 * Rejecting is irreversible and the network can be slow. Swapping the label for a
 * spinner on the button that was pressed keeps the admin's attention where the
 * action is, and disables it, so a second tap cannot produce a second rejection.
 */
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { styles } from './rejectReasonDialogStyles';

export interface RejectReasonDialogProps {
  visible: boolean;
  onClose: () => void;
  /** Who or what is being rejected — shown so the admin can check before typing. */
  subject: string;
  title?: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  error: string | null;
  busy: boolean;
  onConfirm: () => void;
}

export const RejectReasonDialog: React.FC<RejectReasonDialogProps> = ({
  visible,
  onClose,
  subject,
  title = 'Rejection reason',
  placeholder,
  value,
  onChangeText,
  error,
  busy,
  onConfirm,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_CREAM;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.cancelBtn}
        >
          {/* The card swallows taps so the scrim below it is not the target; it has
           * no action of its own, so it must not announce one. */}
          <Pressable
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
            onPress={(e) => e.stopPropagation()}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>{title}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
                accessibilityRole="button"
                accessibilityLabel={t.rjCloseA11y}
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={22} color={surface.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.modalSub, { color: surface.textMuted }]}>
              {subject} — wajah applicant ko dikhegi
            </Text>

            <TextInput
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={surface.textMuted}
              multiline
              style={[
                styles.noteInput,
                {
                  color: surface.textPrimary,
                  borderColor: surface.border,
                  backgroundColor: surface.surface2,
                },
              ]}
            />

            {error ? (
              <Text style={[styles.rejectErr, { color: STATUS_COLORS.errorBright }]}>{error}</Text>
            ) : null}

            <View style={styles.dialogActions}>
              <Pressable
                style={[styles.rejectBtn, { borderColor: surface.border }]}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t.rjCancelA11y}
              >
                <Text style={[styles.rejectText, { color: surface.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.rejectConfirm, busy && { opacity: 0.6 }]}
                disabled={busy}
                accessibilityState={{ disabled: busy, busy: busy }}
                onPress={onConfirm}
                accessibilityRole="button"
                accessibilityLabel={t.rjConfirmA11y}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                ) : (
                  <Text style={styles.rejectConfirmText}>{t.rjConfirmBtn}</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};
