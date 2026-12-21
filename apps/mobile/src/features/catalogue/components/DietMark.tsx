/**
 * The green square and the brown triangle.
 *
 * On Indian packaged food these two marks are not a feature, they are a claim the
 * law expects on the pack (Legal Metrology (Packaged Commodities) Rules) and the
 * one thing a customer checks before buying without reading a label. Two shapes
 * and two colours, one meaning each: a filled circle inside a green square is
 * vegetarian; a filled triangle inside a brown square is not — and egg counts as
 * not, which is why the database keeps `egg` separate from `non_veg` but this
 * component draws it brown.
 *
 * The two colours are tokens (`DIET_MARK_COLORS`), not brand greens: this mark is
 * a convention, and a themed green would be a different mark.
 *
 * ── WHY IT IS DRAWN, NOT AN IMAGE ───────────────────────────────────────────
 * A PNG would need three densities per colour and would go blurry in a 14dp
 * corner. Four Views (two squares, two inner shapes) are exact at any size, cost
 * nothing to download, and cannot drift from the palette.
 *
 * ── WHY IT RENDERS NOTHING WHEN UNKNOWN ─────────────────────────────────────
 * `dietary` is nullable on purpose: most of the catalogue has never been checked,
 * and a guess here is worse than a blank. NULL renders `null` — no square, no
 * triangle, no "maybe" icon — and the search filter leaves those rows out of both
 * sides. The empty state is the honest one.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { DIET_MARK_COLORS } from '@zaff-it/shared/tokens';
import { isBrown, type SearchDiet } from '@/features/catalogue/diet';

export type DietMarkProps = {
  dietary: SearchDiet | null;
  /** Outer square, in dp. The inner shape scales with it. */
  size?: number;
  style?: StyleProp<ViewStyle>;
};

export const DietMark: React.FC<DietMarkProps> = ({ dietary, size = 14, style }) => {
  const t = getTranslation(useAppStore((st) => st.language));
  if (dietary === null) return null;

  const brown = isBrown(dietary);
  const color = brown ? DIET_MARK_COLORS.nonVeg : DIET_MARK_COLORS.veg;
  const borderWidth = Math.max(1, Math.round(size / 10));

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderWidth,
          borderColor: color,
          borderRadius: Math.max(2, Math.round(size / 7)),
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'transparent',
        },
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel={brown ? t.dietMarkNonVeg : t.dietMarkVeg}
    >
      {brown ? (
        /* The triangle: three sides, flat base, pointing up. */
        <View
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: size * 0.26,
            borderRightWidth: size * 0.26,
            borderBottomWidth: size * 0.44,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderBottomColor: color,
            marginTop: size * 0.08,
          }}
        />
      ) : (
        <View
          style={{
            width: size * 0.46,
            height: size * 0.46,
            borderRadius: size,
            backgroundColor: color,
          }}
        />
      )}
    </View>
  );
};

/** Used where the mark needs a word beside it — the filter chips. */
export const DietMarkLabel: React.FC<{ dietary: SearchDiet; label: string; size?: number }> = ({
  dietary,
  label,
  size = 12,
}) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    <DietMark dietary={dietary} size={size} />
    <Text>{label}</Text>
  </View>
);
