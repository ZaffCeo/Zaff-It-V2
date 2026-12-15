/**
 * The bar that never scrolls away: what you are buying, for how much, and the one
 * action that matters.
 *
 * Out of stock is a *different action*, not a greyed-out one. A disabled button
 * tells a customer "no" and then leaves them on a page with nothing to do; the
 * bell at least records the interest, and the page tells them when it can be
 * honoured (see `restockAlert.ts` — it is a device-local reminder, honestly
 * labelled as one, not a push notification this app cannot send).
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { QuantityStepper } from '@/shared/ui';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  unitLabel: string;
  priceLabel: string;
  inCartQty: number;
  outOfStock: boolean;
  alerted: boolean;
  addLabel: string;
  addA11y: string;
  notifyLabel: string;
  alertOnLabel: string;
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  onToggleAlert: () => void;
};

export const PdpStickyBar: React.FC<Props> = ({
  unitLabel,
  priceLabel,
  inCartQty,
  outOfStock,
  alerted,
  addLabel,
  addA11y,
  notifyLabel,
  alertOnLabel,
  onAdd,
  onIncrement,
  onDecrement,
  onToggleAlert,
}) => (
  <View style={styles.bar}>
    <View style={styles.barLeft}>
      <Text style={styles.barUnit}>{unitLabel}</Text>
      <Text style={styles.barPrice}>{priceLabel}</Text>
    </View>

    {outOfStock ? (
      <Pressable
        onPress={onToggleAlert}
        accessibilityRole="button"
        accessibilityLabel={alerted ? alertOnLabel : notifyLabel}
        accessibilityState={{ selected: alerted }}
        style={styles.barNotify}
      >
        <Ionicons
          name={alerted ? 'notifications' : 'notifications-outline'}
          size={18}
          color={alerted ? WARM.cta : WARM.ink}
        />
        <Text style={[styles.barNotifyText, alerted && { color: WARM.cta }]}>
          {alerted ? alertOnLabel : notifyLabel}
        </Text>
      </Pressable>
    ) : inCartQty > 0 ? (
      <QuantityStepper qty={inCartQty} onIncrement={onIncrement} onDecrement={onDecrement} />
    ) : (
      <Pressable
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel={addA11y}
        style={styles.barCta}
      >
        <Ionicons name="add" size={20} color={WARM.surface} />
        <Text style={styles.barCtaText}>{addLabel}</Text>
      </Pressable>
    )}
  </View>
);
