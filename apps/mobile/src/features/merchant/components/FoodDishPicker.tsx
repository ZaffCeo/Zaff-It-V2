/**
 * The master dish catalogue picker — the seller's whole food workflow in one
 * control (Ask 6).
 *
 * The platform owns the dishes, their photos and their licences; the shop only
 * says *which* dishes it sells and at what price. So this list is the catalogue
 * read (`get_food_menu`), never a free-text field: a shop cannot invent "Paneer
 * 65" with a photo nobody cleared, and every item it does pick arrives with the
 * image and provenance already attached.
 *
 * Selection is a toggle — tap the selected dish again to go back to a plain
 * product — and picking a dish prefills the unit field with the dish's standard
 * serve, because selling "Chai" as "1 piece" is how a shop ends up with a
 * nonsense shelf.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, TextInput } from '@/components/LocalizedText';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

import type { FoodDishOption } from '../hooks/useAddProduct';
import { styles } from './addProductSheetStyles';

type DietFilter = 'all' | 'veg' | 'non_veg';

export interface FoodDishPickerProps {
  dishes: FoodDishOption[];
  selectedDishId: string | null;
  onSelect: (id: string | null) => void;
  disabled?: boolean;
}

export const FoodDishPicker: React.FC<FoodDishPickerProps> = ({
  dishes,
  selectedDishId,
  onSelect,
  disabled = false,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [query, setQuery] = useState('');
  const [diet, setDiet] = useState<DietFilter>('all');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dishes.filter((dish) => {
      if (diet !== 'all' && dish.dietary !== diet) return false;
      return needle === '' || dish.name.toLowerCase().includes(needle);
    });
  }, [dishes, diet, query]);

  const filters: Array<{ id: DietFilter; label: string }> = [
    { id: 'all', label: t.dietFilterAll },
    { id: 'veg', label: t.dietFilterVeg },
    { id: 'non_veg', label: t.dietFilterNonVeg },
  ];

  return (
    <View style={styles.dishTextCol}>
      <Text style={styles.label}>{t.apFoodPick}</Text>
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder={t.apFoodSearch}
        autoCapitalize="none"
        accessibilityLabel={t.apFoodSearch}
      />
      <View style={styles.chipRow}>
        {filters.map((option) => {
          const active = diet === option.id;
          return (
            <TouchableOpacity
              key={option.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setDiet(option.id)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: active, disabled }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {filtered.length === 0 ? (
        <Text style={styles.dishEmpty}>{t.apFoodNone}</Text>
      ) : (
        <ScrollView style={styles.dishList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {filtered.map((dish) => {
            const active = selectedDishId === dish.id;
            return (
              <TouchableOpacity
                key={dish.id}
                style={[styles.dishRow, active && styles.dishRowActive]}
                onPress={() => onSelect(active ? null : dish.id)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={`${t.apFoodPick} ${dish.name}`}
                accessibilityState={{ selected: active, disabled }}
              >
                <Image
                  source={{ uri: dish.image_url }}
                  style={styles.dishThumb}
                  contentFit="cover"
                  recyclingKey={dish.id}
                  cachePolicy="memory-disk"
                  transition={null}
                />
                <View style={styles.dishTextCol}>
                  <Text style={styles.dishName} numberOfLines={1}>
                    {dish.name}
                  </Text>
                  <Text style={styles.dishUnit} numberOfLines={1}>
                    {dish.unit_label}
                  </Text>
                </View>
                <DietMark dietary={dish.dietary} size={16} />
                {active && (
                  <Ionicons name="checkmark-circle" size={20} color={BRAND_COLORS.goldenYellow} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
};
