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
import { Platform, Pressable, View, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_RADIUS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';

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
    style={({ pressed }) => [
      styles.addressCard,
      CARD_SHADOW,
      {
        backgroundColor: WARM.surface,
        borderColor: hasAddress ? CARD_EDGE_TOKENS.border : BRAND_COLORS.goldenYellow,
        borderRadius: CARD_RADIUS,
        borderWidth: hasAddress ? 1 : 1.5,
        opacity: pressed ? 0.94 : 1,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      },
      Platform.OS === 'web'
        ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
        : null,
    ]}
  >
    <View style={styles.addressIconCircle}>
      <Ionicons name="location" size={19} color={BRAND_COLORS.goldInkDeep} />
    </View>
    <View style={styles.addressTextWrap}>
      <Text style={[styles.addressLabelTitle, { color: surface.textPrimary }]} numberOfLines={1}>
        {hasAddress && label !== null ? label : titleWithoutAddress}
      </Text>
      <Text style={[styles.addressSubText, { color: surface.textMuted }]} numberOfLines={1}>
        {hasAddress && label !== null ? titleWithAddress : hint}
      </Text>
    </View>
    <Text style={[styles.changeLinkText, { color: BRAND_COLORS.goldPressedText }]}>
      {hasAddress ? changeLabel : selectLabel}
    </Text>
  </Pressable>
);
