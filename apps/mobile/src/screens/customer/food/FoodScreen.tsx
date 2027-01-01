/**
 * The food screen — a menu built the way Indian food apps do it, with text
 * placeholders instead of photos.
 *
 * ## What it shows
 *
 * - A search field for dishes and kitchens, plus the diet chips (All / Veg /
 *   Non-veg) — the two decisions a hungry customer makes first.
 * - "What's on your mind?" — one tile per meal (Breakfast, Lunch, Dinner,
 *   Snacks, Sweets, Drinks) that filters the list below.
 * - Kitchen cards: one per shop that can serve food now, with how many dishes
 *   it holds and its cheapest dish.
 * - Smart combos: only when ONE shop stocks every dish, priced from that
 *   shop's real listings.
 * - Dish rows: diet mark, name, price, kitchen, and an ADD button.
 * - Dishes no shop stocks yet, greyed, under their own heading.
 *
 * ## No photos here
 *
 * Every dish and kitchen tile is a warm placeholder that prints the name (or
 * its initials). Real photos are added later; until then the screen shows
 * names, never broken or wrong pictures. The `image_url` fields are still
 * passed to the cart and product page, so photos arrive the day the data does.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';
import { WARM } from '@zaff-it/shared/warm';

import { Text } from '@/components/LocalizedText';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { addComboToCart } from '@/features/food/addCombo';
import { buildComboViews } from '@/features/food/comboRail';
import {
  dishesForKitchen,
  initialsFor,
  kitchenSummaries,
  listingForStore,
} from '@/features/food/kitchens';
import { groupByMeal, MEAL_ORDER, MEAL_TITLE_KEYS } from '@/features/food/mealSections';
import { useFoodMenu } from '@/features/food/useFoodMenu';
import type { FoodDish, FoodMeal } from '@/features/food/types';
import { CrossLinkRow } from '@/components/CrossLinkRow';
import { crossLinksFor } from '@/features/verticals/crossLinks';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';

import { foodStyles as styles } from './foodStyles';

type DietFilter = 'all' | 'veg' | 'non_veg';

const MEAL_ICONS: Record<FoodMeal, keyof typeof Ionicons.glyphMap> = {
  breakfast: 'cafe-outline',
  lunch: 'restaurant-outline',
  dinner: 'moon-outline',
  snack: 'fast-food-outline',
  sweet: 'ice-cream-outline',
  drink: 'nutrition-outline',
};

export const FoodScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const { data, loading, error, reload } = useFoodMenu();
  const [diet, setDiet] = useState<DietFilter>('all');
  const [meal, setMeal] = useState<FoodMeal | null>(null);
  const [query, setQuery] = useState('');
  const [kitchen, setKitchen] = useState<string | null>(null);
  const cartItems = useAppStore((s) => s.cartItems);
  const addToCart = useAppStore((s) => s.addToCart);

  const dishes = useMemo(() => {
    const byDiet = diet === 'all' ? data.dishes : data.dishes.filter((d) => d.dietary === diet);
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return byDiet;
    return byDiet.filter(
      (dish) =>
        dish.name.toLowerCase().includes(needle) ||
        dish.listings.some((listing) => listing.store_name.toLowerCase().includes(needle)),
    );
  }, [data.dishes, diet, query]);

  const kitchens = useMemo(() => kitchenSummaries(data.dishes, { limit: 5 }), [data.dishes]);

  /** Meals that have at least one dish in the catalogue today. */
  const meals = useMemo(
    () => MEAL_ORDER.filter((m) => dishes.some((dish) => dish.meal === m)),
    [dishes],
  );

  const comboViews = useMemo(() => {
    const views = buildComboViews(data.combos, data.dishes, {
      hour: new Date().getHours(),
      includeUnfulfillable: false,
    });
    return kitchen === null ? views : views.filter((view) => view.store_id === kitchen);
  }, [data.combos, data.dishes, kitchen]);

  /** Dishes the chosen kitchen can serve; everything when no kitchen is chosen. */
  const visible = useMemo(() => {
    const forKitchen = dishesForKitchen(dishes, kitchen);
    return meal === null ? forKitchen : forKitchen.filter((dish) => dish.meal === meal);
  }, [dishes, kitchen, meal]);

  /** Dishes no shop stocks right now — only when no kitchen filter is on. */
  const unstocked = useMemo(
    () => (kitchen === null ? visible.filter((dish) => dish.listings.length === 0) : []),
    [visible, kitchen],
  );

  const sections = useMemo(
    () => groupByMeal(visible, { hour: new Date().getHours(), inStockOnly: true }),
    [visible],
  );

  const inCart = (productId: string) => cartItems.some((item) => item.productId === productId);

  const addDish = (dish: FoodDish) => {
    const listing = listingForStore(dish, kitchen);
    if (!listing) return;
    addToCart({
      productId: listing.product_id,
      storeId: listing.store_id,
      storeName: listing.store_name,
      name: dish.name,
      unitLabel: listing.unit_label,
      unitPricePaise: listing.selling_price_paise,
      mrpPaise: listing.mrp_paise,
      imageUrl: listing.image_url ?? dish.image_url,
    });
  };

  const openDish = (dish: FoodDish) => {
    const listing = listingForStore(dish, kitchen);
    if (!listing) return;
    navigation.navigate('ProductDetail', {
      productId: listing.product_id,
      product: {
        product_id: listing.product_id,
        store_id: listing.store_id,
        store_name: listing.store_name,
        name: dish.name,
        unit_label: listing.unit_label,
        mrp_paise: listing.mrp_paise,
        selling_price_paise: listing.selling_price_paise,
        available_to_sell: listing.available_to_sell,
        image_url: listing.image_url ?? dish.image_url,
      },
    });
  };

  const filters: Array<{ id: DietFilter; label: string }> = [
    { id: 'all', label: t.dietFilterAll },
    { id: 'veg', label: t.dietFilterVeg },
    { id: 'non_veg', label: t.dietFilterNonVeg },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
      >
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
            <Ionicons name="arrow-back" size={20} color={WARM.ink} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{t.foodScreenTitle}</Text>
            <Text style={styles.headerSub}>{t.foodBannerSub}</Text>
          </View>
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={WARM.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t.foodSearchPlaceholder}
            placeholderTextColor={WARM.muted}
            style={styles.searchInput}
            accessibilityLabel={t.foodSearchPlaceholder}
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
              <Ionicons name="close-circle" size={18} color={WARM.muted} />
            </Pressable>
          )}
        </View>

        {error !== null && (
          <ErrorRetryBanner
            message={t.errorGeneric}
            retryLabel={t.retryBtn}
            onRetry={() => void reload()}
          />
        )}
        {loading && <LoadingSkeleton />}

        {meals.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>{t.foodWhatOnMind}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.mealRail}
            >
              {meals.map((m) => {
                const active = meal === m;
                const label = (t as unknown as Record<string, string>)[MEAL_TITLE_KEYS[m]];
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMeal(active ? null : m)}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: active }}
                    style={styles.mealTile}
                  >
                    <View style={[styles.mealDisc, active && styles.mealDiscActive]}>
                      <Ionicons
                        name={MEAL_ICONS[m]}
                        size={22}
                        color={active ? BRAND_COLORS.charcoalBlack : WARM.goldInk}
                      />
                    </View>
                    <Text style={[styles.mealLabel, active && styles.mealLabelActive]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        <View style={styles.chipRow}>
          {filters.map((option) => {
            const active = diet === option.id;
            return (
              <Pressable
                key={option.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDiet(option.id)}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {kitchens.length > 1 && (
          <>
            <Text style={styles.sectionTitle}>{t.foodKitchensTitle}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.kitchenRail}
            >
              {kitchens.map((summary) => {
                const active = kitchen === summary.store_id;
                return (
                  <Pressable
                    key={summary.store_id}
                    onPress={() => setKitchen(active ? null : summary.store_id)}
                    accessibilityRole="button"
                    accessibilityLabel={summary.store_name}
                    accessibilityState={{ selected: active }}
                    style={[styles.kitchenCard, active && styles.kitchenCardActive]}
                  >
                    <View style={styles.kitchenAvatar}>
                      <Text style={styles.kitchenAvatarText}>{initialsFor(summary.store_name)}</Text>
                    </View>
                    <Text style={styles.kitchenName} numberOfLines={1}>
                      {summary.store_name}
                    </Text>
                    <Text style={styles.kitchenMeta} numberOfLines={1}>
                      {`${t.foodKitchenDishes.replace('{count}', String(summary.dish_count))} · ${t.foodKitchenFrom.replace('{price}', formatINR(summary.from_paise))}`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {kitchen !== null && (
              <Pressable
                onPress={() => setKitchen(null)}
                accessibilityRole="button"
                accessibilityLabel={t.foodKitchenClear}
                style={styles.kitchenClear}
              >
                <Ionicons name="close" size={14} color={WARM.ink} />
                <Text style={styles.kitchenClearText}>{t.foodKitchenClear}</Text>
              </Pressable>
            )}
          </>
        )}

        {comboViews.length > 0 && query.trim().length === 0 && (
          <>
            <Text style={styles.sectionTitle}>{t.comboRailTitle}</Text>
            {comboViews.map((view) => (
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
                  onPress={() => addComboToCart(view)}
                  accessibilityRole="button"
                  accessibilityLabel={t.foodComboAdd}
                >
                  <Ionicons name="add" size={18} color={BRAND_COLORS.charcoalBlack} />
                  <Text style={styles.comboAddText}>{t.foodComboAdd}</Text>
                </Pressable>
              </View>
            ))}
          </>
        )}

        {sections.map((section) => (
          <View key={section.meal} style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>
              {(t as unknown as Record<string, string>)[MEAL_TITLE_KEYS[section.meal]]}
            </Text>
            {section.dishes.map((dish) => {
              const best = listingForStore(dish, kitchen);
              if (!best) return null;
              const added = inCart(best.product_id);
              return (
                <Pressable
                  key={dish.id}
                  style={styles.dishCard}
                  onPress={() => openDish(dish)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.foodMenuSection} ${dish.name}`}
                >
                  <View style={styles.dishTextCol}>
                    <View style={styles.dishNameRow}>
                      <DietMark dietary={dish.dietary} size={14} />
                      <Text style={styles.dishName} numberOfLines={2}>
                        {dish.name}
                      </Text>
                    </View>
                    <Text style={styles.dishPrice}>
                      {t.foodFromPrice.replace('{price}', formatINR(best.selling_price_paise))}
                    </Text>
                    <Text style={styles.dishStore} numberOfLines={1}>
                      {best.store_name}
                    </Text>
                  </View>
                  <View style={styles.dishRight}>
                    <View style={styles.dishPlaceholder}>
                      <Text style={styles.dishPlaceholderText}>{initialsFor(dish.name)}</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t.foodAddDish.replace('{dish}', dish.name)}
                      onPress={() => addDish(dish)}
                      style={[styles.addBtn, added && styles.addBtnOn]}
                    >
                      {added ? (
                        <Ionicons name="checkmark" size={18} color={BRAND_COLORS.pureWhite} />
                      ) : (
                        <Text style={styles.addBtnText}>{t.foodAddBtn}</Text>
                      )}
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}

        {unstocked.length > 0 && (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>{t.foodNotStocked}</Text>
            {unstocked.map((dish) => (
              <View key={dish.id} style={[styles.dishCard, styles.dishCardMuted]}>
                <View style={styles.dishTextCol}>
                  <View style={styles.dishNameRow}>
                    <DietMark dietary={dish.dietary} size={14} />
                    <Text style={styles.dishName} numberOfLines={2}>
                      {dish.name}
                    </Text>
                  </View>
                  <Text style={styles.dishUnavailable}>{t.foodNotAvailable}</Text>
                </View>
                <View style={[styles.dishPlaceholder, styles.dishPlaceholderMuted]}>
                  <Text style={styles.dishPlaceholderText}>{initialsFor(dish.name)}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {visible.length === 0 && !loading && error === null && (
          <Text style={styles.empty}>
            {query.trim().length > 0 ? t.foodSearchEmpty : t.foodEmptyMenu}
          </Text>
        )}

        {/* Food is where a family plans a function; the plates and chairs for it are
            a ReUse rental, and a cloud kitchen needs a shop, not a flat. */}
        <CrossLinkRow links={crossLinksFor({ vertical: 'food' })} />
      </ScrollView>
    </SafeAreaView>
  );
};
