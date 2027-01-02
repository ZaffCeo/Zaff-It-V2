import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import type { FoodKitchenType } from '@/features/food/types';
import { useAppStore } from '@/store/useAppStore';

import { foodStyles as styles } from './foodStyles';
import { FOOD } from './foodTheme';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;

/** Zaff-It Partner — the onboarding page for new restaurants and kitchens. */
export const FoodPartnerScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const language = useAppStore((s) => s.language);
  const zone = useAppStore((s) => s.zone);
  const t = getTranslation(language);
  const [selected, setSelected] = useState<FoodKitchenType>('restaurant');

  const types: Array<{
    id: FoodKitchenType;
    icon: keyof typeof Ionicons.glyphMap;
    name: string;
    sub: string;
  }> = [
    {
      id: 'restaurant',
      icon: 'storefront-outline',
      name: t.foodKitchenTypeRestaurant,
      sub: t.foodPartnerTypeRestaurantSub,
    },
    {
      id: 'cloud_kitchen',
      icon: 'cloud-outline',
      name: t.foodKitchenTypeCloud,
      sub: t.foodPartnerTypeCloudSub,
    },
    {
      id: 'home_kitchen',
      icon: 'home-outline',
      name: t.foodKitchenTypeHome,
      sub: t.foodPartnerTypeHomeSub,
    },
  ];

  const steps: Array<{ title: string; sub: string }> = [
    { title: t.foodPartnerStep1Title, sub: t.foodPartnerStep1Sub },
    { title: t.foodPartnerStep2Title, sub: t.foodPartnerStep2Sub },
    { title: t.foodPartnerStep3Title, sub: t.foodPartnerStep3Sub },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.partnerScroll}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              if (navigation.canGoBack()) navigation.goBack();
              else navigation.navigate('CustomerTabs');
            }}
            accessibilityRole="button"
            accessibilityLabel={t.a11yBack}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={20} color={FOOD.text} />
          </Pressable>
          <View style={styles.brandBlock}>
            <Text style={styles.brandTitle} numberOfLines={1}>
              ZAFF-IT PARTNER
            </Text>
            <View style={styles.partnerLocation}>
              <Ionicons name="location" size={11} color={FOOD.gold} />
              <Text style={styles.partnerLocationText} numberOfLines={1}>
                {zone.city}
              </Text>
            </View>
          </View>
        </View>

        <LinearGradient colors={[FOOD.goldWashStrong, FOOD.surface]} style={styles.partnerHero}>
          <View style={styles.bannerPill}>
            <Ionicons name="storefront-outline" size={12} color={FOOD.gold} />
            <Text style={styles.bannerPillText}>{t.foodPartnerPill}</Text>
          </View>
          <Text style={styles.partnerHeroTitle}>
            {t.foodPartnerBannerTitle.replace('{city}', zone.city)}
          </Text>
          <Text style={styles.partnerHeroSub}>{t.foodPartnerBannerSub}</Text>
        </LinearGradient>

        <Text style={styles.partnerSectionLabel}>{t.foodPartnerTypeHeading}</Text>
        <View style={styles.partnerTypeRow}>
          {types.map((type) => {
            const active = selected === type.id;
            return (
              <Pressable
                key={type.id}
                onPress={() => setSelected(type.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${type.name}, ${type.sub}`}
                style={[styles.partnerTypeCard, active && styles.partnerTypeCardActive]}
              >
                {active && (
                  <View style={styles.partnerCheck}>
                    <Ionicons name="checkmark" size={12} color={FOOD.onGold} />
                  </View>
                )}
                <Ionicons name={type.icon} size={28} color={active ? FOOD.gold : FOOD.sub} />
                <Text style={styles.partnerTypeName}>{type.name}</Text>
                <Text style={styles.partnerTypeSub}>{type.sub}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.partnerStepsCard}>
          <Text style={styles.partnerStepTitle}>{t.foodPartnerStepsTitle}</Text>
          {steps.map((step, index) => (
            <View key={step.title} style={styles.partnerStepRow}>
              <View style={styles.partnerStepNum}>
                <Text style={styles.partnerStepNumText}>{index + 1}</Text>
              </View>
              <View style={styles.partnerStepBody}>
                <Text style={styles.partnerStepTitle}>{step.title}</Text>
                <Text style={styles.partnerStepSub}>{step.sub}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.partnerCharges}>
          <Ionicons name="checkmark-circle" size={16} color={FOOD.success} />
          <Text style={styles.partnerChargesText}>{t.foodPartnerCharges}</Text>
        </View>

        <Pressable
          onPress={() => navigation.navigate('MerchantRegister')}
          accessibilityRole="button"
          accessibilityLabel={t.foodPartnerCta}
          style={styles.partnerCta}
        >
          <Text style={styles.partnerCtaText}>{t.foodPartnerCta}</Text>
          <Ionicons name="arrow-forward" size={18} color={FOOD.onGold} />
        </Pressable>

        <Text style={styles.partnerTerms}>{t.foodPartnerTerms}</Text>
      </ScrollView>
    </SafeAreaView>
  );
};
