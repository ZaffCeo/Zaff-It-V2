/**
 * TabHeader — one header for a customer tab root.
 *
 * `Chrome.ScreenHeader` is the header for a *pushed* screen: it reserves a 44dp
 * column on both sides so the title stays optically centred when a back arrow
 * appears. On a tab root that column holds nothing, and the three tabs that
 * predate this file each solved the gap differently — Explore drew its own green
 * hero, Orders hand-rolled a title stack, Basket put a "×" in the trailing slot.
 * Measured at 390dp, the three titles sat at 16dp, 24dp and 24dp from the left
 * edge and at 24px, 28px and 24px, so moving between tabs moved the title twice.
 *
 * This is the tab-root header instead: full-width title stack, no back column,
 * one trailing slot. The rules it enforces, because these are the ones that were
 * being broken:
 *
 * - Title is `TYPOGRAPHY.headlineLg` (24/32, display family) in every tab.
 * - Subtitle is `bodySm` muted, one line, directly under it.
 * - Gutter is `SPACING.screenPadding` on both sides, the same as the content.
 * - No dismiss affordance. A tab is not a modal; the dock is how you leave it.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SPACING, SURFACE_CREAM, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export type TabHeaderMode = 'light' | 'dark';

export const TabHeader: React.FC<{
  title: string;
  subtitle?: string;
  mode?: TabHeaderMode;
  /** Trailing action — a compact pill or a count chip, never a close button. */
  right?: React.ReactNode;
}> = ({ title, subtitle, mode = 'light', right }) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_CREAM;
  const dark = mode === 'dark';
  return (
    <View
      style={[
        styles.header,
        {
          borderBottomColor: dark ? surface.border : 'rgba(255, 255, 255, 0.8)',
          backgroundColor: dark ? surface.background : 'rgba(255, 253, 249, 0.9)',
        },
      ]}
    >
      <View style={styles.textCol}>
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          style={[
            TYPOGRAPHY.headlineLg,
            styles.title,
            { color: surface.textPrimary, fontSize: 26, lineHeight: 34, fontWeight: '800' },
          ]}
        >
          {title}
        </Text>
        {subtitle !== undefined ? (
          <Text numberOfLines={1} style={[styles.subtitle, { color: surface.textMuted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right !== undefined ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    boxShadow: '0px 4px 10px rgba(150, 120, 70, 0.10)',
  },
  textCol: { flex: 1, minWidth: 0 },
  title: { letterSpacing: -0.4 },
  subtitle: { ...TYPOGRAPHY.bodySm, marginTop: 2 },
  right: { flexShrink: 0 },
});
