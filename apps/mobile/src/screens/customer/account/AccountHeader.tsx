import React from 'react';
import { View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { ScreenBackChip } from '@/components/Chrome';
import { TabHeader } from '@/components/customer/TabHeader';
import { styles } from './styles';

export interface AccountHeaderProps {
  title: string;
  pillText: string;
}

/**
 * Unified header for the Account screen:
 * - On the bottom-dock `AccountTab` root, matches Orders/Explore/Basket (`TabHeader`
 *   headlineLg + trailing pill, no dead back chip).
 * - When pushed on a stack, keeps the `ScreenBackChip` navigation bar.
 */
export const AccountHeader: React.FC<AccountHeaderProps> = ({ title, pillText }) => {
  const route = useRoute();
  const surface = SURFACE_CREAM;

  const pill = (
    <View
      style={[
        styles.headerPill,
        { backgroundColor: surface.surface2, borderColor: surface.border },
      ]}
    >
      <Text style={[styles.headerPillText, { color: surface.textMuted }]}>{pillText}</Text>
    </View>
  );

  if (route.name === 'AccountTab') {
    return <TabHeader title={title} right={pill} />;
  }

  return (
    <View style={[styles.header, { borderBottomColor: surface.border }]}>
      <ScreenBackChip />
      <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{title}</Text>
      {pill}
    </View>
  );
};
