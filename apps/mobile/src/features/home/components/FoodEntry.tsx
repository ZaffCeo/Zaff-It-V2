/**
 * The home Food block: the banner, the dishes rail, the smart combos rail.
 *
 * Shape follows ReuseEntry, because the honesty rules are the same:
 *
 *   - The **banner is a door**, always present. It opens the food screen —
 *     the menu itself — and promises nothing about stock.
 *   - The **dishes rail** shows only dishes a shop actually holds in stock.
 *     Nobody on the platform selling food yet means no rail, not an empty one:
 *     a strip of "coming soon" cards under a shopping feed is a promise the
 *     marketplace cannot keep (the ReUse rule, applied here).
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
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Text } from '@/components/LocalizedText';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { BRAND_COLORS, BRAND_GRADIENTS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { hitSlopFor } from '@zaff-it/shared/premium';

import { addComboToCart } from '@/features/food/addCombo';
import { buildComboViews, COMBO_RAIL_LIMIT } from '@/features/food/comboRail';
import { useFoodMenu } from '@/features/food/useFoodMenu';
import type { FoodDish, FoodListing } from '@/features/food/types';
import { styles as homeStyles } from '../homeStyles';
import { styles } from './foodEntryStyles';

/* Same overlay the home header puts on sectionTitle — homeStyles leaves colour open. */
const homeSectionTitle = { color: SURFACE_CREAM.textPrimary };

export const FoodEntry: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const { data } = useFoodMenu();

  /* Only dishes a shop can actually hand over — the rail's honesty line. */
  const stocked = useMemo(
    () => data.dishes.filter((dish) => dish.listings.length > 0),
    [data.dishes],
  );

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
      {/* The door. Always here — the menu behind it is the honest part. */}
      <Pressable
        onPress={() => navigation.navigate('Food')}
        accessibilityRole="button"
        accessibilityLabel={t.foodBannerA11y}
        style={styles.bannerPress}
      >
        <LinearGradient
          colors={[...BRAND_GRADIENTS.goldWarm]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.banner}
        >
          <View style={styles.bannerTile}>
            <Ionicons name="fast-food-outline" size={26} color={BRAND_COLORS.goldInkDeep} />
          </View>
          <View style={styles.bannerText}>
            <Text style={styles.bannerTitle}>{t.homeFoodTitle}</Text>
            <Text style={styles.bannerSub}>{t.foodBannerSub}</Text>
          </View>
          <View style={styles.door}>
            <Text style={styles.doorText}>{t.foodExplore}</Text>
            <Ionicons name="arrow-forward" size={15} color={BRAND_COLORS.goldInkDeep} />
          </View>
        </LinearGradient>
      </Pressable>

      {stocked.length > 0 && (
        <>
          <View style={homeStyles.sectionHeaderRow}>
            <Text style={[homeStyles.sectionTitle, homeSectionTitle]}>{t.foodRailTitle}</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.railRow}
          >
            {stocked.map((dish) => {
              const best = dish.listings[0];
              return (
                <Pressable
                  key={dish.id}
                  style={styles.card}
                  onPress={() => openDish(dish, best)}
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
                      <Text style={styles.cardPrice} numberOfLines={1}>
                        {t.foodFromPrice.replace('{price}', formatINR(best.selling_price_paise))}
                      </Text>
                    </View>
                    <Text style={styles.cardStore} numberOfLines={1}>
                      {best.store_name}
                    </Text>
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
