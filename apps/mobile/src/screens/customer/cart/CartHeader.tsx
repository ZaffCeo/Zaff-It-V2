import React from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { TABULAR, WARM } from '@zaff-it/shared/warm';

export interface CartHeaderProps {
  title: string;
  etaChipLabel: string;
  /**
   * The count without the ETA, used below 380dp.
   *
   * Measured at 360dp: "Your Basket" + "5 Items • 25 min" left the title 126dp
   * and it painted "Your Bas…". The screen's own name may not be the element
   * that gives way — the ETA is repeated in the "Delivering in 25-30 mins" card
   * immediately below — so the chip drops to the count and the title keeps its
   * words.
   */
  itemsChipLabel?: string;
  backLabel: string;
  onBack: () => void;
}

export const CartHeader: React.FC<CartHeaderProps> = ({
  title,
  etaChipLabel,
  itemsChipLabel,
  backLabel,
  onBack,
}) => {
  const { width } = useWindowDimensions();
  const chipLabel = width < 380 && itemsChipLabel ? itemsChipLabel : etaChipLabel;
  return (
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
          {chipLabel}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    backgroundColor: 'rgba(255, 253, 249, 0.88)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.8)',
    boxShadow: '0px 4px 10px rgba(150, 120, 70, 0.10)',
  },
  backBtn: {
    width: TOUCH_TARGETS.iconButtonSize,
    height: TOUCH_TARGETS.iconButtonSize,
    borderRadius: RADII.full,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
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
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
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
