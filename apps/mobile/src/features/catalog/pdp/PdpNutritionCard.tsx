/**
 * The nutrition card: four cells and the pack's own basis line.
 *
 * Two decisions worth keeping:
 *
 *   - it is a *summary*, and it says so. The grid shows the first four rows the pack
 *     printed; if the table is longer, the footnote states how many rows were left
 *     behind rather than pretending four is the whole table. A page that silently
 *     shows "Energy 352 kcal, Protein 12 g, Fat 4 g" next to a pack that also lists
 *     sugars reads as if there were no sugars.
 *   - it never renders without a pack. No table, no card, no placeholder — an empty
 *     grid with "—" in every cell is a nutrition label for a product nobody read.
 */
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SPACING } from '@zaff-it/shared/tokens';
import { styles } from './pdpStyles';

type Props = {
  title: string;
  /** `'{n} more rows on the pack'` — the note under the grid. */
  moreLabel: string;
  /** The line under the title: "Values as printed on the pack". */
  note: string;
  basis: string;
  cells: ReadonlyArray<{ label: string; value: string }>;
  more: number;
};

export const PdpNutritionCard: React.FC<Props> = ({
  title,
  moreLabel,
  note,
  basis,
  cells,
  more,
}) => {
  if (cells.length === 0) return null;
  return (
    <View style={[styles.card, { marginTop: SPACING.xl }]}>
      <View style={styles.nutriHead}>
        <Text style={styles.cardTitle}>{title}</Text>
        {basis ? (
          <Text style={styles.nutriBasis} numberOfLines={1}>
            {basis}
          </Text>
        ) : null}
      </View>
      <View style={styles.nutriGrid}>
        {cells.map((cell) => (
          <View key={cell.label} style={styles.nutriCell}>
            <Text style={styles.nutriLabel} numberOfLines={2}>
              {cell.label}
            </Text>
            <Text style={styles.nutriValue} numberOfLines={1}>
              {cell.value}
            </Text>
          </View>
        ))}
      </View>
      <Text style={styles.nutriNote}>
        {note}
        {more > 0 ? ` · ${moreLabel.replace('{n}', String(more))}` : ''}
      </Text>
    </View>
  );
};
