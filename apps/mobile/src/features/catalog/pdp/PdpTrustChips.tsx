/**
 * Three short claims, and only three kinds of claim are allowed here: something
 * the database says (`100% Veg` comes from `products.is_veg`), something the
 * platform's own policy says (returns), and something the platform does to every
 * order (quality check). No "2-Day Shelf Life" — there is no shelf-life column,
 * and a freshness number invented on the client is the kind of copy this page
 * has spent three rounds deleting.
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

export type TrustChip = { icon: React.ComponentProps<typeof Ionicons>['name']; label: string };

export const PdpTrustChips: React.FC<{ items: readonly TrustChip[] }> = ({ items }) => (
  <View
    style={[styles.chipRow, { paddingHorizontal: SPACING.screenPadding, marginTop: SPACING.xl }]}
  >
    {items.map((item) => (
      <View key={item.label} style={styles.chip}>
        <Ionicons name={item.icon} size={12} color={WARM.cta} />
        <Text style={styles.chipText}>{item.label}</Text>
      </View>
    ))}
  </View>
);
