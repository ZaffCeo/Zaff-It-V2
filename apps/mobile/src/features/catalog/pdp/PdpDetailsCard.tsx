/**
 * One white card: a short, human paragraph and — when expanded — the facts we
 * actually hold (`brand`, `pack`, `category`), closing on the promise line the
 * design draws in green.
 *
 * The founder's two screens are one card in two states, not two cards: closed it is
 * "Product Details" with a two-line description; open it is the same title over a
 * label/value table and `✓ Quality Assured • Easy Returns`. The design's table also
 * carries Shelf Life / Origin / Storage, which this app has no data for yet — the
 * rows arrive as props, so those three slot in the day the content lands.
 *
 * The paragraph's second half used to be the checkout's error string copied into
 * a customer-facing panel ("If stock runs short at checkout, the order stops and
 * tells you how many are left"). True, and written for a support engineer. It is
 * gone; what remains is what a shopper wants to know before buying food.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

export type DetailRow = { label: string; value: string };

type Props = {
  title: string;
  description: string | null;
  rows: readonly DetailRow[];
  /** The green line under the table: "Quality Assured • Easy Returns". */
  promise: string;
  /** Where the facts above came from, in the shopper's words. Null when the pack
   *  has not been read yet — an unsourced claim is worse than no footnote. */
  footnote?: string | null;
  open: boolean;
  onToggle: () => void;
  toggleLabel: string;
};

export const PdpDetailsCard: React.FC<Props> = ({
  title,
  description,
  rows,
  promise,
  footnote,
  open,
  onToggle,
  toggleLabel,
}) => (
  <View style={[styles.card, { marginTop: SPACING.xl }]}>
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={toggleLabel}
      accessibilityState={{ expanded: open }}
      style={styles.cardHead}
    >
      <Text style={styles.cardTitle}>{title}</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={WARM.muted} />
    </Pressable>
    {description ? (
      <Text style={styles.cardBody} numberOfLines={open ? undefined : 2}>
        {description}
      </Text>
    ) : null}
    {open ? (
      <>
        <View style={styles.facts}>
          {rows.map((row) => (
            <View key={row.label} style={styles.factRow}>
              <Text style={styles.factLabel}>{row.label}</Text>
              <Text style={styles.factValue}>{row.value}</Text>
            </View>
          ))}
        </View>
        {footnote ? (
          <Text style={styles.factFootnote} numberOfLines={2}>
            {footnote}
          </Text>
        ) : null}
        <View style={styles.factPromise}>
          <Ionicons name="checkmark-circle" size={15} color={WARM.cta} />
          <Text style={styles.factPromiseText} numberOfLines={2}>
            {promise}
          </Text>
        </View>
      </>
    ) : null}
  </View>
);
