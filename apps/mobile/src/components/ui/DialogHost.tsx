/**
 * Brand dialog host — the real Modal behind `showDialog()`.
 *
 * Mounted once in `App.tsx`. Works on iOS, Android and web (react-native-web
 * `Modal`), replacing the no-op `Alert.alert` call sites.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import {
  subscribeToDialogs,
  type DialogButton,
  type DialogRequest,
} from '@/utils/dialog';

export const DialogHost: React.FC = () => {
  const [request, setRequest] = useState<DialogRequest | null>(null);

  useEffect(() => subscribeToDialogs(setRequest), []);

  const close = useCallback((button: DialogButton | null) => {
    setRequest(null);
    // Defer so the caller's async work does not run before the modal unmounts.
    if (button?.onPress) setTimeout(() => button.onPress?.(), 0);
  }, []);

  const cancelButton = request?.buttons.find((b) => b.style === 'cancel');

  return (
    <Modal
      visible={request !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => close(cancelButton ?? null)}
    >
      <View style={styles.scrim}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.iconBadge}>
            <Ionicons name="alert-circle-outline" size={26} color={SURFACE_LIGHT.textPrimary} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {request?.title ?? ''}
          </Text>
          {request?.message !== undefined && request.message.length > 0 ? (
            <Text style={styles.message}>{request.message}</Text>
          ) : null}

          <View style={styles.actions}>
            {(request?.buttons ?? []).map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';
              return (
                <Pressable
                  key={`${button.text}-${index}`}
                  onPress={() => close(button)}
                  accessibilityRole="button"
                  accessibilityLabel={button.text}
                  style={({ pressed }) => [
                    styles.button,
                    isDestructive ? styles.buttonDanger : null,
                    isCancel ? styles.buttonCancel : styles.buttonPrimary,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonLabel,
                      isCancel ? styles.cancelLabel : styles.primaryLabel,
                    ]}
                  >
                    {button.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(18,20,22,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: SURFACE_LIGHT.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_LIGHT.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    color: SURFACE_LIGHT.textPrimary,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: SURFACE_LIGHT.textSecondary,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
    textAlign: 'center',
  },
  actions: {
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  button: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
  },
  buttonPrimary: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  buttonDanger: {
    backgroundColor: STATUS_COLORS.error,
    borderColor: STATUS_COLORS.error,
  },
  buttonCancel: {
    backgroundColor: SURFACE_LIGHT.surface1,
    borderColor: SURFACE_LIGHT.borderStrong,
  },
  buttonLabel: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  primaryLabel: {
    color: BRAND_COLORS.charcoalBlack,
  },
  cancelLabel: {
    color: SURFACE_LIGHT.textPrimary,
  },
});
