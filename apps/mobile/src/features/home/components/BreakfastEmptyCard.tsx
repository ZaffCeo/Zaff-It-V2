/**
 * What the breakfast rail shows when it has nothing to show.
 *
 * ── THE BUG THIS FIXES ─────────────────────────────────────────────────────
 * The rail rendered as `{breakfastProducts.length > 0 ? <Rail/> : null}` — so on
 * an empty catalogue the row **vanished**, which is precisely the mistake the
 * comment above that line claims not to make ("the row never disappears").
 *
 * A missing row is not a neutral absence. The customer sees a gap where milk and
 * bread were, cannot tell whether the shop is out, the app is broken, or the row
 * moved, and the honest answer — "we do not stock this yet" — is the one thing the
 * screen refuses to say. And it hides the useful fact: the *fastest* way to get
 * the item on the shelf is for the customer to ask for it.
 *
 * So the row keeps its place, keeps its name, and carries one card: what we do not
 * have yet, and the door to asking for it.
 *
 * ── WHY THE CARD LOOKS LIKE A CARD AND NOT AN ERROR ────────────────────────
 * Empty is a normal state for a catalogue that is still being filled in (see
 * migration 098 — real products arrive through the intake queue, one shelf at a
 * time). It is not a failure, so it is not styled as one: cream surface, the same
 * radius and shadow step as a product tile, and the gold accent that means "this
 * is a thing you can do".
 */
import React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW } from '@zaff-it/shared/warm';

export interface BreakfastEmptyCardProps {
  title: string;
  /** One line: why the shelf is empty, in the customer's language. */
  body: string;
  /** The button that opens Request-It. */
  cta: string;
  onPressCta: () => void;
}

export const BreakfastEmptyCard: React.FC<BreakfastEmptyCardProps> = ({
  title,
  body,
  cta,
  onPressCta,
}) => (
  <View style={styles.wrap}>
    <View style={styles.headerRow}>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
    </View>

    <View style={styles.card}>
      <View style={styles.iconDisc}>
        <Ionicons name="sunny-outline" size={18} color={BRAND_COLORS.goldInkDeep} />
      </View>

      <View style={styles.copyCol}>
        {/* Two lines, and the copy is written to fit two lines at 390dp. It used to wrap
            to four beside the CTA, which made the *empty* state the tallest object on
            the first screen — the row should say "not yet", not take the fold. */}
        <Text style={styles.body} numberOfLines={2}>
          {body}
        </Text>
      </View>

      <Pressable
        onPress={onPressCta}
        accessibilityRole="button"
        accessibilityLabel={cta}
        style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
      >
        <Text style={styles.ctaText}>{cta}</Text>
        <Ionicons name="arrow-forward" size={13} color={BRAND_FAMILY.onBrand} />
      </Pressable>
    </View>
  </View>
);

const styles = StyleSheet.create({
  /*
   * The heading is part of the card, not a line floating 14pt above it.
   *
   * On the rendered screen the name sat over a large gap and then an unrelated-looking
   * white box — it read as a section whose products failed to load. Inside the card the
   * same words read as one object: "we do not have this shelf yet, and here is the
   * door". The card also loses half its padding: an empty state should be the smallest
   * thing on the screen, not the tallest.
   */
  wrap: { paddingTop: SPACING.xs },
  headerRow: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 6,
  },
  title: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.1,
    color: SURFACE_CREAM.textPrimary,
  },
  card: {
    marginHorizontal: SPACING.screenPadding,
    padding: SPACING.sm,
    paddingLeft: 10,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    backgroundColor: SURFACE_CREAM.surface1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGETS.chipMinHeight,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  iconDisc: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
  },
  copyCol: { flex: 1 },
  body: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_CREAM.textSecondary,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    minHeight: TOUCH_TARGETS.chipMinHeight,
  },
  ctaPressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
  ctaText: {
    ...TYPOGRAPHY.labelMd,
    color: BRAND_FAMILY.onBrand,
  },
});
