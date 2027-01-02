import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';

import { BRAND_COLORS, SPACING } from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import { Text } from '@/components/LocalizedText';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { FoodPhotoTile } from '@/features/food/FoodPhotoTile';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import {
  kitchenTypeLabelKey,
  listingForStore,
  type KitchenSummary,
} from '@/features/food/kitchens';
import { MEAL_TITLE_KEYS, type MealSection } from '@/features/food/mealSections';
import type { FoodDish, FoodMeal } from '@/features/food/types';
import type { ComboView } from '@/features/food/comboRail';
import type { CartItem } from '@/store/useAppStore';
import type { TranslationDictionary } from '@/i18n';

import { FoodDishCard } from './FoodDishCard';
import { FoodPartnerBanner } from './FoodPartnerBanner';
import { foodStyles as styles } from './foodStyles';
import { FOOD } from './foodTheme';

export interface KitchenMarks {
  veg: boolean;
  nonVeg: boolean;
}

export interface FoodHomeViewProps {
  t: TranslationDictionary;
  city: string;
  loading: boolean;
  hasError: boolean;
  onRetry: () => void;
  onBack: () => void;
  query: string;
  onQueryChange: (value: string) => void;
  vegOnly: boolean;
  onVegOnlyChange: (value: boolean) => void;
  meals: FoodMeal[];
  meal: FoodMeal | null;
  onMeal: (meal: FoodMeal | null) => void;
  mealPhotos: Partial<Record<FoodMeal, string>>;
  kitchens: KitchenSummary[];
  kitchenMarks: Record<string, KitchenMarks>;
  combos: ComboView[];
  sections: MealSection[];
  unstocked: FoodDish[];
  cartItems: CartItem[];
  zaffyEnabled: boolean;
  onAskZaffy: (query: string) => void;
  onOpenPartner: () => void;
  onOpenKitchen: (storeId: string) => void;
  onOpenDish: (dish: FoodDish, storeId: string | null) => void;
  onAddDish: (dish: FoodDish, storeId: string | null) => void;
  onIncDish: (dish: FoodDish, storeId: string | null) => void;
  onDecDish: (dish: FoodDish, storeId: string | null) => void;
  onAddCombo: (view: ComboView) => void;
  emptyLabel: string;
}

export const FoodHomeView: React.FC<FoodHomeViewProps> = ({
  t,
  city,
  loading,
  hasError,
  onRetry,
  onBack,
  query,
  onQueryChange,
  vegOnly,
  onVegOnlyChange,
  meals,
  meal,
  onMeal,
  mealPhotos,
  kitchens,
  kitchenMarks,
  combos,
  sections,
  unstocked,
  cartItems,
  zaffyEnabled,
  onAskZaffy,
  onOpenPartner,
  onOpenKitchen,
  onOpenDish,
  onAddDish,
  onIncDish,
  onDecDish,
  onAddCombo,
  emptyLabel,
}) => {
  const [zaffyQuery, setZaffyQuery] = useState('');
  const dict = t as unknown as Record<string, string>;

  const qtyFor = (dish: FoodDish, storeId: string | null): number => {
    const listing = listingForStore(dish, storeId);
    if (!listing) return 0;
    return (
      cartItems.find(
        (item) => item.productId === listing.product_id && item.storeId === listing.store_id,
      )?.quantity ?? 0
    );
  };

  const hasContent = sections.length > 0 || unstocked.length > 0 || kitchens.length > 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={onRetry} tintColor={FOOD.gold} />
        }
      >
        <View style={styles.headerRow}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={t.a11yBack}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={20} color={FOOD.text} />
          </Pressable>
          <View style={styles.brandBlock}>
            <Text style={styles.brandTitle} numberOfLines={1}>
              ZAFF-IT FOOD
            </Text>
            <Text style={styles.brandSub} numberOfLines={1}>
              {t.foodBrandSub}
            </Text>
          </View>
          <View style={styles.locationPill}>
            <Ionicons name="location" size={12} color={FOOD.gold} />
            <Text style={styles.locationText} numberOfLines={1}>
              {city}
            </Text>
          </View>
          {zaffyEnabled && (
            <Pressable
              onPress={() => onAskZaffy('')}
              accessibilityRole="button"
              accessibilityLabel={t.askZaffyTitle}
              style={styles.avatarBtn}
            >
              <ZaffyMark size={18} color={FOOD.gold} />
            </Pressable>
          )}
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={FOOD.gold} />
          <TextInput
            value={query}
            onChangeText={onQueryChange}
            placeholder={t.foodSearchPlaceholder}
            placeholderTextColor={FOOD.muted}
            style={styles.searchInput}
            accessibilityLabel={t.foodSearchPlaceholder}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <Pressable
              onPress={() => onQueryChange('')}
              accessibilityRole="button"
              accessibilityLabel={t.searchA11yClear}
              style={styles.searchClear}
            >
              <Ionicons name="close-circle" size={18} color={FOOD.muted} />
            </Pressable>
          )}
        </View>

        {zaffyEnabled && (
          <View style={styles.zaffyBar}>
            <ZaffyMark size={16} color={FOOD.gold} />
            <TextInput
              value={zaffyQuery}
              onChangeText={setZaffyQuery}
              placeholder={t.foodZaffyPlaceholder}
              placeholderTextColor={FOOD.muted}
              style={styles.zaffyInput}
              accessibilityLabel={t.foodZaffyPlaceholder}
              returnKeyType="send"
              onSubmitEditing={() => {
                const q = zaffyQuery.trim();
                setZaffyQuery('');
                onAskZaffy(q);
              }}
            />
            <Pressable
              onPress={() => {
                const q = zaffyQuery.trim();
                setZaffyQuery('');
                onAskZaffy(q);
              }}
              accessibilityRole="button"
              accessibilityLabel={t.zaffyChatSendA11y}
              style={styles.zaffySend}
            >
              <Ionicons name="arrow-up" size={18} color={FOOD.onGold} />
            </Pressable>
          </View>
        )}

        {hasError && (
          <ErrorRetryBanner
            message={t.errorGeneric}
            retryLabel={t.retryBtn}
            onRetry={onRetry}
            mode="dark"
          />
        )}
        {loading && <LoadingSkeleton mode="dark" />}

        {meals.length > 0 && (
          <View style={styles.dietRow}>
            <Text style={[styles.sectionTitle, styles.dietTitle]}>{t.foodWhatOnMind}</Text>
            <View style={styles.vegPill}>
              <DietMark dietary="veg" size={12} />
              <Text style={styles.vegPillText} numberOfLines={1}>
                {t.foodVegOnly}
              </Text>
              <Switch
                value={vegOnly}
                onValueChange={onVegOnlyChange}
                trackColor={{ false: FOOD.surfaceHi, true: FOOD.success }}
                thumbColor={BRAND_COLORS.pureWhite}
                accessibilityLabel={t.foodVegToggleA11y}
              />
            </View>
          </View>
        )}

        {meals.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.mealRail}
          >
            {meals.map((m) => {
              const active = meal === m;
              const label = dict[MEAL_TITLE_KEYS[m]] ?? '';
              return (
                <Pressable
                  key={m}
                  onPress={() => onMeal(active ? null : m)}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: active }}
                  style={styles.mealTile}
                >
                  <View style={[styles.mealDisc, active && styles.mealDiscActive]}>
                    <FoodPhotoTile
                      uri={mealPhotos[m] ?? null}
                      name={label}
                      style={styles.mealPhoto}
                      textStyle={styles.mealPhotoText}
                    />
                  </View>
                  <Text style={[styles.mealLabel, active && styles.mealLabelActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        <FoodPartnerBanner t={t} city={city} onPress={onOpenPartner} />

        {kitchens.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>{t.foodKitchensTitle.replace('{city}', city)}</Text>
            <View style={styles.kitchenList}>
              {kitchens.map((kitchen) => {
                const typeKey = kitchenTypeLabelKey(kitchen.kitchen_type);
                const marks = kitchenMarks[kitchen.store_id];
                const metaParts = [
                  t.foodKitchenDishes.replace('{count}', String(kitchen.dish_count)),
                  t.foodKitchenFrom.replace('{price}', formatINR(kitchen.from_paise)),
                ];
                if (kitchen.prep_time_minutes !== null) {
                  metaParts.push(
                    t.foodKitchenPrepMin.replace('{min}', String(kitchen.prep_time_minutes)),
                  );
                }
                return (
                  <Pressable
                    key={kitchen.store_id}
                    onPress={() => onOpenKitchen(kitchen.store_id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${kitchen.store_name}, ${dict[typeKey] ?? ''}`}
                    style={styles.kitchenCard}
                  >
                    <View style={styles.kitchenMedia}>
                      <FoodPhotoTile
                        uri={kitchen.image_url}
                        name={kitchen.store_name}
                        style={styles.kitchenPhoto}
                        textStyle={styles.kitchenPhotoText}
                      />
                      <View style={styles.kitchenBadge}>
                        <Text style={styles.kitchenBadgeText} numberOfLines={1}>
                          {dict[typeKey] ?? ''}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.kitchenInfo}>
                      {marks && (marks.veg || marks.nonVeg) && (
                        <View style={styles.kitchenMarksRow}>
                          {marks.veg && (
                            <View style={styles.kitchenMarkItem}>
                              <DietMark dietary="veg" size={11} />
                              <Text style={styles.kitchenMarkText}>{t.dietFilterVeg}</Text>
                            </View>
                          )}
                          {marks.nonVeg && (
                            <View style={styles.kitchenMarkItem}>
                              <DietMark dietary="non_veg" size={11} />
                              <Text style={styles.kitchenMarkText}>{t.dietFilterNonVeg}</Text>
                            </View>
                          )}
                        </View>
                      )}
                      <Text style={styles.kitchenName} numberOfLines={1}>
                        {kitchen.store_name}
                      </Text>
                      <Text style={styles.kitchenMeta} numberOfLines={2}>
                        {metaParts.join(' · ')}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {combos.length > 0 && query.trim().length === 0 && (
          <>
            <Text style={styles.sectionTitle}>{t.comboRailTitle}</Text>
            {combos.map((view) => (
              <View key={view.combo.id} style={styles.comboCard}>
                <View style={styles.comboInfo}>
                  <View style={styles.comboChip}>
                    <Text style={styles.comboChipText}>{t.foodComboChip}</Text>
                  </View>
                  <Text style={styles.comboName}>{view.combo.name}</Text>
                  <Text style={styles.comboItems} numberOfLines={2}>
                    {view.items.map((item) => item.dish.name).join(' + ')}
                  </Text>
                  <Text style={styles.comboStore} numberOfLines={1}>
                    {view.store_name}
                  </Text>
                  <Text style={styles.comboPrice}>
                    {view.total_paise === null ? '' : formatINR(view.total_paise)}
                  </Text>
                </View>
                <Pressable
                  style={styles.comboAddBtn}
                  onPress={() => onAddCombo(view)}
                  accessibilityRole="button"
                  accessibilityLabel={t.foodComboAdd}
                >
                  <Ionicons name="add" size={18} color={FOOD.onGold} />
                  <Text style={styles.comboAddText}>{t.foodComboAdd}</Text>
                </Pressable>
              </View>
            ))}
          </>
        )}

        {sections.map((section) => (
          <View key={section.meal} style={{ gap: SPACING.xs }}>
            <Text style={styles.sectionTitle}>{dict[MEAL_TITLE_KEYS[section.meal]] ?? ''}</Text>
            {section.dishes.map((dish) => {
              const listing = listingForStore(dish, null);
              if (!listing) return null;
              return (
                <FoodDishCard
                  key={dish.id}
                  t={t}
                  dish={dish}
                  listing={listing}
                  qty={qtyFor(dish, null)}
                  showStore
                  onOpen={() => onOpenDish(dish, null)}
                  onAdd={() => onAddDish(dish, null)}
                  onInc={() => onIncDish(dish, null)}
                  onDec={() => onDecDish(dish, null)}
                />
              );
            })}
          </View>
        ))}

        {unstocked.length > 0 && (
          <View style={{ gap: SPACING.xs }}>
            <Text style={styles.sectionTitle}>{t.foodNotStocked}</Text>
            {unstocked.map((dish) => (
              <FoodDishCard
                key={dish.id}
                t={t}
                dish={dish}
                listing={null}
                qty={0}
                showStore={false}
                muted
              />
            ))}
          </View>
        )}

        {!hasContent && !loading && !hasError && <Text style={styles.empty}>{emptyLabel}</Text>}

        <Text style={styles.credits}>{t.foodPhotoCredits}</Text>
      </ScrollView>
    </SafeAreaView>
  );
};
