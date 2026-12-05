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
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { styles } from './styles';

export interface DeleteAccountLabels {
  deleteAccountTitle: string;
  cancelBtn: string;
  deleteAccountConfirmBtn: string;
}

export interface DeleteAccountModalProps {
  visible: boolean;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  labels: DeleteAccountLabels;
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  visible,
  deleting,
  onCancel,
  onConfirm,
  labels,
}) => {
  const surface = SURFACE_CREAM;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
        onPress={onCancel}
      >
        <Pressable
          style={[
            styles.modalCard,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
            {labels.deleteAccountTitle}
          </Text>
          <Text style={[styles.legalText, { color: surface.textSecondary }]}>
            Deletion is immediate (DPDP Act 2023): your name, phone and email are anonymised, saved
            addresses are deleted and the sign-in account is removed. This cannot be undone. Are you
            sure?
          </Text>
          <View style={styles.modalBtnRow}>
            <Pressable
              onPress={onCancel}
              style={[styles.modalCancel, { borderColor: surface.borderStrong }]}
            >
              <Text style={[styles.modalCancelText, { color: surface.textSecondary }]}>
                {labels.cancelBtn}
              </Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={deleting}
              accessibilityRole="button"
              accessibilityState={{ disabled: deleting, busy: deleting }}
              style={[
                styles.modalDelete,
                { backgroundColor: STATUS_COLORS.error, opacity: deleting ? 0.5 : 1 },
              ]}
            >
              <Text style={[styles.modalSaveText, { color: BRAND_COLORS.pureWhite }]}>
                {deleting ? 'Deleting…' : labels.deleteAccountConfirmBtn}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};
