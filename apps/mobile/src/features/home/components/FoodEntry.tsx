/**
 * The home Food block: the founder's banner, the dishes rail, the smart combos rail.
 *
 * Shape follows ReuseEntry, because the honesty rules are the same:
 *
 *   - The **banner is a door**, always present — the founder's own art (the
 *     wordmark, the mascot and the Explore pill are all in the picture), so the
 *     whole band is one tap into the food screen.
 *   - The **dishes rail browses the master catalogue**: every dish the platform
 *     knows, with its photo and diet mark and nothing invented. A dish a shop
 *     holds in stock also shows its real lowest price and store, and opens the
 *     product page; a dish nobody stocks carries no price (a price we cannot
 *     honour is worse than silence) and opens the menu instead. Empty
 *     catalogue — no rail: the ReUse rule.
 *   - The **combos rail** is the smart half: `buildComboViews` resolves each
 *     curated bundle against real listings — one store must stock every dish,
 *     the price is that store's real sum, and the meal window the clock is in
 *     leads the order. Unfulfillable combos are dropped from home (they stay on
 *     the food screen, honestly labelled).
 *
 * Both rails read the menu through `useFoodMenu`, the single caller of
 * `get_food_menu`.
 */
import React, { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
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
import { useFoodMenu } from '@/features/food/useFoodMenu';
import type { FoodDish, FoodListing } from '@/features/food/types';
import { styles as homeStyles } from '../homeStyles';
import { styles } from './foodEntryStyles';

/* The founder's banner, shipped as webp — the same asset pipeline the ReUse
 * sheet uses. Natural ratio 2:1; the art is never cropped. */
const FOOD_BANNER = require('../../../../assets/food/food-banner.webp');

/* Same overlay the home header puts on sectionTitle — homeStyles leaves colour open. */
const homeSectionTitle = { color: SURFACE_CREAM.textPrimary };

export const FoodEntry: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const { data } = useFoodMenu();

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
      {/* The door — the founder's own art, one tap into the food screen. */}
      <Pressable
        onPress={() => navigation.navigate('Food')}
        accessibilityRole="button"
        accessibilityLabel={t.foodBannerA11y}
        style={styles.bannerPress}
      >
        <Image
          source={FOOD_BANNER}
          style={styles.bannerImage}
          contentFit="cover"
          transition={null}
          cachePolicy="memory-disk"
          accessibilityLabel={t.foodBannerA11y}
        />
      </Pressable>

      {data.dishes.length > 0 && (
        <>
          <View style={homeStyles.sectionHeaderRow}>
            <Text style={[homeStyles.sectionTitle, homeSectionTitle]}>{t.foodRailTitle}</Text>
          </View>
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
                  <Image
                    source={{ uri: dish.image_url }}
                    style={styles.cardPhoto}
                    contentFit="cover"
                    recyclingKey={dish.id}
                    cachePolicy="memory-disk"
                    transition={null}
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
          <View style={homeStyles.sectionHeaderRow}>
            <Text style={[homeStyles.sectionTitle, homeSectionTitle]}>{t.comboRailTitle}</Text>
          </View>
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
                  style={styles.comboAdd}
                  onPress={() => addComboToCart(view)}
                  hitSlop={hitSlopFor(36)}
                  accessibilityRole="button"
                  accessibilityLabel={t.foodComboAdd}
                >
                  <Ionicons name="add" size={18} color={WARM.ink} />
                  <Text style={styles.comboAddText}>{t.foodComboAdd}</Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
};
