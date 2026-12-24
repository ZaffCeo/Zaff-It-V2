/**
 * The food screen — the master catalogue's public face.
 *
 * ## What it shows, and what it refuses to show
 *
 * The menu comes from `get_food_menu`: the platform's own dish rows, each with
 * only the shops that ACTUALLY hold the dish in stock. A dish nobody sells
 * still appears — greyed, with "Not available yet" — because the catalogue is
 * the promise and the stock is the truth, and hiding one would make the other
 * a lie the first time a shop runs out.
 *
 * Combos appear only when `buildComboViews` can price them from a single
 * store's real listings. No bundle price is ever typed in; if no shop stocks
 * every dish of a combo, the combo is simply not on the shelf today.
 *
 * ## Photo credits (Ask 5 §9)
 *
 * Every dish photo came from Wikimedia Commons under a licence that requires
 * attribution. The credits block at the bottom prints it — dish, author,
 * licence, source — so the app carries the licence with the picture instead of
 * keeping it in a migration file nobody opens.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { formatINR } from '@zaff-it/shared/money';

import { Text } from '@/components/LocalizedText';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { addComboToCart } from '@/features/food/addCombo';
import { buildComboViews } from '@/features/food/comboRail';
import { groupByMeal, MEAL_TITLE_KEYS } from '@/features/food/mealSections';
import { useFoodMenu } from '@/features/food/useFoodMenu';
import type { FoodDish } from '@/features/food/types';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';

import { foodStyles as styles } from './foodStyles';

type DietFilter = 'all' | 'veg' | 'non_veg';

export const FoodScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const { data, loading, error, reload } = useFoodMenu();
  const [diet, setDiet] = useState<DietFilter>('all');
  const cartItems = useAppStore((s) => s.cartItems);
  const addToCart = useAppStore((s) => s.addToCart);

  const dishes = useMemo(
    () => (diet === 'all' ? data.dishes : data.dishes.filter((d) => d.dietary === diet)),
    [data.dishes, diet],
  );

  const comboViews = useMemo(
    () =>
      buildComboViews(data.combos, data.dishes, {
        hour: new Date().getHours(),
        includeUnfulfillable: false,
      }),
    [data.combos, data.dishes],
  );

  /**
   * Grouped by meal, the timely one first. The flat "Full menu" below still shows
   * every dish including the ones nobody stocks, because the catalogue is the
   * promise — this section is the menu, and a menu of unavailable things is noise.
   */
  const sections = useMemo(
    () => groupByMeal(dishes, { hour: new Date().getHours(), inStockOnly: true }),
    [dishes],
  );

  const inCart = (productId: string) => cartItems.some((item) => item.productId === productId);

  const addDish = (dish: FoodDish) => {
    const listing = dish.listings[0];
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
    const listing = dish.listings[0];
    if (!listing) return;
    navigation.navigate('ProductDetail', {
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
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
      >
        <View style={styles.heroTopRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t.a11yBack}
            hitSlop={10}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <View style={styles.heroBadge}>
            <Ionicons name="fast-food-outline" size={14} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.heroBadgeText}>{t.foodMenuSection}</Text>
          </View>
        </View>
        <Text style={styles.heroTitle}>{t.foodScreenTitle}</Text>
        <Text style={styles.heroSub}>{t.foodBannerSub}</Text>

        {error !== null && (
          <ErrorRetryBanner
            message={t.errorGeneric}
            retryLabel={t.retryBtn}
            onRetry={() => void reload()}
          />
        )}
        {loading && <LoadingSkeleton />}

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

        {comboViews.length > 0 && (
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
          <View key={section.meal}>
            <Text style={styles.sectionTitle}>
              {(t as unknown as Record<string, string>)[MEAL_TITLE_KEYS[section.meal]]}
            </Text>
            {section.dishes.map((dish) => {
              const best = dish.listings[0];
              const added = inCart(best.product_id);
              return (
                <Pressable
                  key={dish.id}
                  style={styles.dishRow}
                  onPress={() => openDish(dish)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.foodMenuSection} ${dish.name}`}
                >
                  <Image
                    source={{ uri: dish.image_url }}
                    style={styles.dishPhoto}
                    contentFit="cover"
                    recyclingKey={dish.id}
                    cachePolicy="memory-disk"
                    transition={null}
                  />
                  <View style={styles.dishTextCol}>
                    <View style={styles.dishNameRow}>
                      <Text style={styles.dishName} numberOfLines={1}>
                        {dish.name}
                      </Text>
                      <DietMark dietary={dish.dietary} size={14} />
                    </View>
                    <Text style={styles.dishPrice}>
                      {t.foodFromPrice.replace('{price}', formatINR(best.selling_price_paise))}
                    </Text>
                    <Text style={styles.dishStore} numberOfLines={1}>
                      {best.store_name}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.foodAddDish.replace('{dish}', dish.name)}
                    onPress={() => addDish(dish)}
                    hitSlop={8}
                    style={[styles.dishAddBtn, added ? styles.dishAddBtnOn : null]}
                  >
                    <Ionicons
                      name={added ? 'checkmark' : 'add'}
                      size={20}
                      color={BRAND_COLORS.charcoalBlack}
                    />
                  </Pressable>
                </Pressable>
              );
            })}
          </View>
        ))}

        <Text style={styles.sectionTitle}>{t.foodMenuSection}</Text>
        {dishes.length === 0 && !loading ? (
          <Text style={styles.empty}>{t.foodEmptyMenu}</Text>
        ) : (
          dishes.map((dish) => {
            const best = dish.listings[0] ?? null;
            return (
              <Pressable
                key={dish.id}
                style={styles.dishRow}
                onPress={() => openDish(dish)}
                disabled={best === null}
                accessibilityRole="button"
                accessibilityLabel={`${t.foodMenuSection} ${dish.name}`}
                accessibilityState={{ disabled: best === null }}
              >
                <Image
                  source={{ uri: dish.image_url }}
                  style={[styles.dishPhoto, best === null && styles.dishPhotoOffline]}
                  contentFit="cover"
                  recyclingKey={dish.id}
                  cachePolicy="memory-disk"
                  transition={null}
                />
                <View style={styles.dishTextCol}>
                  <View style={styles.dishNameRow}>
                    <Text style={styles.dishName} numberOfLines={1}>
                      {dish.name}
                    </Text>
                    <DietMark dietary={dish.dietary} size={14} />
                  </View>
                  {best === null ? (
                    <Text style={styles.dishUnavailable}>{t.foodNotAvailable}</Text>
                  ) : (
                    <>
                      <Text style={styles.dishPrice}>
                        {t.foodFromPrice.replace('{price}', formatINR(best.selling_price_paise))}
                      </Text>
                      <Text style={styles.dishStore} numberOfLines={1}>
                        {best.store_name}
                      </Text>
                    </>
                  )}
                </View>
                {best !== null && (
                  <Ionicons name="chevron-forward" size={18} color={SURFACE_CREAM.textSecondary} />
                )}
              </Pressable>
            );
          })
        )}

        {/* Ask 5 §9 — the licence travels with the picture. */}
        <Text style={styles.creditsTitle}>{t.foodPhotoCredits}</Text>
        {data.dishes.map((dish) => (
          <Text key={`${dish.id}-credit`} style={styles.creditLine}>
            {`${dish.name} — ${dish.image_attribution} · ${dish.image_license}`}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};
