import React from 'react';
import { Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { TranslationDictionary } from '@/i18n';
import { Text } from '@/components/LocalizedText';

import { foodStyles as styles } from './foodStyles';
import { FOOD } from './foodTheme';

export interface FoodPartnerBannerProps {
  t: TranslationDictionary;
  city: string;
  onPress: () => void;
}

/** Welcome banner for new restaurants and kitchens — opens partner onboarding. */
export const FoodPartnerBanner: React.FC<FoodPartnerBannerProps> = ({ t, city, onPress }) => {
  const title = t.foodPartnerBannerTitle.replace('{city}', city);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={styles.bannerWrap}
    >
      <LinearGradient colors={[FOOD.goldWashStrong, FOOD.surface]} style={styles.bannerBody}>
        <View style={styles.bannerPill}>
          <Ionicons name="storefront-outline" size={12} color={FOOD.gold} />
          <Text style={styles.bannerPillText}>{t.foodPartnerPill}</Text>
        </View>
        <Text style={styles.bannerTitle}>{title}</Text>
        <Text style={styles.bannerSub}>{t.foodPartnerBannerSub}</Text>
        <View style={styles.bannerCta}>
          <Text style={styles.bannerCtaText}>{t.foodPartnerCta}</Text>
          <Ionicons name="arrow-forward" size={16} color={FOOD.onGold} />
        </View>
      </LinearGradient>
    </Pressable>
  );
};
