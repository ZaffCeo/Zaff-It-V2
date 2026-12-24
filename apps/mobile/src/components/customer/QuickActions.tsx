/**
 * QuickActions — the 2×2 grid that fills an empty tab with the four things a
 * customer can still do there.
 *
 * The Orders and Basket tabs used to answer "nothing here yet" with a single
 * centred card and roughly 600dp of empty cream below it. A centred message is
 * the right shape when there is one way forward; these tabs have three or four,
 * and burying them in the dock ("go to Home, then find it") is what made an
 * empty tab feel like a dead end.
 *
 * Layout rules, so the tiles stay identical across tabs:
 * - two columns, `SPACING.md` gap, tile min-height 84dp (icon 20 + two label
 *   lines + padding) — tall enough for a two-word label in Marwari;
 * - icon plate 40dp, brand tint, `RADII.md`; label `labelLg` at 2 lines;
 * - the whole tile is one pressable, with the label as its accessible name.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  brandAlpha,
  BRAND_FAMILY,
  CARD,
  RADII,
  RADIUS_ROLE,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export type QuickAction = {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
};

export const QuickActions: React.FC<{ actions: QuickAction[] }> = ({ actions }) => {
  if (actions.length === 0) return null;
  return (
    <View style={styles.grid}>
      {actions.map((action) => (
        <Pressable
          key={action.key}
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={({ pressed }) => [
            styles.tile,
            { borderColor: SURFACE_CREAM.border, backgroundColor: SURFACE_CREAM.surface1 },
            pressed && styles.tilePressed,
          ]}
        >
          <View style={styles.plate}>
            <Ionicons name={action.icon} size={20} color={BRAND_FAMILY.brandInk} />
          </View>
          <Text numberOfLines={2} style={[styles.label, { color: SURFACE_CREAM.textPrimary }]}>
            {action.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  tile: {
    /* Fixed half-width, no growth: with three actions the odd one out must stay
     * half-width and left-aligned, not stretch into a banner of its own. */
    width: '48%',
    flexGrow: 0,
    minHeight: 88,
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS_ROLE.card,
    borderWidth: StyleSheet.hairlineWidth,
    ...CARD.flat.layers.ambient,
  },
  tilePressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  plate: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brandAlpha(0.1),
  },
  label: { ...TYPOGRAPHY.labelLg, lineHeight: 18 },
});
