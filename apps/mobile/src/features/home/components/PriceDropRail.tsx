/**
 * Price drops — the home rail backed by `get_price_drops(limit)` (migration 181).
 *
 * Every card is the standard rail card plus its "₹X less" chip, so the Add
 * button, stepper and product sheet behave the same as in every other rail.
 * Rendered only when it has at least one card — an empty rail is worse than no
 * rail.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { CompactProductCard } from '@/features/home/components/CompactProductCard';
import type { ProductCardCartLine } from '@/features/home/components/ProductCard';
import type { PriceDropCard } from '@/features/home/priceDrops';
import { RAIL_CARD_W, RAIL_GAP, styles } from '@/features/home/homeStyles';
import { SectionHead } from './SectionHead';

export interface PriceDropRailProps {
  items: PriceDropCard[];
  cartLine: (productId: string) => ProductCardCartLine | undefined;
  onAdd: (item: CatalogueProduct) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CatalogueProduct) => void;
  title: string;
  subtitle: string;
  surface?: typeof SURFACE_CREAM;
}

export const PriceDropRail: React.FC<PriceDropRailProps> = ({
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  title,
  subtitle,
  surface = SURFACE_CREAM,
}) =>
  items.length === 0 ? null : (
    <View style={styles.rowSection}>
      <SectionHead
        title={title}
        subtitle={subtitle}
        icon="trending-down-outline"
        surface={surface}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowScroll}
        snapToInterval={RAIL_CARD_W + RAIL_GAP}
        snapToAlignment="start"
        decelerationRate="fast"
      >
        {items.map(({ product, lessRupees }) => (
          <View key={product.product_id} style={styles.rowCardWrap}>
            <CompactProductCard
              item={product}
              inCart={cartLine(product.product_id)}
              onAdd={onAdd}
              onChangeQuantity={onChangeQuantity}
              onOpenDetail={onOpenDetail}
              priceDropRupees={lessRupees}
              surface={surface}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
