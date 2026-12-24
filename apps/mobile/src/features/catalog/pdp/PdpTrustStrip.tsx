import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Item = { icon: React.ComponentProps<typeof Ionicons>['name']; label: string };

type Props = {
  rateLabel: string;
  feesLabel: string;
  returnLabel: string;
};

export const PdpTrustStrip: React.FC<Props> = ({ rateLabel, feesLabel, returnLabel }) => {
  const items: Item[] = [
    { icon: 'pricetag-outline', label: rateLabel },
    { icon: 'shield-checkmark-outline', label: feesLabel },
    { icon: 'return-up-back-outline', label: returnLabel },
  ];

  return (
    <View style={styles.trustStrip}>
      {items.map((item) => (
        <View key={item.label} style={styles.trustTile}>
          <Ionicons name={item.icon} size={18} color={WARM.mintInk} />
          <Text style={styles.trustTileLabel} numberOfLines={2}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
};
