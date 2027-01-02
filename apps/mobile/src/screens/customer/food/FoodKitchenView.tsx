import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';

import { formatINR } from '@zaff-it/shared/money';

import { Text } from '@/components/LocalizedText';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { FoodPhotoTile } from '@/features/food/FoodPhotoTile';
import {
  kitchenTypeLabelKey,
  listingForStore,
  type KitchenSummary,
} from '@/features/food/kitchens';
import type { FoodDish } from '@/features/food/types';
import type { CartItem } from '@/store/useAppStore';
import type { TranslationDictionary } from '@/i18n';

import { FoodDishCard } from './FoodDishCard';
import { foodStyles as styles } from './foodStyles';
import { FOOD } from './foodTheme';

type DietFilter = 'all' | 'veg' | 'non_veg';

export interface FoodKitchenViewProps {
  t: TranslationDictionary;
  kitchen: KitchenSummary;
  dishes: FoodDish[];
  cartItems: CartItem[];
  initialDiet?: DietFilter;
  onBack: () => void;
  onAddDish: (dish: FoodDish, storeId: string) => void;
  onIncDish: (dish: FoodDish, storeId: string) => void;
  onDecDish: (dish: FoodDish, storeId: string) => void;
  onOpenDish: (dish: FoodDish, storeId: string) => void;
}

/** One kitchen's full menu — the page a kitchen card opens. */
export const FoodKitchenView: React.FC<FoodKitchenViewProps> = ({
  t,
  kitchen,
  dishes,
  cartItems,
  initialDiet = 'all',
  onBack,
  onAddDish,
  onIncDish,
  onDecDish,
  onOpenDish,
}) => {
  const [query, setQuery] = useState('');
  const [diet, setDiet] = useState<DietFilter>(initialDiet);
  const dict = t as unknown as Record<string, string>;
  const storeId = kitchen.store_id;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dishes.filter((dish) => {
      if (diet === 'veg' && dish.dietary !== 'veg') return false;
      if (diet === 'non_veg' && dish.dietary === 'veg') return false;
      if (needle.length === 0) return true;
      return dish.name.toLowerCase().includes(needle);
    });
  }, [dishes, diet, query]);

  const qtyFor = (dish: FoodDish): number => {
    const listing = listingForStore(dish, storeId);
    if (!listing) return 0;
    return (
      cartItems.find(
        (item) => item.productId === listing.product_id && item.storeId === listing.store_id,
      )?.quantity ?? 0
    );
  };

  const metaParts = [
    t.foodKitchenDishes.replace('{count}', String(kitchen.dish_count)),
    t.foodKitchenFrom.replace('{price}', formatINR(kitchen.from_paise)),
  ];
  if (kitchen.prep_time_minutes !== null) {
    metaParts.push(t.foodKitchenPrepMin.replace('{min}', String(kitchen.prep_time_minutes)));
  }

  const chips: Array<{ id: DietFilter; label: string; mark?: 'veg' | 'non_veg' }> = [
    { id: 'all', label: t.dietFilterAll },
    { id: 'veg', label: t.dietFilterVeg, mark: 'veg' },
    { id: 'non_veg', label: t.dietFilterNonVeg, mark: 'non_veg' },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.kitchenBody} keyboardShouldPersistTaps="handled">
        <View style={styles.kitchenHero}>
          <FoodPhotoTile
            uri={kitchen.image_url}
            name={kitchen.store_name}
            style={styles.kitchenHeroPhoto}
            textStyle={styles.kitchenHeroText}
          />
          <View style={styles.heroTopBar}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={t.a11yBack}
              style={styles.backBtn}
            >
              <Ionicons name="arrow-back" size={20} color={FOOD.text} />
            </Pressable>
            <View style={styles.heroBrand}>
              <Ionicons name="infinite" size={16} color={FOOD.gold} />
              <Text style={styles.heroBrandText}>ZAFF-IT FOOD</Text>
            </View>
            <View style={styles.heroSpacer} />
          </View>
        </View>

        <View style={styles.kitchenInfoCard}>
          <View style={styles.kitchenTypePill}>
            <Ionicons name="restaurant-outline" size={12} color={FOOD.gold} />
            <Text style={styles.kitchenTypePillText} numberOfLines={1}>
              {dict[kitchenTypeLabelKey(kitchen.kitchen_type)] ?? ''}
            </Text>
          </View>
          <Text style={styles.kitchenTitle} numberOfLines={2}>
            {kitchen.store_name}
          </Text>
          <Text style={styles.kitchenMetaCenter} numberOfLines={2}>
            {metaParts.join(' · ')}
          </Text>

          <View style={styles.menuSearchBar}>
            <Ionicons name="search" size={16} color={FOOD.gold} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t.foodKitchenMenuSearch}
              placeholderTextColor={FOOD.muted}
              style={styles.menuSearchInput}
              accessibilityLabel={t.foodKitchenMenuSearch}
              returnKeyType="search"
              autoCorrect={false}
            />
            {query.length > 0 && (
              <Pressable
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel={t.searchA11yClear}
                style={styles.searchClear}
              >
                <Ionicons name="close-circle" size={18} color={FOOD.muted} />
              </Pressable>
            )}
          </View>
        </View>

        <View style={styles.chipsRow}>
          {chips.map((chip) => {
            const active = diet === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setDiet(chip.id)}
                accessibilityRole="button"
                accessibilityLabel={chip.label}
                accessibilityState={{ selected: active }}
                hitSlop={{ top: 3, bottom: 3, left: 0, right: 0 }}
                style={[styles.chip, active && styles.chipActive]}
              >
                {chip.mark && <DietMark dietary={chip.mark} size={12} />}
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {visible.map((dish) => {
          const listing = listingForStore(dish, storeId);
          return (
            <FoodDishCard
              key={dish.id}
              t={t}
              dish={dish}
              listing={listing}
              qty={qtyFor(dish)}
              showStore={false}
              onOpen={() => onOpenDish(dish, storeId)}
              onAdd={() => onAddDish(dish, storeId)}
              onInc={() => onIncDish(dish, storeId)}
              onDec={() => onDecDish(dish, storeId)}
            />
          );
        })}

        {visible.length === 0 && <Text style={styles.empty}>{t.foodSearchEmpty}</Text>}

        <Text style={styles.credits}>{t.foodPhotoCredits}</Text>
      </ScrollView>
    </SafeAreaView>
  );
};
