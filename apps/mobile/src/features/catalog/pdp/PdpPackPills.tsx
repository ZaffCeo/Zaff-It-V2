/**
 * Pack sizes as pills, in one horizontal row, no thumbnails and no checkmarks.
 *
 * The old control was a single bordered card containing a 44 px product image, a
 * tick and a price — one card, permanently "selected", for a product with exactly
 * one pack size. It looked like a choice and offered none. The row below shows
 * every real sibling pack of the same item, and a product with one size gets one
 * pill (which is the truth, and reads as a fact rather than as a broken control).
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { PressableScale } from '@/shared/ui';
import { SPACING } from '@zaff-it/shared/tokens';
import type { PackOption } from './pdpModel';
import { styles } from './pdpStyles';

type Props = {
  title: string;
  options: readonly PackOption[];
  selectedId: string;
  onSelect: (option: PackOption) => void;
  formatPrice: (paise: number) => string;
  labelFor: (option: PackOption) => string;
};

export const PdpPackPills: React.FC<Props> = ({
  title,
  options,
  selectedId,
  onSelect,
  formatPrice,
  labelFor,
}) => (
  <>
    <Text
      style={[
        styles.sectionTitle,
        { paddingHorizontal: SPACING.screenPadding, marginTop: SPACING.xl },
      ]}
    >
      {title}
    </Text>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.packRow, { paddingLeft: SPACING.screenPadding }]}
    >
      {options.map((option) => {
        const active = option.productId === selectedId;
        const soldOut = option.availableToSell <= 0;
        return (
          <PressableScale
            key={`${option.productId}-${option.unitLabel}`}
            onPress={() => onSelect(option)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: soldOut }}
            accessibilityLabel={`${labelFor(option)} ${formatPrice(option.sellingPricePaise)}`}
            style={[
              styles.packPill,
              active && styles.packPillActive,
              soldOut && styles.packPillOff,
            ]}
          >
            {/* The design's chips read "250 g · ₹22": the size and what it costs on
                one line, so choosing a pack is one comparison. Two Text nodes in a
                row wrap the price onto a second line as soon as the pill is narrow —
                one Text with `numberOfLines={1}` cannot. */}
            <Text
              numberOfLines={1}
              style={[styles.packPillText, active && styles.packPillTextActive]}
            >
              {labelFor(option)}{' '}
              <Text style={[styles.packPillPrice, active && styles.packPillPriceActive]}>
                · {formatPrice(option.sellingPricePaise)}
              </Text>
            </Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  </>
);
