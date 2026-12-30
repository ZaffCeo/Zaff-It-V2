import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SEMANTIC_RAMPS,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { BottomSheetModal } from './BottomSheetModal';

export interface ConfirmSheetProps {
  visible: boolean;
  mode?: 'light' | 'dark';
  tone?: 'brand' | 'danger' | 'success';
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  closeLabel: string;
  loading?: boolean;
  hideCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
  visible,
  mode = 'light',
  tone = 'brand',
  title,
  body,
  confirmLabel,
  cancelLabel,
  closeLabel,
  loading = false,
  hideCancel = false,
  onConfirm,
  onCancel,
}) => {
  const isDark = mode === 'dark';
  const surface = isDark ? SURFACE_DARK : SURFACE_CREAM;

  const iconName: keyof typeof Ionicons.glyphMap =
    tone === 'danger'
      ? 'alert-circle-outline'
      : tone === 'success'
        ? 'checkmark-circle-outline'
        : 'help-circle-outline';

  const discBg =
    tone === 'danger'
      ? isDark
        ? STATUS_COLORS.errorBgDark
        : STATUS_COLORS.errorBgLight
      : tone === 'success'
        ? isDark
          ? STATUS_COLORS.successBgDark
          : STATUS_COLORS.successBgLight
        : brandAlpha(0.14);

  const discColor =
    tone === 'danger'
      ? isDark
        ? STATUS_COLORS.errorBright
        : SEMANTIC_RAMPS.danger.textOnSurface
      : tone === 'success'
        ? isDark
          ? STATUS_COLORS.successBright
          : SEMANTIC_RAMPS.success.textOnSurface
        : isDark
          ? SURFACE_DARK.brandOnDark
          : BRAND_COLORS.goldenYellowPressed;

  const confirmBg =
    tone === 'danger'
      ? SEMANTIC_RAMPS.danger.base
      : tone === 'success'
        ? SEMANTIC_RAMPS.success.base
        : isDark
          ? BRAND_COLORS.goldenYellow
          : SURFACE_CREAM.textPrimary;

  const confirmText =
    tone === 'danger'
      ? SEMANTIC_RAMPS.danger.onBase
      : tone === 'success'
        ? SEMANTIC_RAMPS.success.onBase
        : isDark
          ? BRAND_COLORS.charcoalBlack
          : SURFACE_CREAM.canvasLowest;

  return (
    <BottomSheetModal
      visible={visible}
      onClose={loading ? () => undefined : onCancel}
      closeLabel={closeLabel}
      backgroundColor={isDark ? SURFACE_DARK.surface1 : SURFACE_CREAM.canvasLowest}
    >
      <View style={styles.wrap}>
        <View style={styles.headerRow}>
          <View style={[styles.disc, { backgroundColor: discBg }]}>
            <Ionicons name={iconName} size={22} color={discColor} />
          </View>
          <View style={styles.copyCol}>
            <Text style={[styles.title, { color: surface.textPrimary }]}>{title}</Text>
            {body ? (
              <Text style={[styles.body, { color: surface.textSecondary }]}>{body}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.actions}>
          {!hideCancel && cancelLabel ? (
            <Pressable
              onPress={onCancel}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              accessibilityState={{ disabled: loading }}
              style={({ pressed }) => [
                styles.btn,
                styles.cancelBtn,
                {
                  backgroundColor: surface.surface2,
                  borderColor: surface.borderStrong,
                  opacity: pressed || loading ? 0.72 : 1,
                },
              ]}
            >
              <Text style={[styles.cancelText, { color: surface.textPrimary }]}>{cancelLabel}</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onConfirm}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            accessibilityState={{ disabled: loading, busy: loading }}
            style={({ pressed }) => [
              styles.btn,
              {
                backgroundColor: confirmBg,
                opacity: pressed || loading ? 0.8 : 1,
              },
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color={confirmText} />
            ) : (
              <Text style={[styles.confirmText, { color: confirmText }]}>{confirmLabel}</Text>
            )}
          </Pressable>
        </View>
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  wrap: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  disc: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyCol: {
    flex: 1,
    gap: 4,
  },
  title: {
    ...TYPOGRAPHY.titleMd,
  },
  body: {
    ...TYPOGRAPHY.bodyMd,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  btn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  cancelBtn: {
    borderWidth: 1,
  },
  cancelText: {
    ...TYPOGRAPHY.labelLg,
  },
  confirmText: {
    ...TYPOGRAPHY.labelLg,
  },
});

export default ConfirmSheet;
