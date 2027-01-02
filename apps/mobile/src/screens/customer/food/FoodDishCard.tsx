import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { DietMark } from '@/features/catalogue/components/DietMark';
import { FoodPhotoTile } from '@/features/food/FoodPhotoTile';
import type { FoodDish, FoodListing } from '@/features/food/types';
import type { TranslationDictionary } from '@/i18n';
import { formatINR } from '@zaff-it/shared/money';
import { Text } from '@/components/LocalizedText';

import { foodStyles as styles } from './foodStyles';
import { FOOD } from './foodTheme';

export interface FoodDishCardProps {
  t: TranslationDictionary;
  dish: FoodDish;
  listing: FoodListing | null;
  qty: number;
  showStore: boolean;
  muted?: boolean;
  onOpen?: () => void;
  onAdd?: () => void;
  onInc?: () => void;
  onDec?: () => void;
}

/**
 * One dish row. Tapping the row opens the dish page when a shop stocks it;
 * ADD becomes a − qty + stepper once the dish is in the cart.
 */
export const FoodDishCard: React.FC<FoodDishCardProps> = ({
  t,
  dish,
  listing,
  qty,
  showStore,
  muted = false,
  onOpen,
  onAdd,
  onInc,
  onDec,
}) => {
  const canOpen = listing !== null && onOpen !== undefined;
  const photoUri = listing?.image_url ?? dish.image_url;

  return (
    <Pressable
      style={[styles.dishCard, muted && styles.dishCardMuted]}
      onPress={canOpen ? onOpen : undefined}
      disabled={!canOpen}
      accessibilityRole="button"
      accessibilityState={{ disabled: !canOpen }}
      accessibilityLabel={`${t.foodMenuSection} ${dish.name}`}
    >
      <View style={styles.dishTextCol}>
        <View style={styles.dishNameRow}>
          <DietMark dietary={dish.dietary} size={14} />
          <Text style={styles.dishName} numberOfLines={2}>
            {dish.name}
          </Text>
        </View>
        {listing ? (
          <>
            <Text style={styles.dishPrice}>{formatINR(listing.selling_price_paise)}</Text>
            <Text style={styles.dishStore} numberOfLines={1}>
              {showStore ? listing.store_name : dish.unit_label}
            </Text>
          </>
        ) : (
          <Text style={styles.dishUnavailable}>{t.foodNotAvailable}</Text>
        )}
      </View>

      <View style={styles.dishRight}>
        <FoodPhotoTile
          uri={photoUri}
          name={dish.name}
          style={[styles.dishPhoto, muted && styles.dishPhotoMuted]}
          textStyle={styles.dishPhotoText}
        />
        {listing && qty > 0 && onInc && onDec ? (
          <View style={styles.stepper}>
            <Pressable
              onPress={(e) => {
                e?.stopPropagation?.();
                onDec();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t.qtyDecreaseA11y} ${dish.name}`}
              hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
              style={[styles.stepBtn, styles.stepBtnMinus]}
            >
              <Ionicons name="remove" size={16} color={FOOD.gold} />
            </Pressable>
            <Text style={styles.stepQty}>{qty}</Text>
            <Pressable
              onPress={(e) => {
                e?.stopPropagation?.();
                onInc();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t.qtyIncreaseA11y} ${dish.name}`}
              hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
              style={[styles.stepBtn, styles.stepBtnPlus]}
            >
              <Ionicons name="add" size={16} color={FOOD.onGold} />
            </Pressable>
          </View>
        ) : listing && onAdd ? (
          <Pressable
            onPress={(e) => {
              e?.stopPropagation?.();
              onAdd();
            }}
            accessibilityRole="button"
            accessibilityLabel={t.foodAddDish.replace('{dish}', dish.name)}
            style={styles.addBtn}
          >
            <Text style={styles.addBtnText}>{t.foodAddBtn}</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
};
