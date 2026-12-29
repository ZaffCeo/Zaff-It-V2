/**
 * The four Zaff apps, one row, at the top of Home.
 *
 * Grocery is where this screen already is (so it reads as the selected pill);
 * the other three are separate stacks, and tapping a pill goes straight to their
 * screen instead of scrolling past a card. This is the "one app, four doors"
 * framing: a customer does not need to know the food menu is a route called
 * `Food`, they need a word at the top they can tap.
 */
import React from 'react';
import { Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import type { CustomerStackParamList } from '@/navigation/types';

import { styles } from './appSwitcherStyles';

export interface AppSwitcherProps {
  navigation: NativeStackNavigationProp<CustomerStackParamList>;
}

export const AppSwitcher: React.FC<AppSwitcherProps> = ({ navigation }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);

  const apps = [
    { key: 'grocery', label: t.appGrocery, icon: 'basket', route: null },
    { key: 'food', label: t.appFood, icon: 'fast-food', route: 'Food' },
    { key: 'services', label: t.appServices, icon: 'construct', route: 'Services' },
    { key: 'reuse', label: t.appReuse, icon: 'repeat', route: 'ReUse' },
  ] as const;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {apps.map((app) => {
        const active = app.route === null;
        return (
          <Pressable
            key={app.key}
            onPress={() => {
              if (app.route) navigation.navigate(app.route);
            }}
            style={({ pressed }) => [
              styles.pill,
              active && styles.pillActive,
              pressed && styles.pillPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={app.label}
            accessibilityState={{ selected: active }}
            hitSlop={8}
          >
            <Ionicons
              name={app.icon}
              size={14}
              color={active ? BRAND_COLORS.charcoalBlack : BRAND_COLORS.goldenYellowPressed}
            />
            <Text style={[styles.label, active && styles.labelActive]}>{app.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
};
