/**
 * The two "side door" entries at the top of the Duty tab: Zaffy chat and the
 * laundry board. Both are optional — the Duty screen renders this only when
 * the navigator wired the callbacks, which is how the entries stay out of
 * builds whose navigation does not know the routes.
 *
 * Extracted from RiderTasksScreen when the laundry entry arrived: the screen
 * is at its line budget, and two near-identical entry rows are one component
 * pretending to be two blocks of JSX. Labels read the dictionary here so the
 * Duty screen passes callbacks only — an 8-line prop list in a budgeted file
 * is how budgets die.
 */
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export interface RiderQuickEntriesProps {
  onOpenZaffy?: () => void;
  onOpenLaundry?: () => void;
}

export const RiderQuickEntries = ({ onOpenZaffy, onOpenLaundry }: RiderQuickEntriesProps) => {
  const t = getTranslation(useAppStore((s) => s.language));
  if (!onOpenZaffy && !onOpenLaundry) return null;
  return (
    <View style={styles.row}>
      {onOpenZaffy ? (
        <TouchableOpacity
          style={styles.entry}
          onPress={onOpenZaffy}
          accessibilityRole="button"
          accessibilityLabel={t.rzEntryA11y}
        >
          <Ionicons name="sparkles-outline" size={16} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.entryText}>{t.rzEntryLabel}</Text>
        </TouchableOpacity>
      ) : null}
      {onOpenLaundry ? (
        <TouchableOpacity
          style={styles.entry}
          onPress={onOpenLaundry}
          accessibilityRole="button"
          accessibilityLabel={t.rlnEntryA11y}
        >
          <Ionicons name="water-outline" size={16} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.entryText}>{t.rlnEntryLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface1,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  entryText: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.goldSoftStrong },
});
