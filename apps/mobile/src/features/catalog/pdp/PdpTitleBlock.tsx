/**
 * Title, metadata row (Veg dot + Mint discount pill + rating/ETA pill), subtitle, and price row.
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import type { DietaryMark } from '@zaff-it/shared/types';
import { DietMark } from '@/features/catalogue/components/DietMark';
import { styles } from './pdpStyles';

type Props = {
  name: string;
  subtitle: string;
  priceLabel: string;
  mrpLabel: string | null;
  saveLabel: string | null;
  offerPercent: number;
  dietary: DietaryMark | null;
  ratingLabel: string | null;
  dropLabel?: string | null;
};

export const PdpTitleBlock: React.FC<Props> = ({
  name,
  subtitle,
  priceLabel,
  mrpLabel,
  saveLabel,
  offerPercent,
  dietary,
  ratingLabel,
  dropLabel,
}) => (
  <View style={styles.titleBlock}>
    <View style={styles.metaRow}>
      {dietary ? <DietMark dietary={dietary} size={13} /> : null}
      {offerPercent > 0 ? (
        <View style={styles.metaOfferBadge}>
          <Text style={styles.metaOfferText}>{`${offerPercent}% OFF`}</Text>
        </View>
      ) : null}
      {ratingLabel ? (
        <View style={styles.metaRatingBadge}>
          <Ionicons name="star" size={12} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.metaRatingText}>{ratingLabel}</Text>
        </View>
      ) : null}
    </View>

    <Text style={styles.title}>{name}</Text>
    <Text style={styles.subtitle}>{subtitle}</Text>

    <View style={styles.priceRow}>
      <Text style={styles.price}>{priceLabel}</Text>
      {mrpLabel ? <Text style={styles.mrp}>{mrpLabel}</Text> : null}
      {saveLabel ? (
        <View style={styles.saveBadge}>
          <Text style={styles.saveText}>{saveLabel}</Text>
        </View>
      ) : null}
    </View>

    {dropLabel ? (
      <View style={styles.dropRow}>
        <Ionicons name="trending-down" size={13} color={styles.dropText.color} />
        <Text style={styles.dropText}>{dropLabel}</Text>
      </View>
    ) : null}
  </View>
);
