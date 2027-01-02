/**
 * Zaff Food — the inbuilt food mini app.
 *
 * A dark-gold home with search, cravings, kitchens, an onboarding banner for new
 * restaurants and kitchens, and an inline Zaffy entry. Tapping a kitchen opens
 * its menu inside the same screen (`FoodKitchenView`); the partner banner opens
 * `FoodPartnerScreen`.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { addComboToCart } from '@/features/food/addCombo';
import { buildComboViews } from '@/features/food/comboRail';
import { photoUrl } from '@/features/food/FoodPhotoTile';
import {
  dishesForKitchen,
  kitchenSummaries,
  listingForStore,
  type KitchenSummary,
} from '@/features/food/kitchens';
import { groupByMeal, MEAL_ORDER } from '@/features/food/mealSections';
import type { FoodDish, FoodMeal } from '@/features/food/types';
import { useFoodMenu } from '@/features/food/useFoodMenu';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { FLAGS } from '@/core/flags/flagNames';
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags';
import { useAppStore } from '@/store/useAppStore';

import { FoodHomeView, type KitchenMarks } from './FoodHomeView';
import { FoodKitchenView } from './FoodKitchenView';

export const FoodScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const zone = useAppStore((s) => s.zone);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const flags = useFeatureFlags();
  const zaffyEnabled = flags.isEnabled(FLAGS.zaffyChat);

  const { data, loading, error, reload } = useFoodMenu();
  const [vegOnly, setVegOnly] = useState(false);
  const [meal, setMeal] = useState<FoodMeal | null>(null);
  const [query, setQuery] = useState('');
  const [kitchenId, setKitchenId] = useState<string | null>(null);

  const cartItems = useAppStore((s) => s.cartItems);
  const addToCart = useAppStore((s) => s.addToCart);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);

  const kitchensAll = useMemo(() => kitchenSummaries(data.dishes), [data.dishes]);
  const selectedKitchen: KitchenSummary | null =
    kitchenId === null ? null : (kitchensAll.find((k) => k.store_id === kitchenId) ?? null);

  useEffect(() => {
    if (kitchenId === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setKitchenId(null);
      return true;
    });
    return () => sub.remove();
  }, [kitchenId]);

  const need = query.trim().toLowerCase();
  const byDiet = useMemo(
    () => (vegOnly ? data.dishes.filter((d) => d.dietary === 'veg') : data.dishes),
    [data.dishes, vegOnly],
  );

  /** Meals that have at least one dish in the current diet. */
  const meals = useMemo(
    () => MEAL_ORDER.filter((m) => byDiet.some((dish) => dish.meal === m)),
    [byDiet],
  );

  const mealPhotos = useMemo(() => {
    const photos: Partial<Record<FoodMeal, string>> = {};
    for (const dish of data.dishes) {
      if (photos[dish.meal]) continue;
      const url = photoUrl(dish.image_url);
      if (url) photos[dish.meal] = url;
    }
    return photos;
  }, [data.dishes]);

  const dishesForHome = useMemo(() => {
    if (need.length === 0) return byDiet;
    return byDiet.filter(
      (dish) =>
        dish.name.toLowerCase().includes(need) ||
        dish.listings.some((listing) => listing.store_name.toLowerCase().includes(need)),
    );
  }, [byDiet, need]);

  const visible = useMemo(
    () => (meal === null ? dishesForHome : dishesForHome.filter((dish) => dish.meal === meal)),
    [dishesForHome, meal],
  );

  const sections = useMemo(
    () => groupByMeal(visible, { hour: new Date().getHours(), inStockOnly: true }),
    [visible],
  );
  const unstocked = useMemo(() => visible.filter((dish) => dish.listings.length === 0), [visible]);

  const kitchensFiltered = useMemo(() => {
    const base = kitchenSummaries(byDiet);
    if (need.length === 0) return base;
    return base.filter(
      (kitchen) =>
        kitchen.store_name.toLowerCase().includes(need) ||
        byDiet.some(
          (dish) =>
            dish.name.toLowerCase().includes(need) &&
            dish.listings.some(
              (listing) => listing.store_id === kitchen.store_id && listing.available_to_sell > 0,
            ),
        ),
    );
  }, [byDiet, need]);

  const kitchenMarks = useMemo(() => {
    const marks: Record<string, KitchenMarks> = {};
    for (const kitchen of kitchensAll) {
      const dishes = dishesForKitchen(data.dishes, kitchen.store_id);
      marks[kitchen.store_id] = {
        veg: dishes.some((dish) => dish.dietary === 'veg'),
        nonVeg: dishes.some((dish) => dish.dietary !== 'veg'),
      };
    }
    return marks;
  }, [kitchensAll, data.dishes]);

  const comboViews = useMemo(() => {
    const views = buildComboViews(data.combos, data.dishes, {
      hour: new Date().getHours(),
      includeUnfulfillable: false,
    });
    return vegOnly
      ? views.filter((view) => view.items.every((item) => item.dish.dietary === 'veg'))
      : views;
  }, [data.combos, data.dishes, vegOnly]);

  const addDish = useCallback(
    (dish: FoodDish, storeId: string | null) => {
      const listing = listingForStore(dish, storeId);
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
    },
    [addToCart],
  );

  const stepDish = useCallback(
    (dish: FoodDish, storeId: string | null, delta: number) => {
      const listing = listingForStore(dish, storeId);
      if (!listing) return;
      updateItemQuantity(listing.product_id, delta, listing.store_id);
    },
    [updateItemQuantity],
  );

  const openDish = useCallback(
    (dish: FoodDish, storeId: string | null) => {
      const listing = listingForStore(dish, storeId);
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
    },
    [navigation],
  );

  const askZaffy = useCallback(
    (text: string) => {
      navigation.navigate('ZaffyChat', { initialQuery: text.trim() || undefined });
    },
    [navigation],
  );

  const onBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('CustomerTabs');
  }, [navigation]);

  if (selectedKitchen !== null) {
    return (
      <FoodKitchenView
        key={selectedKitchen.store_id}
        t={t}
        kitchen={selectedKitchen}
        dishes={dishesForKitchen(data.dishes, selectedKitchen.store_id)}
        cartItems={cartItems}
        initialDiet={vegOnly ? 'veg' : 'all'}
        onBack={() => setKitchenId(null)}
        onAddDish={(dish, storeId) => addDish(dish, storeId)}
        onIncDish={(dish, storeId) => stepDish(dish, storeId, 1)}
        onDecDish={(dish, storeId) => stepDish(dish, storeId, -1)}
        onOpenDish={openDish}
      />
    );
  }

  const emptyLabel = query.trim().length > 0 ? t.foodSearchEmpty : t.foodEmptyMenu;

  return (
    <FoodHomeView
      t={t}
      city={zone.city}
      loading={loading}
      hasError={error !== null}
      onRetry={() => void reload()}
      onBack={onBack}
      query={query}
      onQueryChange={setQuery}
      vegOnly={vegOnly}
      onVegOnlyChange={setVegOnly}
      meals={meals}
      meal={meal}
      onMeal={setMeal}
      mealPhotos={mealPhotos}
      kitchens={kitchensFiltered}
      kitchenMarks={kitchenMarks}
      combos={comboViews}
      sections={sections}
      unstocked={unstocked}
      cartItems={cartItems}
      zaffyEnabled={zaffyEnabled}
      onAskZaffy={askZaffy}
      onOpenPartner={() => navigation.navigate('FoodPartner')}
      onOpenKitchen={setKitchenId}
      onOpenDish={openDish}
      onAddDish={addDish}
      onIncDish={(dish, storeId) => stepDish(dish, storeId, 1)}
      onDecDish={(dish, storeId) => stepDish(dish, storeId, -1)}
      onAddCombo={(view) => addComboToCart(view)}
      emptyLabel={emptyLabel}
    />
  );
};
