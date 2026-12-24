import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { TABULAR, WARM } from '@zaff-it/shared/warm';

export interface CartHeaderProps {
  title: string;
  etaChipLabel: string;
  backLabel: string;
  onBack: () => void;
}

export const CartHeader: React.FC<CartHeaderProps> = ({
  title,
  etaChipLabel,
  backLabel,
  onBack,
}) => (
  <View style={styles.header}>
    <Pressable
      onPress={onBack}
      accessibilityRole="button"
      accessibilityLabel={backLabel}
      hitSlop={TOUCH_TARGETS.hitSlopDefault}
      style={({ pressed }) => [styles.backBtn, pressed ? styles.pressed : null]}
    >
      <Ionicons name="arrow-back" size={20} color={WARM.ink} />
    </Pressable>

    <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
      {title}
    </Text>

    <View style={styles.etaPill}>
      <View style={styles.etaDot} />
      <Text style={styles.etaText} numberOfLines={1}>
        {etaChipLabel}
      </Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    backgroundColor: WARM.surface,
    borderBottomWidth: 1,
    borderBottomColor: WARM.sandBorder,
  },
  backBtn: {
    width: TOUCH_TARGETS.iconButtonSize,
    height: TOUCH_TARGETS.iconButtonSize,
    borderRadius: RADII.full,
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontFamily: TYPOGRAPHY.headlineLg.fontFamily,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: WARM.ink,
  },
  etaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WARM.mintBg,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  etaDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintDot,
  },
  etaText: {
    fontSize: 12,
    fontWeight: '800',
    color: WARM.mintInk,
    ...TABULAR,
  },
});
