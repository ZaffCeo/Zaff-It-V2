/**
 * The home Food block: a text banner, the dishes rail, the smart combos rail.
 *
 * No photos here — every tile is a warm placeholder with the name or its
 * initials, so nothing looks broken until real dish photos land. Shape:
 *
 *   - The **banner is a door**, always present. It prints the title, the
 *     promise and a "See full menu" call, and the whole band is one tap into
 *     the food screen.
 *   - The **dishes rail browses the master catalogue**: every dish the platform
 *     knows, with its name and diet mark and nothing invented. A dish a shop
 *     holds in stock also shows its real lowest price and store, and opens the
 *     product page; a dish nobody stocks carries no price and opens the menu.
 *     Empty catalogue — no rail: the ReUse rule.
 *   - The **combos rail** is the smart half: `buildComboViews` resolves each
 *     curated bundle against real listings — one store must stock every dish,
 *     the price is that store's real sum, and the meal window the clock is in
 *     leads the order. Unfulfillable combos are dropped from home.
 *
 * Both rails read the menu through `useFoodMenu`, the single caller of
 * `get_food_menu`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Text } from '@/components/LocalizedText';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { hitSlopFor } from '@zaff-it/shared/premium';

import { addComboToCart } from '@/features/food/addCombo';
import { buildComboViews, COMBO_RAIL_LIMIT } from '@/features/food/comboRail';
import { FoodPhotoTile } from '@/features/food/FoodPhotoTile';
import { useFoodMenu } from '@/features/food/useFoodMenu';
import type { FoodDish, FoodListing } from '@/features/food/types';
import { styles } from './foodEntryStyles';
import { SectionHead } from './SectionHead';

export const FoodEntry: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const { data } = useFoodMenu();
  const [addedComboId, setAddedComboId] = useState<string | null>(null);
  const comboTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (comboTimerRef.current !== null) clearTimeout(comboTimerRef.current);
    };
  }, []);

  const comboViews = useMemo(
    () =>
      buildComboViews(data.combos, data.dishes, {
        hour: new Date().getHours(),
        limit: COMBO_RAIL_LIMIT,
        includeUnfulfillable: false,
      }),
    [data.combos, data.dishes],
  );

  const openDish = (dish: FoodDish, listing: FoodListing) => {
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

  return (
    <View style={styles.block}>
      {/* The door — a clean food banner, one tap into the food screen. */}
      <Pressable
        onPress={() => navigation.navigate('Food')}
        accessibilityRole="button"
        accessibilityLabel={t.foodBannerA11y}
        style={styles.bannerPress}
      >
        <View style={styles.bannerBody}>
          <View style={styles.bannerText}>
            <Text style={styles.bannerTitle}>{t.foodScreenTitle}</Text>
            <Text style={styles.bannerSub} numberOfLines={2}>
              {t.foodBannerSub}
            </Text>
          </View>
          <View style={styles.bannerCta}>
            <Text style={styles.bannerCtaText}>{t.foodBannerCta}</Text>
            <Ionicons name="chevron-forward" size={14} color={WARM.goldInk} />
          </View>
        </View>
      </Pressable>

      {data.dishes.length > 0 && (
        <>
          <SectionHead title={t.foodRailTitle} surface={SURFACE_CREAM} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.railRow}
          >
            {data.dishes.map((dish) => {
              /* In stock -> the real cheapest listing, and the product page behind it.
                 Not stocked -> no price at all (nothing invented), and the tap opens
                 the menu, where "Not available yet" says the rest honestly. */
              const best = dish.listings[0] ?? null;
              return (
                <Pressable
                  key={dish.id}
                  style={styles.card}
                  onPress={() => (best ? openDish(dish, best) : navigation.navigate('Food'))}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.foodRailTitle} ${dish.name}`}
                >
                  <FoodPhotoTile
                    uri={best?.image_url ?? dish.image_url}
                    name={dish.name}
                    style={styles.cardPlaceholder}
                    textStyle={styles.cardPlaceholderText}
                  />
                  <View style={styles.cardBody}>
                    <Text style={styles.cardName} numberOfLines={2}>
                      {dish.name}
                    </Text>
                    <View style={styles.cardMeta}>
                      <DietMark dietary={dish.dietary} size={14} />
                      {best !== null && (
                        <Text style={styles.cardPrice} numberOfLines={1}>
                          {t.foodFromPrice.replace('{price}', formatINR(best.selling_price_paise))}
                        </Text>
                      )}
                    </View>
                    {best !== null && (
                      <Text style={styles.cardStore} numberOfLines={1}>
                        {best.store_name}
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}

      {comboViews.length > 0 && (
        <>
          <SectionHead title={t.comboRailTitle} surface={SURFACE_CREAM} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.railRow}
          >
            {comboViews.map((view) => (
              <View key={view.combo.id} style={styles.comboCard}>
                <Pressable
                  style={styles.comboMain}
                  onPress={() => navigation.navigate('Food')}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.comboRailTitle} ${view.combo.name}`}
                >
                  <View style={styles.comboChip}>
                    <Text style={styles.comboChipText}>{t.foodComboChip}</Text>
                  </View>
                  <Text style={styles.comboName} numberOfLines={1}>
                    {view.combo.name}
                  </Text>
                  <Text style={styles.comboItems} numberOfLines={2}>
                    {view.items.map((item) => item.dish.name).join(' + ')}
                  </Text>
                  <Text style={styles.comboStore} numberOfLines={1}>
                    {view.store_name}
                  </Text>
                  <Text style={styles.comboPrice}>
                    {view.total_paise === null ? '' : formatINR(view.total_paise)}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.comboAdd, addedComboId === view.combo.id && styles.comboAdded]}
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    addComboToCart(view);
                    setAddedComboId(view.combo.id);
                    if (comboTimerRef.current !== null) clearTimeout(comboTimerRef.current);
                    comboTimerRef.current = setTimeout(() => {
                      setAddedComboId((curr) => (curr === view.combo.id ? null : curr));
                    }, 1600);
                  }}
                  hitSlop={hitSlopFor(36)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    addedComboId === view.combo.id ? t.foodComboAdded : t.foodComboAdd
                  }
                >
                  <Ionicons
                    name={addedComboId === view.combo.id ? 'checkmark-circle' : 'add'}
                    size={18}
                    color={addedComboId === view.combo.id ? WARM.mintInk : WARM.ink}
                  />
                  <Text
                    style={[
                      styles.comboAddText,
                      addedComboId === view.combo.id && styles.comboAddedText,
                    ]}
                  >
                    {addedComboId === view.combo.id ? t.foodComboAdded : t.foodComboAdd}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
};
