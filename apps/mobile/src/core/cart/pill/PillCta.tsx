/**
 * The gold CTA: "Basket" and an arrow, in one capsule.
 *
 * ## Why the arrow is a glyph and not an icon font
 *
 * The icon font is already loaded, but a vector glyph inside a 40dp gold capsule
 * needs optical alignment against the label and its own `allowFontScaling` rule;
 * "→" is one character, inherits the label's type ramp, and cannot arrive a frame
 * late. It is also the shape every Android shopper already associates with "go".
 *
 * ## Touch target
 *
 * 40dp of visible gold is below the 44dp guideline, so the missing 4dp comes from
 * `hitSlop` — the capsule stays visually slim and the tap still cannot miss. The
 * whole pill is pressable too (`onPress` on the container), so the CTA is a
 * *visible affordance* rather than the only way through; that matters on a device
 * with a case around the edge of the screen.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  PILL_ACCENT,
  PILL_ACCENT_INK,
  PILL_CTA_HEIGHT,
  PILL_CTA_HIT_SLOP,
  PILL_CTA_PAD_X,
  PILL_TYPE,
} from './pillTheme';

export interface PillCtaProps {
  /** "Basket". */
  label: string;
  /** "Open basket" — the visual label is too short to be a useful a11y name alone. */
  a11yLabel: string;
  onPress: () => void;
  /** Narrow phones shrink the padding rather than the label. */
  compact?: boolean;
  /**
   * Band-aware height. The caller passes `pillCtaHeight(bandHeight)` so the button
   * can never be taller than the space the notch leaves it.
   */
  height?: number;
}

export function PillCta({
  label,
  a11yLabel,
  onPress,
  compact = false,
  height,
}: PillCtaProps): React.ReactElement {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      hitSlop={PILL_CTA_HIT_SLOP}
      style={({ pressed }) => [
        styles.cta,
        compact && styles.ctaCompact,
        height !== undefined ? { height } : null,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.text} numberOfLines={1} allowFontScaling={false}>
        {label}
      </Text>
      {/* Decorative: the a11y name already says where the press goes. */}
      <View style={styles.arrow} accessibilityElementsHidden importantForAccessibility="no">
        <Text style={styles.arrowGlyph} allowFontScaling={false}>
          →
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cta: {
    height: PILL_CTA_HEIGHT,
    paddingHorizontal: PILL_CTA_PAD_X,
    borderRadius: PILL_CTA_HEIGHT / 2,
    backgroundColor: PILL_ACCENT,
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    /*
     * A lit top edge instead of a gradient: at 40dp a real gradient bands visibly
     * on Android, and the hairline is what makes the capsule read as a raised
     * token rather than a flat rectangle with round ends.
     */
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.65)',
  },
  ctaCompact: {
    paddingHorizontal: 11,
  },
  pressed: {
    opacity: 0.94,
    transform: [{ scale: 0.97 }],
  },
  text: {
    color: PILL_ACCENT_INK,
    ...PILL_TYPE.cta,
  },
  arrow: {
    marginLeft: 6,
    width: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowGlyph: {
    color: PILL_ACCENT_INK,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 16,
  },
});
