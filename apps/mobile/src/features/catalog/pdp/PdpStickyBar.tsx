/**
 * Sticky Elevated White Bottom Action Bar (v2.0 Screen 3):
 * Left rounded `− qty +` stepper, right wide Obsidian button with Gold text
 * `"Add to Basket • ₹215"` (or `"View Basket • ₹215"` once added).
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  qty: number;
  inCartQty: number;
  priceLabel: string;
  outOfStock: boolean;
  alerted: boolean;
  addLabel: string;
  viewBasketLabel: string;
  addA11y: string;
  /** Read aloud once the CTA has become "View Basket" — the label must follow the verb. */
  viewBasketA11y?: string;
  notifyLabel: string;
  alertOnLabel: string;
  decA11y: string;
  incA11y: string;
  onAdd: () => void;
  onViewBasket: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  onToggleAlert: () => void;
};

export const PdpStickyBar: React.FC<Props> = ({
  qty,
  inCartQty,
  priceLabel,
  outOfStock,
  alerted,
  addLabel,
  viewBasketLabel,
  addA11y,
  viewBasketA11y,
  notifyLabel,
  alertOnLabel,
  decA11y,
  incA11y,
  onAdd,
  onViewBasket,
  onIncrement,
  onDecrement,
  onToggleAlert,
}) => {
  if (outOfStock) {
    return (
      <View style={styles.bar}>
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
      </View>
    );
  }

  const displayQty = inCartQty > 0 ? inCartQty : qty;
  const ctaLabel =
    inCartQty > 0 ? `${viewBasketLabel} • ${priceLabel}` : `${addLabel} • ${priceLabel}`;

  return (
    <View style={styles.bar}>
      <View style={styles.barStepper}>
        <Pressable
          onPress={onDecrement}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          accessibilityRole="button"
          accessibilityLabel={decA11y}
          style={styles.barStepBtn}
        >
          <Ionicons
            name={inCartQty === 1 ? 'trash-outline' : 'remove'}
            size={16}
            color={WARM.ink}
          />
        </Pressable>
        <Text style={styles.barStepQty} allowFontScaling={false}>
          {displayQty}
        </Text>
        <Pressable
          onPress={onIncrement}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          accessibilityRole="button"
          accessibilityLabel={incA11y}
          style={styles.barStepBtn}
        >
          <Ionicons name="add" size={16} color={WARM.ink} />
        </Pressable>
      </View>

      <Pressable
        onPress={inCartQty > 0 ? onViewBasket : onAdd}
        accessibilityRole="button"
        /* The visible verb flips to "View Basket" once the line is in the basket;
           the spoken label used to stay on "Add to Basket", so VoiceOver offered
           the add action and delivered a navigation. */
        accessibilityLabel={inCartQty > 0 ? (viewBasketA11y ?? addA11y) : addA11y}
        style={styles.barCta}
      >
        <Ionicons
          name={inCartQty > 0 ? 'bag-check-outline' : 'bag-add-outline'}
          size={18}
          color={BRAND_COLORS.goldenYellow}
        />
        <Text style={styles.barCtaText} numberOfLines={1}>
          {ctaLabel}
        </Text>
      </Pressable>
    </View>
  );
};
