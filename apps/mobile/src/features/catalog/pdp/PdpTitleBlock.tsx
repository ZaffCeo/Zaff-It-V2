/**
 * Title, one subtitle line, one price row.
 *
 * The subtitle is `<pack> · <what it is>` — the pack size the customer is
 * choosing, then the one thing that helps them decide (the category, or the brand
 * when the category is already obvious from the name). The old screen printed the
 * category twice, once as a floating pill on the photo and once as a chip under
 * the title, so the first two things read about a guava were both "Fruits &
 * Vegetables".
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  name: string;
  subtitle: string;
  priceLabel: string;
  mrpLabel: string | null;
  qualityLabel: string;
  /** "₹5 less than on 14 Nov" — only when the last change really was a drop. */
  dropLabel?: string | null;
};

export const PdpTitleBlock: React.FC<Props> = ({
  name,
  subtitle,
  priceLabel,
  mrpLabel,
  qualityLabel,
  dropLabel,
}) => (
  <View style={styles.titleBlock}>
    <Text style={styles.title}>{name}</Text>
    <Text style={styles.subtitle}>{subtitle}</Text>
    <View style={styles.priceRow}>
      <Text style={styles.price}>{priceLabel}</Text>
      {mrpLabel ? <Text style={styles.mrp}>{mrpLabel}</Text> : null}
      <View style={styles.qualityBadge}>
        <Ionicons name="shield-checkmark" size={13} color={WARM.cta} />
        <Text style={styles.qualityText}>{qualityLabel}</Text>
      </View>
    </View>
    {dropLabel ? (
      <View style={styles.dropRow}>
        <Ionicons name="trending-down" size={13} color={WARM.leaf} />
        <Text style={styles.dropText}>{dropLabel}</Text>
      </View>
    ) : null}
  </View>
);
