/**
 * Where the basket goes. One card, always in the same place.
 *
 * It was inline JSX in `CartCheckoutScreen`, which is a 950-line file with a
 * budget it must not grow past: an address is a small, self-contained thing to
 * show, and the screen was carrying its markup. The colours of the two states are
 * the point of it — green when an address is chosen, gold when the customer still
 * has to pick one — so they live here rather than in the caller.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { styles } from './styles';

export interface AddressCardProps {
  hasAddress: boolean;
  label: string | null;
  titleWithAddress: string;
  titleWithoutAddress: string;
  hint: string;
  changeLabel: string;
  selectLabel: string;
  a11yLabel: string;
  onPress: () => void;
  surface: typeof SURFACE_CREAM;
}

export const AddressCard: React.FC<AddressCardProps> = ({
  hasAddress,
  label,
  titleWithAddress,
  titleWithoutAddress,
  hint,
  changeLabel,
  selectLabel,
  a11yLabel,
  onPress,
  surface,
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={a11yLabel}
    style={[
      styles.addressCard,
      {
        backgroundColor: surface.surface1,
        borderColor: hasAddress ? BRAND_COLORS.electricGreen : BRAND_COLORS.goldenYellow,
      },
    ]}
  >
    <View style={styles.addressIconCircle}>
      <Ionicons name="location" size={20} color={BRAND_COLORS.charcoalBlack} />
    </View>
    <View style={styles.addressTextWrap}>
      <Text style={[styles.addressLabelTitle, { color: surface.textPrimary }]}>
        {hasAddress ? titleWithAddress : titleWithoutAddress}
      </Text>
      <Text style={[styles.addressSubText, { color: surface.textMuted }]} numberOfLines={2}>
        {hasAddress && label !== null ? label : hint}
      </Text>
    </View>
    <Text style={styles.changeLinkText}>{hasAddress ? changeLabel : selectLabel}</Text>
  </Pressable>
);
