/**
 * App-language picker.
 *
 * The account page used to carry all four languages as a chip grid — four buttons
 * competing with the rows around them for a setting almost nobody changes twice.
 * One row that says what is selected, and a sheet that lists the options, is the
 * same information without the clutter.
 *
 * The list is built from `LANGUAGE_ORDER`, so a fifth language appears here the day
 * it is launched and nothing in this file changes.
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n';
import { announceLanguageChange } from '@/i18n/announceLanguage';

type Props = {
  visible: boolean;
  language: AppLanguage;
  title: string;
  /**
   * The screen-reader name of the backdrop, which is the sheet's real dismiss control.
   *
   * It was the literal string `"Close"` — in a language picker, of all places, where the
   * user by definition may not read English. Passed in now, like every other word here.
   */
  closeLabel: string;
  onClose: () => void;
  onChange: (language: AppLanguage) => void;
};

export const LanguageSheet: React.FC<Props> = ({
  visible,
  language,
  title,
  closeLabel,
  onClose,
  onChange,
}) => {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, SPACING.lg) }]}>
          <View style={styles.grabber} />
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {LANGUAGE_ORDER.map((code) => {
            const active = code === language;
            return (
              <Pressable
                key={code}
                onPress={() => {
                  onChange(code);
                  /*
                   * Say the choice out loud.
                   *
                   * A language change re-renders every string on the screen, and a
                   * screen reader announces none of it: the sheet closes and the user
                   * is left wondering whether the tap registered. The new language's
                   * own name, in that language, is the confirmation.
                   */
                  announceLanguageChange(code);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={LANGUAGE_LABELS[code].native}
                style={({ pressed }) => [
                  styles.row,
                  active && styles.rowActive,
                  pressed && styles.pressed,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.native}>{LANGUAGE_LABELS[code].native}</Text>
                  <Text style={styles.english}>{LANGUAGE_LABELS[code].label}</Text>
                </View>
                {active ? (
                  <Ionicons name="checkmark-circle" size={21} color={BRAND_COLORS.electricGreen} />
                ) : (
                  <View style={styles.dot} />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: SURFACE_CREAM.overlayScrim },
  sheet: {
    backgroundColor: SURFACE_CREAM.surface1,
    borderTopLeftRadius: RADII.xl ?? 24,
    borderTopRightRadius: RADII.xl ?? 24,
    paddingHorizontal: SPACING.lg ?? 18,
    paddingTop: SPACING.sm ?? 8,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.borderStrong,
    marginBottom: SPACING.sm ?? 8,
  },
  title: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: SURFACE_CREAM.textPrimary,
    marginBottom: SPACING.sm ?? 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 12,
    borderRadius: RADII.md ?? 14,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 6,
  },
  rowActive: { borderColor: SURFACE_CREAM.border, backgroundColor: SURFACE_CREAM.cream },
  pressed: { opacity: 0.72 },
  native: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: SURFACE_CREAM.textPrimary },
  english: { fontSize: 12, lineHeight: 16, color: SURFACE_CREAM.textMuted },
  dot: { width: 21, height: 21 },
});
