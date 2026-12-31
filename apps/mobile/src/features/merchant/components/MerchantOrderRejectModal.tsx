import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import type { getTranslation } from '@/i18n';

export interface MerchantOrderRejectModalProps {
  visible: boolean;
  reasons: readonly string[];
  selectedReason: string;
  customReason: string;
  busy?: boolean;
  t: ReturnType<typeof getTranslation>;
  onSelectReason: (reason: string) => void;
  onChangeCustomReason: (text: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const MerchantOrderRejectModal: React.FC<MerchantOrderRejectModalProps> = ({
  visible,
  reasons,
  selectedReason,
  customReason,
  busy = false,
  t,
  onSelectReason,
  onChangeCustomReason,
  onCancel,
  onConfirm,
}) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.modalBackdrop}
    >
      <ScrollView
        contentContainerStyle={styles.modalScroll}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{t.moSelectRejection}</Text>
          <View style={styles.reasonList}>
            {reasons.map((reason) => {
              const selected = selectedReason === reason;
              return (
                <TouchableOpacity
                  key={reason}
                  style={[styles.reasonBtn, selected && styles.reasonBtnActive]}
                  onPress={() => onSelectReason(reason)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: busy }}
                  accessibilityLabel={reason}
                >
                  <Text style={[styles.reasonText, selected && styles.reasonTextActive]}>
                    {reason}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            style={styles.customInput}
            value={customReason}
            onChangeText={onChangeCustomReason}
            placeholder={t.moRejectNotePlaceholder}
            placeholderTextColor={SURFACE_DARK.textMuted}
            accessibilityLabel={t.moRejectNotePlaceholder}
            editable={!busy}
          />
          <View style={styles.ctaRow}>
            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              accessibilityLabel={t.a11yBackToOrders}
            >
              <Text style={styles.modalCancelText}>{t.cancelBtn}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalConfirmRejectBtn, busy && styles.btnBusy]}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy, busy }}
              accessibilityLabel={t.moConfirmReject}
            >
              <Text style={styles.modalConfirmRejectText}>
                {busy ? t.msSavingBtn : t.moConfirmReject}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>
);

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  modalScroll: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: SURFACE_DARK.surface3,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modalTitle: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary },
  reasonList: { gap: SPACING.sm },
  reasonBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    justifyContent: 'center',
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
  },
  reasonBtnActive: {
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
  },
  reasonText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  reasonTextActive: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.brandOnDark },
  customInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface1,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.bodyMd,
  },
  ctaRow: { flexDirection: 'row', gap: SPACING.md },
  modalCancelBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  modalConfirmRejectBtn: {
    flex: 2,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmRejectText: { ...TYPOGRAPHY.labelLg, color: BRAND_COLORS.pureWhite },
  btnBusy: { opacity: 0.6 },
});
