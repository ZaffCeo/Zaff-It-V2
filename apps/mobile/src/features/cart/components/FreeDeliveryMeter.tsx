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
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import {
  APP_THEME,
  BRAND_FAMILY,
  INK,
  NUMERIC,
  RADII,
  SPACING,
  SPRING,
  TYPE_FLOOR,
} from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';
import { DELIVERY_RULE } from '@zaff-it/shared/pricing/deliveryFee';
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
  const t = getTranslation(language);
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
  const unlockedSavingsLabel = formatPaise(DELIVERY_RULE[0]?.feePaise ?? 3000, {
    trimZeros: true,
  });

  return (
    <View
      style={[
        styles.card,
        unlocked
          ? { backgroundColor: WARM.mintBg, borderColor: WARM.sandBorder }
          : { backgroundColor: WARM.surface, borderColor: WARM.sandBorder },
      ]}
      accessibilityRole="summary"
      accessibilityLabel={
        unlocked
          ? translateTemplate(t.cartFreeUnlockedSave, language, {
              amount: unlockedSavingsLabel,
            })
          : `Add ${formatPaise(goal.remainingPaise)} more for ${
              goal.nextFeePaise === 0 ? 'free delivery' : 'cheaper delivery'
            }`
      }
    >
      <View style={styles.headRow}>
        <View style={styles.titleRow}>
          {unlocked ? (
            <Ionicons name="checkmark-circle" size={18} color={WARM.mintDot} />
          ) : (
            <Ionicons name="bicycle-outline" size={17} color={WARM.ink} />
          )}
          <Text
            style={[styles.title, { color: unlocked ? WARM.mintInk : surface.textPrimary }]}
            numberOfLines={2}
          >
            {unlocked
              ? translateTemplate(t.cartFreeUnlockedSave, language, {
                  amount: unlockedSavingsLabel,
                })
              : t.deliveryFeeLabel}
          </Text>
        </View>
        {!unlocked ? (
          <Text style={[styles.fee, { color: INK.secondary }]}>{formatPaise(goal.feePaise)}</Text>
        ) : (
          <View style={styles.freeBadge}>
            <Text style={styles.freeBadgeText}>{t.freeLabel}</Text>
          </View>
        )}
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
        style={[styles.track, { backgroundColor: unlocked ? surface.surface1 : surface.surface2 }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(goal.progress * 100) }}
      >
        <Animated.View
          style={[
            styles.fill,
            {
              transform: [{ scaleX: fill }],
              transformOrigin: 'left',
            },
          ]}
        >
          <LinearGradient
            colors={
              unlocked
                ? ([WARM.mintDot, WARM.gold] as const)
                : ([BRAND_FAMILY.brand, WARM.gold] as const)
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>

      {!unlocked && goal.savesPaise > 0 ? (
        <Text style={[styles.saves, { color: WARM.mintInk }]}>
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
    borderRadius: CARD_RADIUS,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.md,
    gap: SPACING.sm,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  fee: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: NUMERIC.fontVariant,
  },
  freeBadge: {
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  freeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: WARM.mintInk,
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
    overflow: 'hidden',
  },
  saves: {
    fontSize: TYPE_FLOOR,
    fontWeight: '700',
  },
});
