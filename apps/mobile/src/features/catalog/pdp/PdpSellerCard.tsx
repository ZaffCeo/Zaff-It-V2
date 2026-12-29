import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  storeName: string;
  etaLabel: string;
  verifiedLabel: string;
  compareLabel: string | null;
  onComparePress?: () => void;
  /** FSSAI licence line for food sellers; null/absent prints nothing. */
  foodSafetyLabel?: string | null;
};

export const PdpSellerCard: React.FC<Props> = ({
  storeName,
  etaLabel,
  verifiedLabel,
  compareLabel,
  onComparePress,
  foodSafetyLabel,
}) => (
  <View style={styles.sellerCard}>
    <View style={styles.sellerIconBox}>
      <Ionicons name="storefront-outline" size={20} color={WARM.ink} />
    </View>
    <View style={styles.sellerBody}>
      <Text style={styles.sellerName} numberOfLines={1}>
        {storeName}
      </Text>
      <View style={styles.sellerMetaRow}>
        <View style={styles.sellerEtaPill}>
          <Text style={styles.sellerEtaText}>{etaLabel}</Text>
        </View>
        <Text style={styles.sellerVerifiedText} numberOfLines={1}>
          {verifiedLabel}
        </Text>
      </View>
      {foodSafetyLabel ? (
        <View style={styles.sellerMetaRow}>
          <Ionicons name="shield-checkmark-outline" size={12} color={WARM.muted} />
          <Text style={styles.sellerFoodSafetyText} numberOfLines={1}>
            {foodSafetyLabel}
          </Text>
        </View>
      ) : null}
    </View>
    {compareLabel && onComparePress ? (
      <Pressable
        onPress={onComparePress}
        hitSlop={TOUCH_TARGETS.hitSlopDefault}
        accessibilityRole="button"
        accessibilityLabel={compareLabel}
        style={{ paddingVertical: 6 }}
      >
        <Text style={styles.sellerCompareText}>{compareLabel} →</Text>
      </Pressable>
    ) : null}
  </View>
);
