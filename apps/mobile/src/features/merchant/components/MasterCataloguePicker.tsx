/**
 * Master catalogue picker — the seller's ready-made shelf, images included.
 *
 * The platform owns every product and every photograph in the master catalogue.
 * This control lists them (`get_master_catalogue`) so a seller sets up a shelf by
 * *choosing*, not by typing a name and hoping for a photo. Picking a row prefills
 * name, pack, MRP, price and category; because `merchant_create_product`
 * find-or-creates on name + category, the shop's listing reuses the shared product
 * row — and therefore the same, cleared photograph — instead of inventing a second
 * row with no image. Every seller who picks "Amul Taaza" shows the same picture.
 *
 * Renders nothing when the master read is empty (offline, or a shop with no
 * network to the catalogue): the form still works free-form below.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, TextInput } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { formatPaise } from '@zaff-it/shared/money';
import { BRAND_COLORS, pickProductArt } from '@zaff-it/shared/tokens';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';

import type { MasterItem } from '../hooks/useAddProduct';
import { styles } from './addProductSheetStyles';

export interface MasterCataloguePickerProps {
  items: MasterItem[];
  selectedId: string | null;
  onSelect: (item: MasterItem | null) => void;
  disabled?: boolean;
}

export const MasterCataloguePicker: React.FC<MasterCataloguePickerProps> = ({
  items,
  selectedId,
  onSelect,
  disabled = false,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === '') return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        (item.brand ?? '').toLowerCase().includes(needle) ||
        item.category_name.toLowerCase().includes(needle),
    );
  }, [items, query]);

  if (items.length === 0) return null;

  return (
    <View style={styles.dishTextCol}>
      <Text style={styles.label}>{t.apMasterPick}</Text>
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder={t.apMasterSearch}
        autoCapitalize="none"
        accessibilityLabel={t.apMasterSearch}
      />
      {filtered.length === 0 ? (
        <Text style={styles.dishEmpty}>{t.apMasterEmpty}</Text>
      ) : (
        <ScrollView style={styles.dishList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {filtered.map((item) => {
            const active = selectedId === item.product_id;
            const subtitle = `${item.unit_label} · ${formatPaise(item.selling_price_paise)}`;
            /* Same resolution as the product cards: a stored URL wins, else the
               bundled photograph for this name — so a seller sees the real picture
               before they list it. */
            const imageUrl =
              typeof item.image_url === 'string' && item.image_url.length > 0
                ? item.image_url
                : null;
            const localArt = imageUrl ? null : catalogueArtFor(item.name);
            return (
              <TouchableOpacity
                key={item.product_id}
                style={[styles.dishRow, active && styles.dishRowActive]}
                onPress={() => onSelect(active ? null : item)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={`${t.apMasterPick} ${item.name}`}
                accessibilityState={{ selected: active, disabled }}
              >
                {imageUrl || localArt ? (
                  <Image
                    source={imageUrl ? { uri: imageUrl } : localArt}
                    style={styles.dishThumb}
                    contentFit="cover"
                    recyclingKey={item.product_id}
                    cachePolicy="memory-disk"
                    transition={null}
                  />
                ) : (
                  <View style={[styles.dishThumb, styles.dishGlyphWrap]}>
                    <Text style={styles.dishGlyph}>{pickProductArt(item.name)}</Text>
                  </View>
                )}
                <View style={styles.dishTextCol}>
                  <Text style={styles.dishName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.dishUnit} numberOfLines={1}>
                    {subtitle}
                  </Text>
                </View>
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
