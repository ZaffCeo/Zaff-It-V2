/**
 * The three promises under the product, as drawn: an ETA, the quality check, and
 * the one-cart rule.
 *
 * Icons and text, no card, no border — the design uses this strip as the page's
 * full stop before the sticky bar, and boxing it would make a fourth card in a
 * column that already has three.
 *
 * The ETA is *ours*, not the design's: the drawing says "15–20 Min Express", but a
 * delivery estimate is a promise about a specific shop's stock and riders, so the
 * caller passes this store's own label. Copying the number off a mock-up would put
 * a claim on screen that no rider agreed to.
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Item = { icon: React.ComponentProps<typeof Ionicons>['name']; label: string };

type Props = {
  etaLabel: string;
  qualityLabel: string;
  cartLabel: string;
};

export const PdpTrustStrip: React.FC<Props> = ({ etaLabel, qualityLabel, cartLabel }) => {
  const items: Item[] = [
    { icon: 'time-outline', label: etaLabel },
    { icon: 'shield-checkmark-outline', label: qualityLabel },
    { icon: 'cart-outline', label: cartLabel },
  ];

  return (
    <View style={styles.trustStrip}>
      {items.map((item, index) => (
        <React.Fragment key={item.label}>
          {index > 0 ? <View style={styles.trustDivider} /> : null}
          <View style={styles.trustItem}>
            <Ionicons name={item.icon} size={18} color={WARM.leaf} />
            <Text style={styles.trustLabel} numberOfLines={2}>
              {item.label}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
};
