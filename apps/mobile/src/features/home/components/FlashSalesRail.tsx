import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { FLAGS } from '@/core/flags/flagNames';
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import type { CatalogueProduct } from '@/features/home/homeData';
import type { TranslationDictionary } from '@/i18n';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import { CARD_RADIUS, CARD_SHADOW, TABULAR, WARM } from '@zaff-it/shared/warm';
import {
  collectFlashStoreProductIds,
  matchFlashSaleProducts,
  parseFlashSaleWindows,
  type FlashSaleWindow,
} from '../flashSales';
import { SectionHead } from './SectionHead';

interface Props {
  products: readonly CatalogueProduct[];
  onAddToBasket: (item: CatalogueProduct) => void;
  onOpenProduct: (item: CatalogueProduct) => void;
  t: TranslationDictionary;
  surface: typeof SURFACE_CREAM;
}

export const FlashSalesRail: React.FC<Props> = ({
  products,
  onAddToBasket,
  onOpenProduct,
  t,
  surface,
}) => {
  const flags = useFeatureFlags();
  const flashEnabled = flags.isEnabled(FLAGS.flashSales);
  const [windows, setWindows] = useState<FlashSaleWindow[]>([]);
  const [spMap, setSpMap] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    if (!flashEnabled || !isSupabaseConfigured()) {
      setWindows([]);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_active_flash_sales');
        if (!alive || error) return;
        const parsed = parseFlashSaleWindows(data);
        setWindows(parsed);
        const spIds = collectFlashStoreProductIds(parsed);
        if (spIds.length === 0) return;
        const { data: spRows } = await supabase
          .from('store_products')
          .select('id,product_id')
          .in('id', spIds);
        if (!alive || !Array.isArray(spRows)) return;
        const nextMap = new Map<string, string>();
        for (const r of spRows as Array<{ id?: string; product_id?: string }>) {
          if (typeof r.id === 'string' && typeof r.product_id === 'string') {
            nextMap.set(r.id, r.product_id);
          }
        }
        setSpMap(nextMap);
      } catch {
        /* non-fatal: hide rail on error */
      }
    })();
    return () => {
      alive = false;
    };
  }, [flashEnabled]);

  const items = useMemo(
    () => (flashEnabled ? matchFlashSaleProducts(windows, products, spMap) : []),
    [flashEnabled, products, spMap, windows],
  );

  if (!flashEnabled || items.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionHead
        title={t.homeFlashSaleTitle}
        icon="flash-outline"
        surface={surface}
        trailing={
          <View style={styles.discountBadge}>
            <Text style={styles.discountText}>{t.homeFlashSaleBadge}</Text>
          </View>
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        decelerationRate="fast"
      >
        {items.map((item) => {
          const { product, discountPercent } = item;
          const art = catalogueArtFor(product.name);
          const src = product.image_url
            ? { uri: product.image_url }
            : (art ?? { uri: pickProductArt(product.name) });
          return (
            <Pressable
              key={product.product_id}
              onPress={() => onOpenProduct(product)}
              accessibilityRole="button"
              accessibilityLabel={product.name}
              style={[styles.card, CARD_SHADOW]}
            >
              <View style={styles.topRow}>
                <View style={styles.discountBadge}>
                  <Text style={styles.discountText}>{discountPercent}% OFF</Text>
                </View>
              </View>
              <Image source={src} style={styles.thumb} resizeMode="contain" />
              <Text style={styles.name} numberOfLines={2}>
                {product.name}
              </Text>
              <Text style={styles.unit} numberOfLines={1}>
                {product.unit_label}
              </Text>
              <View style={styles.priceRow}>
                <View>
                  <Text style={[styles.price, TABULAR]}>
                    {formatPaise(product.selling_price_paise)}
                  </Text>
                  {product.mrp_paise > product.selling_price_paise ? (
                    <Text style={[styles.mrp, TABULAR]}>{formatPaise(product.mrp_paise)}</Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => onAddToBasket(product)}
                  accessibilityRole="button"
                  accessibilityLabel={t.homeAddLabel}
                  style={styles.addBtn}
                >
                  <Ionicons name="add" size={18} color={WARM.ink} />
                </Pressable>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginBottom: SPACING.sm },
  rail: { paddingHorizontal: SPACING.screenPadding, gap: SPACING.sm, paddingVertical: 4 },
  card: {
    width: 148,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    borderRadius: CARD_RADIUS,
    padding: SPACING.sm,
    gap: 4,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  discountBadge: {
    backgroundColor: WARM.mintBg,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  discountText: { ...TYPOGRAPHY.captionMin, color: WARM.mintInk, fontWeight: '800' },
  thumb: { width: '100%', height: 80, alignSelf: 'center', marginVertical: 4 },
  name: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '700', minHeight: 34 },
  unit: { ...TYPOGRAPHY.captionMin, color: WARM.muted },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  price: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '900' },
  mrp: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.faint,
    textDecorationLine: 'line-through',
  },
  addBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
