import React from 'react';
import { Pressable } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_FAMILY } from '@zaff-it/shared/tokens';

import { styles } from './styles';

type Props = {
  onPress: () => void;
  a11yLabel: string;
  /**
   * Under 380dp the header cannot hold the back arrow, the title, the subtitle and a
   * worded pill: "Orders & Support" was ellipsised to "Orders & Supp…" because a
   * secondary action was winning the space. The icon keeps the affordance and the
   * accessible name; only the visible word goes.
   */
  narrow: boolean;
};

export const OrdersHelpButton: React.FC<Props> = ({ onPress, a11yLabel, narrow }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={a11yLabel}
    style={[styles.supportTopBtn, narrow && styles.supportTopBtnCompact]}
  >
    <Ionicons name="help-buoy-outline" size={18} color={BRAND_FAMILY.onBrand} />
    {narrow ? null : <Text style={styles.supportTopText}>Help</Text>}
  </Pressable>
);
