import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAppStore } from '@/store/useAppStore';
import type { TranslationDictionary } from '@/i18n';
import { BRAND_COLORS, RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import { CARD_RADIUS, CARD_SHADOW, TABULAR, WARM } from '@zaff-it/shared/warm';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { thumbPlan } from '@/features/catalogue/thumbPlan';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { mergeRecommendedCatalogue, type StoreCatalogItemLike } from './storeRecommendations';

interface Props<T extends StoreCatalogItemLike> {
  storeId: string;
  catalogRows: readonly T[];
  isOwnStore: boolean;
  onQuickAdd: (row: T) => void;
  onOpenProduct: (row: T) => void;
  t: TranslationDictionary;
}

export function StoreRecommendedRail<T extends StoreCatalogItemLike>({
  storeId,
  catalogRows,
  isOwnStore,
  onQuickAdd,
  onOpenProduct,
  t,
}: Props<T>): React.ReactElement | null {
  const userId = useAppStore((s) => s.userId);
  const [rpcRows, setRpcRows] = useState<unknown>([]);

  useEffect(() => {
    if (!storeId || !userId || !isSupabaseConfigured() || catalogRows.length === 0) {
      setRpcRows([]);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_recommended_products', {
          p_store_id: storeId,
          p_limit: 6,
        });
        if (alive && !error) {
          setRpcRows(data ?? []);
        }
      } catch {
        /* non-fatal: hide rail on error */
      }
    })();
    return () => {
      alive = false;
    };
  }, [storeId, userId, catalogRows.length]);

  const picks = useMemo(
    () => mergeRecommendedCatalogue(rpcRows, catalogRows, 6),
    [rpcRows, catalogRows],
  );

  if (picks.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <ZaffyMark size={15} color={WARM.goldInk} />
        <Text style={styles.title}>{t.sdRecommendedTitle}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        decelerationRate="fast"
      >
        {picks.map(({ item, repeatPurchase }) => {
          const plan = thumbPlan(item.name, item.image_url, catalogueArtFor);
          return (
            <View key={item.product_id} style={[styles.card, CARD_SHADOW]}>
              <Pressable
                onPress={() => onOpenProduct(item)}
                accessibilityRole="button"
                accessibilityLabel={item.name}
              >
                {plan.kind === 'photo' ? (
                  <ExpoImage
                    source={{ uri: plan.uri }}
                    style={styles.thumb}
                    contentFit="cover"
                    transition={100}
                  />
                ) : plan.kind === 'art' ? (
                  <View style={[styles.thumb, styles.thumbStage]}>
                    <ExpoImage source={plan.asset} style={styles.thumbArt} contentFit="contain" />
                  </View>
                ) : (
                  <View style={[styles.thumb, styles.thumbStage]}>
                    <Text style={styles.thumbGlyph}>{plan.glyph}</Text>
                  </View>
                )}
                {repeatPurchase ? (
                  <View style={styles.repeatTag}>
                    <Text style={styles.repeatText} numberOfLines={1}>
                      {t.sdOrderedAgainTag}
                    </Text>
                  </View>
                ) : null}
                <Text style={styles.name} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={styles.unit} numberOfLines={1}>
                  {item.unit_label}
                </Text>
              </Pressable>
              <View style={styles.footer}>
                <Text style={[styles.price, TABULAR]}>{formatPaise(item.selling_price_paise)}</Text>
                <Pressable
                  onPress={() => onQuickAdd(item)}
                  disabled={isOwnStore}
                  accessibilityState={{ disabled: isOwnStore }}
                  accessibilityRole="button"
                  accessibilityLabel={t.homeAddLabel}
                  style={[styles.addBtn, isOwnStore ? styles.addDisabled : null]}
                >
                  <Ionicons name="add" size={18} color={WARM.ink} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: SPACING.md },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: SPACING.xs,
  },
  title: { ...TYPOGRAPHY.titleMd, color: WARM.ink, fontWeight: '800' },
  rail: { gap: SPACING.sm, paddingVertical: 4 },
  card: {
    width: 144,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    borderRadius: CARD_RADIUS,
    padding: SPACING.sm,
    gap: 4,
  },
  thumb: {
    width: '100%',
    height: 78,
    borderRadius: RADII.md,
    marginBottom: 4,
    backgroundColor: WARM.canvas,
  },
  thumbStage: { alignItems: 'center', justifyContent: 'center' },
  thumbArt: { width: '78%', height: '78%' },
  thumbGlyph: { fontSize: 26, lineHeight: 34 },
  repeatTag: {
    alignSelf: 'flex-start',
    backgroundColor: WARM.mintBg,
    borderRadius: RADII.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginBottom: 2,
  },
  repeatText: { ...TYPOGRAPHY.captionMin, color: WARM.mintInk, fontWeight: '800' },
  name: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '700', minHeight: 34 },
  unit: { ...TYPOGRAPHY.captionMin, color: WARM.muted },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  price: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '900' },
  addBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addDisabled: { opacity: 0.35 },
});
