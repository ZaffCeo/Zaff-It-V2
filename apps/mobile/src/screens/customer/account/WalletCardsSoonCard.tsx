import React from 'react';
import { Image, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, RADII, SURFACE_LIGHT, brandAlpha } from '@zaff-it/shared/tokens';

type Props = {
  title: string;
  body: string;
  a11yLabel: string;
};

/**
 * The cards teaser on the wallet screen (founder's gold-wallet art).
 *
 * The status pill rides the title line. Trailing it took 55dp of the row's text
 * column, which left the body 147dp and ran the copy to five lines of three words.
 */
export const WalletCardsSoonCard: React.FC<Props> = ({ title, body, a11yLabel }) => (
  <View
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 12,
      padding: 12,
      borderRadius: 16,
      backgroundColor: SURFACE_LIGHT.surface1,
      borderWidth: 1,
      borderColor: brandAlpha(0.45),
    }}
    accessibilityLabel={a11yLabel}
  >
    <Image
      source={require('../../../../assets/wallet-hero.webp')}
      style={{ width: 78, height: 68 }}
      resizeMode="contain"
    />
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            fontSize: 14,
            fontWeight: '900',
            color: SURFACE_LIGHT.textPrimary,
          }}
        >
          {title}
        </Text>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: RADII.full,
            backgroundColor: BRAND_COLORS.goldenYellow,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '900', color: BRAND_COLORS.charcoalBlack }}>
            SOON
          </Text>
        </View>
      </View>
      <Text style={{ fontSize: 12, color: SURFACE_LIGHT.textMuted, marginTop: 2 }}>{body}</Text>
    </View>
  </View>
);
