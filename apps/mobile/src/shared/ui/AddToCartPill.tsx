import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, BRAND_FAMILY, RADII, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

/**
 * The one add-to-cart control.
 *
 * Home used to render five different shapes for this single action: a gold pill
 * with the word, a gold circle with just a `+`, a 34dp circle, an outlined pill
 * with gold ink, and the grid card's own pill. Measured on the export, the
 * morning rail's control was 30x30 with no word at all — a bare `+`, which reads
 * as "expand", while the same tap two rails down said "Add".
 *
 * The rule the references follow (Blinkit, Zepto, Instamart): the money action
 * carries a word, and it looks the same wherever it appears. A `+` glyph is for
 * expanding a row; a fill and a verb are for spending.
 *
 * One geometry: 30dp tall, 13dp glyph, 11dp verb, 9dp of side padding, gold
 * fill, brand ink. Rails and the tall grid card all read the numbers from
 * `ADD_PILL_METRICS` so a future edit moves every ADD on the screen at once.
 */
export const ADD_PILL_METRICS = {
  rail: { height: 30, iconSize: 13, labelSize: 11 },
} as const;

export interface AddToCartPillProps {
  /** The localized verb from the dictionary — never a literal. */
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  density?: keyof typeof ADD_PILL_METRICS;
  /** Sold out: the same footprint, in the quiet tone, with no verb. */
  disabled?: boolean;
  testID?: string;
}

export const AddToCartPill: React.FC<AddToCartPillProps> = ({
  label,
  accessibilityLabel,
  onPress,
  density = 'rail',
  disabled = false,
  testID,
}) => {
  const size = ADD_PILL_METRICS[density];
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      hitSlop={TOUCH_TARGETS.hitSlopDefault}
      style={({ pressed }) => [
        styles.pill,
        {
          height: size.height,
          backgroundColor: disabled ? WARM.surface : BRAND_COLORS.goldenYellow,
        },
        pressed && !disabled ? styles.pressed : null,
      ]}
    >
      <Ionicons
        name={disabled ? 'snow-outline' : 'add'}
        size={size.iconSize}
        color={disabled ? WARM.muted : BRAND_FAMILY.onBrand}
      />
      {disabled ? null : (
        <Text
          style={[styles.label, { fontSize: size.labelSize }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.25}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingHorizontal: 9,
    minWidth: 30,
    borderRadius: RADII.full,
  },
  pressed: { opacity: 0.82 },
  label: {
    color: BRAND_FAMILY.onBrand,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
});
