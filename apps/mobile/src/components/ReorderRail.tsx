import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, RADII, SPACING, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { CustomerStackParamList } from '@/navigation/types';

interface ReorderSuggestion {
  product_id: string;
  name: string;
  unit_label: string;
  image_url: string | null;
  price_paise: number;
  mrp_paise: number;
  store_id: string;
  store_name: string;
  store_product_id: string;
  qty: number;
  times_ordered: number;
  days_since: number;
  cadence_days: number;
}

/**
 * "Buy it again" rail driven by the customer's own purchase cadence
 * (customer_reorder_reminders RPC, migration 065). Only rendered when the
 * backend returns at least one due product, so first-time customers see no
 * empty chrome.
 */
export default function ReorderRail() {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const language = useAppStore((s) => s.language);
  const cartStoreId = useAppStore((s) => s.cartStoreId);
  const addToCart = useAppStore((s) => s.addToCart);
  const isGuest = useAppStore((s) => s.userId === null);
  const [items, setItems] = useState<ReorderSuggestion[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isGuest || !isSupabaseConfigured()) return;
    const { data, error } = await supabase.rpc('customer_reorder_reminders', {
      p_limit: 8,
    });
    if (error) return; // silent: this rail is best-effort
    if (Array.isArray(data)) setItems(data as ReorderSuggestion[]);
  }, [isGuest]);

  useEffect(() => {
    void load();
  }, [load]);

  if (items.length === 0) return null;

  const handleAdd = (item: ReorderSuggestion) => {
    const result = addToCart({
      productId: item.product_id,
      storeId: item.store_id,
      storeName: item.store_name,
      name: item.name,
      unitLabel: item.unit_label,
      unitPricePaise: item.price_paise,
      mrpPaise: item.mrp_paise,
      imageUrl: item.image_url,
    });
    setNotice(
      result.switchedStore ? 'Cart cleared — reorder from this store' : `${item.name} added`,
    );
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: SURFACE_CREAM.textPrimary }]}>Buy it again</Text>
          <Text style={styles.subtitle}>Based on your usual restock rhythm</Text>
        </View>
        {cartStoreId !== null && notice !== null ? (
          <Text style={styles.notice} numberOfLines={1}>
            {notice}
          </Text>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
      >
        {items.map((item) => (
          <Pressable
            key={item.product_id}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Reorder {x0}', language, { x0: item.name })}
            onPress={() =>
              navigation.navigate('ProductDetail', {
                product: {
                  product_id: item.product_id,
                  store_id: item.store_id,
                  store_name: item.store_name,
                  name: item.name,
                  unit_label: item.unit_label,
                  mrp_paise: item.mrp_paise,
                  selling_price_paise: item.price_paise,
                  available_to_sell: 1,
                  image_url: item.image_url,
                },
              })
            }
            style={styles.card}
          >
            <View style={styles.art}>
              {item.image_url !== null ? (
                <Image
                  source={{ uri: item.image_url }}
                  style={styles.artImg}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              ) : (
                <Ionicons name="bag-handle-outline" size={26} color={BRAND_COLORS.charcoalBlack} />
              )}
            </View>
            <Text style={styles.due} numberOfLines={1}>
              {translateTemplate('{days} d since last', language, {
                days: Math.max(1, Math.round(item.days_since)),
              })}
            </Text>
            <Text style={styles.name} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={styles.unit}>{item.unit_label}</Text>
            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatPaise(item.price_paise)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Add {x0} to cart', language, {
                  x0: item.name,
                })}
                onPress={() => handleAdd(item)}
                hitSlop={8}
                style={styles.addBtn}
              >
                <Ionicons name="add" size={18} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.lg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.screenPadding,
    gap: SPACING.sm,
  },
  title: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '900' },
  subtitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_CREAM.textMuted,
    marginTop: 2,
  },
  notice: {
    fontSize: 10,
    fontWeight: '800',
    color: BRAND_COLORS.charcoalBlack,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: 130,
  },
  rail: {
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  card: {
    width: 150,
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    padding: SPACING.sm,
  },
  art: {
    height: 64,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_CREAM.canvasLowest,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  artImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  due: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: SURFACE_CREAM.textMuted,
    marginTop: 6,
    textTransform: 'uppercase',
  },
  name: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
    marginTop: 2,
    minHeight: 32,
  },
  unit: {
    fontSize: 10,
    color: SURFACE_CREAM.textMuted,
    marginTop: 1,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  price: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
  },
  addBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
