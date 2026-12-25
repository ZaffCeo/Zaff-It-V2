import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { SPACING, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  title: string;
  moreLabel: string;
  note: string;
  basis: string;
  cells: ReadonlyArray<{ label: string; value: string }>;
  more: number;
  open?: boolean;
  onToggle?: () => void;
  toggleLabel?: string;
};

export const PdpNutritionCard: React.FC<Props> = ({
  title,
  moreLabel,
  note,
  basis,
  cells,
  more,
  open = true,
  onToggle,
  toggleLabel,
}) => {
  if (cells.length === 0) return null;
  const header = (
    <View style={styles.nutriHead}>
      <Text style={styles.cardTitle}>{title}</Text>
      {onToggle ? (
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={WARM.muted} />
      ) : null}
    </View>
  );

  return (
    <View style={[styles.card, { marginTop: SPACING.md }]}>
      {onToggle ? (
        <Pressable
          onPress={onToggle}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          accessibilityRole="button"
          accessibilityLabel={toggleLabel ?? title}
          accessibilityState={{ expanded: open }}
          style={styles.cardHead}
        >
          <Text style={styles.cardTitle}>{title}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={WARM.muted} />
        </Pressable>
      ) : (
        header
      )}

      {open ? (
        <>
          {basis ? (
            <Text style={styles.nutriBasis} numberOfLines={1}>
              {basis}
            </Text>
          ) : null}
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
        </>
      ) : null}
    </View>
  );
};
