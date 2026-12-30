/**
 * Delete-account confirmation modal.
 *
 * Extracted from AccountComplianceScreen (1367 lines, three modals). Every line
 * of copy here is a consequence the customer must read before the account is
 * erased, so it lives next to the buttons it describes — not in a shared strings
 * table where it can be edited without the modal being looked at.
 *
 * The modal is presentation only. The request, the network failure and the
 * "done" state stay in the screen (`handleDeleteAccount`), which is the code that
 * owns the Supabase session this deletes.
 */
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
} from '@zaff-it/shared/tokens';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';
import { styles } from './styles';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';

export interface DeleteAccountLabels {
  deleteAccountTitle: string;
  cancelBtn: string;
  deleteAccountConfirmBtn: string;
  a11yCloseScrim: string;
  a11yCancel: string;
  a11yConfirm: string;
}

export interface DeleteAccountModalProps {
  visible: boolean;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  mode?: 'cream' | 'dark';
  errorMsg?: string | null;
  labels: DeleteAccountLabels;
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  visible,
  deleting,
  onCancel,
  onConfirm,
  mode = 'cream',
  errorMsg,
  labels,
}) => {
  useOverlayPresence(visible);
  const language = useAppStore((s) => s.language);
  const pCopy = getPolicyCopy(language);
  const isDark = mode === 'dark';
  const surface = isDark ? SURFACE_DARK : SURFACE_CREAM;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
        onPress={onCancel}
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
          <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
            {labels.deleteAccountTitle}
          </Text>
          <Text style={[styles.legalText, { color: surface.textSecondary }]}>
            {pCopy.deleteAccountSummaryBody}
          </Text>
          {errorMsg ? (
            <Text
              style={[
                styles.legalText,
                {
                  color: isDark ? STATUS_COLORS.errorBright : STATUS_COLORS.error,
                  fontWeight: '700',
                },
              ]}
            >
              {errorMsg}
            </Text>
          ) : null}
          <View style={styles.modalBtnRow}>
            <Pressable
              onPress={onCancel}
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
              onPress={onConfirm}
              disabled={deleting}
              accessibilityRole="button"
              accessibilityLabel={labels.a11yConfirm}
              accessibilityState={{ disabled: deleting, busy: deleting }}
              style={({ pressed }) => [
                styles.modalDelete,
                {
                  backgroundColor: STATUS_COLORS.error,
                  minHeight: TOUCH_TARGETS.minSize,
                  opacity: deleting ? 0.5 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.modalSaveText, { color: BRAND_COLORS.pureWhite }]}>
                {deleting ? pCopy.deletingProgress : labels.deleteAccountConfirmBtn}
              </Text>
            </Pressable>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
};
