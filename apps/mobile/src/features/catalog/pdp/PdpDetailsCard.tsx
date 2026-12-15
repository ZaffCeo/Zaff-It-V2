/**
 * One white card: a short, human paragraph and — when expanded — the facts we
 * actually hold (`brand`, `pack`, `category`, veg mark).
 *
 * The paragraph's second half used to be the checkout's error string copied into
 * a customer-facing panel ("If stock runs short at checkout, the order stops and
 * tells you how many are left"). True, and written for a support engineer. It is
 * gone; what remains is what a shopper wants to know before buying food.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

export type DetailRow = { label: string; value: string };

type Props = {
  title: string;
  description: string | null;
  rows: readonly DetailRow[];
  open: boolean;
  onToggle: () => void;
  toggleLabel: string;
};

export const PdpDetailsCard: React.FC<Props> = ({
  title,
  description,
  rows,
  open,
  onToggle,
  toggleLabel,
}) => (
  <View style={[styles.card, { marginTop: SPACING.xl }]}>
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={toggleLabel}
      accessibilityState={{ expanded: open }}
      style={styles.cardHead}
    >
      <Text style={styles.cardTitle}>{title}</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={WARM.muted} />
    </Pressable>
    {description ? (
      <Text style={styles.cardBody} numberOfLines={open ? undefined : 2}>
        {description}
      </Text>
    ) : null}
    {open
      ? rows.map((row) => (
          <View key={row.label} style={styles.detailRow}>
            <Text style={styles.detailLabel}>{row.label}</Text>
            <Text style={styles.detailValue}>{row.value}</Text>
          </View>
        ))
      : null}
  </View>
);
