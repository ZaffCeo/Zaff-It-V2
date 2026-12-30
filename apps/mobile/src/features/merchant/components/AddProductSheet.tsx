/**
 * AddProductSheet — the shop's own "add a product" form.
 *
 * ## Why a sheet and not a screen
 *
 * The merchant app mounts `MerchantInventoryScreen` from two different
 * navigators (`SellerApp` and `BusinessTabs`), and only one of them has a stack.
 * A sheet renders in both with no route to maintain, and the shop keeps the shelf
 * it was looking at behind it — which is where they want to see the new item
 * appear.
 *
 * ## What it deliberately does not do
 *
 * No photo picker. `store_products.primary_image_asset_id` exists (migration 097)
 * but the media registry is not deployed, so a picker would upload a file nothing
 * can serve. The hint says a photo can come later, which is true and actionable;
 * a broken upload button is neither.
 *
 * No category creation. A shop picks from the shelf names the platform defined,
 * or leaves it blank and lands in "Other" — `merchant_create_product` decides
 * that, not this form.
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';

import { Text, TextInput } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import type { AddProductErrorCode } from '@/features/merchant/hooks/useAddProduct';
import { useAddProduct } from '@/features/merchant/hooks/useAddProduct';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

import { FoodDishPicker } from './FoodDishPicker';
import { MasterCataloguePicker } from './MasterCataloguePicker';
import { CatalogLookupButton } from './CatalogLookupButton';
import { withBusy } from '@/shared/utils/withBusy';
import { styles } from './addProductSheetStyles';

type Dict = ReturnType<typeof getTranslation>;

export interface AddProductSheetProps {
  visible: boolean;
  t: Dict;
  onClose: () => void;
  /** Called after a successful save, so the shelf behind can reload. */
  onSaved: () => void;
}

const errorKey = (code: AddProductErrorCode): keyof Dict => {
  switch (code) {
    case 'name':
      return 'apErrName';
    case 'price':
      return 'apErrPrice';
    case 'price_above_mrp':
      return 'apErrAboveMrp';
    case 'duplicate':
      return 'apErrExists';
    case 'not_owner':
      return 'apErrOwner';
    case 'no_store':
      return 'apNoStore';
    case 'dish':
      return 'apErrDish';
    default:
      return 'apErrGeneric';
  }
};

export const AddProductSheet: React.FC<AddProductSheetProps> = ({
  visible,
  t,
  onClose,
  onSaved,
}) => {
  const api = useAddProduct();
  const [name, setName] = useState('');
  const [mrp, setMrp] = useState('');
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState('');
  const [onHand, setOnHand] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [foodDishId, setFoodDishId] = useState<string | null>(null);
  const [masterId, setMasterId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorCode, setErrorCode] = useState<AddProductErrorCode | null>(null);

  const storeId = useMemo(() => api.stores[0]?.id ?? '', [api.stores]);

  const reset = useCallback(() => {
    setName('');
    setMrp('');
    setPrice('');
    setUnit('');
    setOnHand('');
    setCategoryId(null);
    setFoodDishId(null);
    setMasterId(null);
    setSaved(false);
    setErrorCode(null);
  }, []);

  // Unsaved-changes guard: any field touched makes the sheet "dirty". Closing
  // then asks for confirmation instead of silently discarding the input.
  const dirty = useMemo(
    () =>
      name.trim() !== '' ||
      mrp.trim() !== '' ||
      price.trim() !== '' ||
      unit.trim() !== '' ||
      onHand.trim() !== '' ||
      categoryId !== null ||
      foodDishId !== null ||
      masterId !== null,
    [name, mrp, price, unit, onHand, categoryId, foodDishId, masterId],
  );

  const handleClose = useCallback(() => {
    if (dirty && !saved) {
      Alert.alert(t.apUnsavedTitle, t.apUnsavedBody, [
        { text: t.cancelBtn, style: 'cancel' },
        {
          text: t.apDiscard,
          style: 'destructive',
          onPress: () => {
            reset();
            onClose();
          },
        },
      ]);
      return;
    }
    reset();
    onClose();
  }, [dirty, saved, reset, onClose, t]);

  const handleSave = useCallback(async () => {
    setErrorCode(null);
    const result = await withBusy(setSaving, async () =>
      api.create({
        storeId,
        name,
        mrpRupees: mrp,
        priceRupees: price,
        unitLabel: unit,
        onHand,
        categoryId,
        foodDishId,
      }),
    );

    if (!result.ok) {
      setErrorCode('unknown');
      return;
    }
    if (!result.value.ok) {
      setErrorCode(result.value.errorCode ?? 'unknown');
      return;
    }
    setSaved(true);
    onSaved();
    setName('');
    setMrp('');
    setPrice('');
    setUnit('');
    setOnHand('');
    setCategoryId(null);
    setFoodDishId(null);
    setMasterId(null);
  }, [api, categoryId, foodDishId, mrp, name, onHand, onSaved, price, storeId, unit]);

  /* Two shops on one account is rare but real (a second counter, a godown); the
     first is preselected and the note names it, so the shop can see where the
     item will land before saving. */
  const storeName = api.stores[0]?.name ?? '';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <ScrollView contentContainerStyle={styles.sheetScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.sheet}>
            <View style={styles.grabber} />
            <Text style={styles.title}>{t.miAddProduct}</Text>
            <Text style={styles.hint}>
              {api.stores.length > 0 ? `${storeName} · ${t.apHint}` : t.apNoStore}
            </Text>
            {api.loadError ? <Text style={styles.errorText}>{api.loadError}</Text> : null}

            {api.loading ? (
              <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
            ) : (
              <>
                <MasterCataloguePicker
                  items={api.masterItems}
                  selectedId={masterId}
                  onSelect={(item) => {
                    if (item === null) {
                      setMasterId(null);
                      return;
                    }
                    /* Prefill the form from the shared product: same name and
                       category means the save reuses that product (and its photo)
                       instead of inventing one with no image. */
                    setMasterId(item.product_id);
                    setFoodDishId(null);
                    setName(item.name);
                    setUnit(item.unit_label);
                    setMrp(String(Math.round(item.mrp_paise / 100)));
                    setPrice(String(Math.round(item.selling_price_paise / 100)));
                    setCategoryId(item.category_id);
                  }}
                  disabled={saving}
                />

                {/* The master catalogue first: a food item starts from the
                    dish the platform already knows, not from a blank name. */}
                <FoodDishPicker
                  dishes={api.foodDishes}
                  selectedDishId={foodDishId}
                  onSelect={(id) => {
                    setFoodDishId(id);
                    if (id !== null) {
                      const dish = api.foodDishes.find((d) => d.id === id);
                      if (dish) setUnit(dish.unit_label);
                    }
                  }}
                  disabled={saving}
                />

                <Text style={styles.label}>{t.apName}</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder={t.apNamePlaceholder}
                  autoCapitalize="words"
                  accessibilityLabel={t.apName}
                />
                <CatalogLookupButton
                  query={name}
                  disabled={saving}
                  label={t.apCatalogLookup}
                  emptyLabel={t.apCatalogNoHit}
                  onSelect={(picked) => {
                    setName(picked.name);
                    if (picked.unit) setUnit(picked.unit);
                  }}
                />

                <View style={styles.row}>
                  <View style={styles.half}>
                    <Text style={styles.label}>{t.apMrp}</Text>
                    <TextInput
                      style={styles.input}
                      value={mrp}
                      onChangeText={setMrp}
                      placeholder="0"
                      keyboardType="numeric"
                      accessibilityLabel={t.apMrp}
                    />
                  </View>
                  <View style={styles.half}>
                    <Text style={styles.label}>{t.apPrice}</Text>
                    <TextInput
                      style={styles.input}
                      value={price}
                      onChangeText={setPrice}
                      placeholder="0"
                      keyboardType="numeric"
                      accessibilityLabel={t.apPrice}
                    />
                  </View>
                </View>

                <View style={styles.row}>
                  <View style={styles.half}>
                    <Text style={styles.label}>{t.apUnit}</Text>
                    <TextInput
                      style={styles.input}
                      value={unit}
                      onChangeText={setUnit}
                      placeholder={t.apUnitPlaceholder}
                      accessibilityLabel={t.apUnit}
                    />
                  </View>
                  <View style={styles.half}>
                    <Text style={styles.label}>{t.apStock}</Text>
                    <TextInput
                      style={styles.input}
                      value={onHand}
                      onChangeText={setOnHand}
                      placeholder="0"
                      keyboardType="numeric"
                      accessibilityLabel={t.apStock}
                    />
                  </View>
                </View>

                {api.categories.length > 0 && (
                  <>
                    <Text style={styles.label}>{t.apCategory}</Text>
                    <View style={styles.chipRow}>
                      <TouchableOpacity
                        style={[styles.chip, categoryId === null && styles.chipActive]}
                        onPress={() => setCategoryId(null)}
                        accessibilityRole="button"
                        accessibilityLabel={t.apOther}
                        accessibilityState={{ selected: categoryId === null }}
                      >
                        <Text
                          style={[styles.chipText, categoryId === null && styles.chipTextActive]}
                        >
                          {t.apOther}
                        </Text>
                      </TouchableOpacity>
                      {api.categories.map((c) => {
                        const active = categoryId === c.id;
                        return (
                          <TouchableOpacity
                            key={c.id}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => setCategoryId(c.id)}
                            accessibilityRole="button"
                            accessibilityLabel={c.name}
                            accessibilityState={{ selected: active }}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {c.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}

                {saved && <Text style={styles.savedText}>{t.apSaved}</Text>}
                {errorCode !== null && (
                  <Text style={styles.errorText}>{t[errorKey(errorCode)]}</Text>
                )}

                <View style={styles.actions}>
                  <Pressable
                    style={[styles.saveBtn, (saving || storeId === '') && styles.saveBtnDisabled]}
                    onPress={handleSave}
                    disabled={saving || storeId === ''}
                    accessibilityRole="button"
                    accessibilityLabel={saving ? t.apSaving : t.apSave}
                    accessibilityState={{ disabled: saving || storeId === '' }}
                  >
                    <Text style={styles.saveBtnText}>{saving ? t.apSaving : t.apSave}</Text>
                  </Pressable>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={handleClose}
                    accessibilityRole="button"
                    accessibilityLabel={t.a11yCloseWithoutSaving}
                  >
                    <Text style={styles.cancelBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
};
