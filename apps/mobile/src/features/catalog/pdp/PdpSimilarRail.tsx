/**
 * "More from this shelf" — real products from the same category, priced from
 * their own live offer, each with its own add button.
 *
 * This is the section that matters most when the item you opened is out of stock:
 * the old page ended at a disabled button and a dead end. Now the shopper can buy
 * the thing next to it without going back.
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/LocalizedText';
import { SPACING } from '@zaff-it/shared/tokens';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

export type RailItem = {
  productId: string;
  /** The shop that fulfils it — routing detail, never rendered. */
  storeId: string;
  storeName?: string;
  name: string;
  unitLabel: string;
  sellingPricePaise: number;
  mrpPaise: number;
  imageUrl: string | null;
  availableToSell: number;
};

type Props = {
  title: string;
  items: readonly RailItem[];
  onOpen: (item: RailItem) => void;
  onAdd: (item: RailItem) => void;
  formatPrice: (paise: number) => string;
  addLabel: string;
};

export const PdpSimilarRail: React.FC<Props> = ({
  title,
  items,
  onOpen,
  onAdd,
  formatPrice,
  addLabel,
}) => {
  if (items.length === 0) return null;
  return (
    <View style={{ marginTop: SPACING.xl }}>
      <Text style={[styles.sectionTitle, { paddingHorizontal: SPACING.screenPadding }]}>
        {title}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.rail, { paddingLeft: SPACING.screenPadding }]}
      >
        {items.map((item) => {
          const art = catalogueArtFor(item.name);
          return (
            <Pressable
              key={item.productId}
              onPress={() => onOpen(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name} ${item.unitLabel}`}
              style={styles.railCard}
            >
              <View style={styles.railArt}>
                {item.imageUrl || art ? (
                  <Image
                    source={item.imageUrl ? { uri: item.imageUrl } : art}
                    style={styles.railArt}
                    contentFit="contain"
                    transition={140}
                  />
                ) : (
                  <View
                    style={[styles.railArt, { alignItems: 'center', justifyContent: 'center' }]}
                  >
                    <Text style={{ color: WARM.muted, fontSize: 12 }}>{item.unitLabel}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.railName} numberOfLines={2}>
                {item.name}
              </Text>
              {/* Only when the name does not already end in the size — otherwise
               * the card says "Guava 1 kg" and then "1 kg" again. */}
              {item.name.toLowerCase().includes(item.unitLabel.toLowerCase()) ? null : (
                <Text style={styles.railUnit}>{item.unitLabel}</Text>
              )}
              <View style={styles.railFooter}>
                <Text style={styles.railPrice}>{formatPrice(item.sellingPricePaise)}</Text>
                <Pressable
                  onPress={() => onAdd(item)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${addLabel} ${item.name}`}
                  style={styles.railAdd}
                >
                  <Text style={styles.railAddText}>{addLabel}</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};
