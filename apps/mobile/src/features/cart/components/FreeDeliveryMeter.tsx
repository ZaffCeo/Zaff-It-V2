/**
 * The free-delivery meter — "₹41 more for free delivery", on the cart.
 *
 * Reference study (see `docs/design/dribbble-references.md`): every grocery UI
 * in the Dribbble set carries one of these, and the good ones share three
 * traits — the number left is the loudest thing in the card, the bar is a *fill*
 * not a stripe pattern, and the unlocked state is visually different rather than
 * the same bar at 100%.
 *
 * What this deliberately does not do: bounce, pulse or loop. Per the motion
 * contract this is the `goal` recipe — 200 ms, spring settle, and it only
 * celebrates when it is full.
 */
import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { translateTemplate } from '@/i18n/phrases';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import {
  APP_THEME,
  BRAND_FAMILY,
  CARD,
  INK,
  NUMERIC,
  RADII,
  RADIUS_ROLE,
  SPRING,
  TYPE_FLOOR,
} from '@zaff-it/shared/tokens';
import { deliveryGoal } from '@zaff-it/shared/pricing/deliveryGoal';

export interface FreeDeliveryMeterProps {
  subtotalPaise: number;
  /** Surface family of the screen it sits on. */
  surface?: typeof APP_THEME.cream;
}

export const FreeDeliveryMeter: React.FC<FreeDeliveryMeterProps> = ({
  subtotalPaise,
  surface = APP_THEME.cream,
}) => {
  const goal = deliveryGoal(subtotalPaise);
  const language = useAppStore((s) => s.language);
  /* Lazy-initialised once. `useRef(new …).current` reads a ref during render,
   * which the hooks rule (rightly) rejects; a state initialiser does not. */
  const [fill] = useState(() => new Animated.Value(goal.progress));

  useEffect(() => {
    Animated.spring(fill, {
      toValue: goal.progress,
      useNativeDriver: true,
      damping: SPRING.settle.damping,
      stiffness: SPRING.settle.stiffness,
      mass: SPRING.settle.mass,
    }).start();
  }, [fill, goal.progress]);

  const unlocked = goal.unlocked;

  return (
    <View
      style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.creamBorder }]}
      accessibilityRole="summary"
      accessibilityLabel={
        unlocked
          ? 'Free delivery unlocked'
          : `Add ${formatPaise(goal.remainingPaise)} more for ${
              goal.nextFeePaise === 0 ? 'free delivery' : 'cheaper delivery'
            }`
      }
    >
      <View style={styles.headRow}>
        <Text style={[styles.title, { color: surface.textPrimary }]}>
          {unlocked ? 'Free delivery unlocked' : 'Delivery'}
        </Text>
        <Text style={[styles.fee, { color: unlocked ? BRAND_FAMILY.brandText : INK.secondary }]}>
          {unlocked ? 'FREE' : formatPaise(goal.feePaise)}
        </Text>
      </View>

      {!unlocked && goal.remainingPaise > 0 ? (
        <Text style={[styles.hint, { color: surface.textMuted }]}>
          <Text style={[styles.amount, { color: surface.textPrimary }]}>
            {formatPaise(goal.remainingPaise)}
          </Text>
          {goal.nextFeePaise === 0
            ? ' more for free delivery'
            : ` more and delivery drops to ${formatPaise(goal.nextFeePaise ?? 0)}`}
        </Text>
      ) : null}

      <View
        style={[styles.track, { backgroundColor: surface.surface2 }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(goal.progress * 100) }}
      >
        <Animated.View
          style={[
            styles.fill,
            {
              backgroundColor: unlocked ? BRAND_FAMILY.brandDeep : BRAND_FAMILY.brand,
              /* scaleX keeps this on the UI thread; width would drop frames.
               * transformOrigin anchors the growth to the left edge. */
              transform: [{ scaleX: fill }],
              transformOrigin: 'left',
            },
          ]}
        />
      </View>

      {!unlocked && goal.savesPaise > 0 ? (
        <Text style={[styles.saves, { color: surface.textMuted }]}>
          {translateTemplate('You save {x0} on delivery', language, {
            x0: formatPaise(goal.savesPaise),
          })}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS_ROLE.card,
    borderWidth: CARD.flat.borderWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  fee: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: NUMERIC.fontVariant,
  },
  hint: {
    fontSize: Math.max(TYPE_FLOOR, 12),
    lineHeight: 17,
  },
  amount: {
    fontWeight: '800',
    fontVariant: NUMERIC.fontVariant,
  },
  track: {
    height: 6,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    width: '100%',
    borderRadius: RADII.full,
  },
  saves: {
    fontSize: TYPE_FLOOR,
  },
});
