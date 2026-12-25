/**
 * One tab in the notched bottom bar.
 *
 * ## States
 *
 * | state    | icon          | label           | behind icon+label     |
 * |----------|---------------|-----------------|-----------------------|
 * | active   | filled        | carbon `#121416`| warm cream capsule    |
 * | inactive | 1.8px outline | slate `#7A7E85` | none                  |
 *
 * ## The active capsule
 *
 * The active tab sits on a soft cream capsule that wraps both the icon and its
 * label (see `styles.capsule`). An earlier version glowed only behind the icon,
 * which made the active state read as "this icon is lit" rather than "this is the
 * tab you are on": the label — the part people actually read — stayed identical
 * across states. Wrapping both is what makes the selection legible at a glance on
 * a frosted bar, where a subtle icon glow is simply not enough contrast.
 *
 * The capsule is warm cream, not gold, and not a tint of the bar's own glass: the
 * disc already owns the gold in this bar, and a second saturated element in the
 * row splits attention away from it. Cream on frosted white is the same value
 * relationship the rest of the app uses for a selected surface.
 *
 * ## Motion
 *
 * Press scales the item to 0.92; release springs back to 1. The active
 * transition (outline → filled, slate → carbon, glow on) is a 200ms timing on
 * opacity and scale only, so it runs on the UI thread. Reduce-motion snaps
 * everything to its end state and skips the press scale entirely.
 *
 * ## Badge
 *
 * React Navigation's own `tabBarBadge` is a `number | string`, and its renderer
 * lives inside its `BottomTabItem` — a custom bar has to draw its own. Drawing it
 * here means it can sit exactly on the icon's optical corner rather than the
 * bounding box's, and it can animate a count change.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { MOTION } from '@zaff-it/shared/tokens';
import { INK_MUTED, PEARL_RING } from '@/core/navigation/docks/dockTheme';
import { WARM } from '@zaff-it/shared/warm';

/**
 * Active tab colours, per the approved dock spec.
 */
const INK_ON_PILL = WARM.ink;
/** Active tab label sits on the warm cream dock in bold Obsidian. */
const INK_ACTIVE_LABEL = WARM.ink;
/** Inactive tab outline icon ink (imported from dockTheme.ts). */
const INK_INACTIVE = INK_MUTED;
/** Amber gold top indicator bar above the active tab. */
const DOT = WARM.gold;
/** Basket count badge fill. */
const BADGE_BG = WARM.gold;

export interface TabVisual {
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
  /**
   * Dictionary key for the visible label. The docks are shared by four
   * navigators, so the label cannot be baked into the visual table: the same
   * "Orders" tab has to read "ऑर्डर" for a customer on Hindi. `label` stays as
   * the English fallback and as the accessibility name when a key is missing.
   */
  labelKey?: TabLabelKey;
  label: string;
}

/** The dock labels that exist in the dictionary, so typos fail at compile time. */
export type TabLabelKey = 'navHome' | 'navExplore' | 'navBasket' | 'navOrders' | 'navAccount';

export interface TabBarItemProps {
  visual: TabVisual;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  accessibilityLabel?: string;
  /** Numeric badge. 0 / undefined hides it. */
  badgeCount?: number;
  reduceMotion?: boolean;
  /** Haptic/celebration hook, called before `onPress`. */
  onPressFeedback?: () => void;
  /** Scales the icon/label for very narrow bars. */
  compact?: boolean;
  /** This slot's position in the row, so the capsule can tell which way it moved. */
  index?: number;
  /** The row's focused position. Compared with `index` to get the travel direction. */
  focusedIndex?: number;
}

export function TabBarItem({
  visual,
  focused,
  onPress,
  onLongPress,
  accessibilityLabel,
  badgeCount,
  reduceMotion = false,
  onPressFeedback,
  compact = false,
  index = 0,
  focusedIndex = 0,
}: TabBarItemProps): React.ReactElement {
  const press = useAnimatedValue(1);
  const active = useAnimatedValue(focused ? 1 : 0);
  /*
   * The capsule's horizontal entrance, in dp.
   *
   * A value rather than a prop: the direction is only knowable once the focus
   * has actually changed, and React 19 forbids reading a ref during render — so
   * the effect writes the starting offset into this value and springs it to 0,
   * which keeps the render a pure function of props.
   */
  const slide = useAnimatedValue(0);
  const previousFocus = useRef(focusedIndex);
  const badgePop = useAnimatedValue(1);
  const previousBadge = useRef(badgeCount);

  /*
   * Active-state transition: the pill's opacity and the icon's lift.
   *
   * The selected tab used to breathe (a 2.4% scale loop). On a solid espresso
   * pill that reads as an alert asking to be tapped rather than as a resting
   * state, so the loop is gone: the pill simply cross-fades in over 200ms.
   */
  useEffect(() => {
    const previous = previousFocus.current;
    previousFocus.current = focusedIndex;
    if (reduceMotion) {
      active.setValue(focused ? 1 : 0);
      slide.setValue(0);
      return;
    }
    if (!focused) {
      /*
       * Leaving is a short fade, not a spring: the capsule is on its way out and
       * an overshoot on an object that is disappearing is noise. 120ms is the
       * `fast` rung, so the old pill is gone before the new one finishes
       * arriving — which is what makes the two states read as one selection.
       */
      Animated.timing(active, {
        toValue: 0,
        duration: MOTION.fast,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
      return;
    }
    /*
     * Arriving is a spring with a visible, small overshoot (scale 0.86 → 1.04 →
     * 1). The reference docks all do this: the pill *lands*, which is the cue
     * that the tap was received. `springSnappy` is the snappiest recipe in the
     * contract, so the whole landing is inside ~200ms.
     */
    slide.setValue(Math.sign(index - previous) * 10);
    Animated.spring(slide, {
      toValue: 0,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
    Animated.spring(active, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
  }, [active, focused, focusedIndex, index, reduceMotion, slide]);

  /* Badge: pop when the number changes. */
  useEffect(() => {
    if (previousBadge.current === badgeCount) return;
    previousBadge.current = badgeCount;
    if (reduceMotion || !badgeCount) return;
    badgePop.setValue(0.6);
    Animated.spring(badgePop, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
  }, [badgeCount, badgePop, reduceMotion]);

  const handlePressIn = () => {
    if (reduceMotion) return;
    /*
     * 0.94 on a spring rather than 0.96 on a ramp: the deeper scale is what the
     * thumb can actually feel under the glass, and the spring reaches it in
     * ~90ms (`tap`) instead of easing into it over 120ms.
     */
    Animated.spring(press, {
      toValue: 0.94,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (reduceMotion) return;
    Animated.spring(press, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
  };

  const handlePress = () => {
    onPressFeedback?.();
    onPress();
  };

  const glowOpacity = active.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  /*
   * The capsule's entrance: it grows into place and slides in from the side the
   * selection came from. Both are transforms, so this is one UI-thread layer
   * with the opacity — no layout, no re-render.
   */
  const glowScale = active.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] });

  /*
   * The selected icon rises 1dp inside its pill.
   *
   * A lift alone would be invisible on a dark pill — the pill itself is the
   * state. It is kept because it gives the swap a sense of the glyph rising into
   * place, and 1dp is small enough that the label row never shifts.
   */
  const lift = active.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });

  /*
   * Glyph and label sizes.
   *
   * The icons were 20dp with an 11pt label — under the 22dp that the reference
   * docks sit at, and it showed: at arm's length on a 360dp phone the four
   * outline glyphs read as four small marks and the bar looked emptier than it
   * is. 22dp is the smallest size at which `basket-outline` and `compass-outline`
   * keep their gaps; the 11pt label is the type floor (`TYPE_FLOOR`), so the
   * label cannot grow to match and the icon carries the weight instead.
   */
  const iconSize = compact ? 20 : 22;
  const labelSize = compact ? 10 : 11;

  /* The visible label follows the customer's language; English is the fallback. */
  const language = useAppStore((st) => st.language);
  const dict = getTranslation(language) as Partial<Record<TabLabelKey, string>>;
  const label = (visual.labelKey && dict[visual.labelKey]) || visual.label;
  const color = focused ? INK_ON_PILL : INK_INACTIVE;

  /*
   * String badges ("9+") are kept as text; large counts cap at 99+ so the badge
   * never grows wider than the icon it sits on.
   */
  const badgeText = useMemo(() => {
    if (!badgeCount || badgeCount <= 0) return null;
    return badgeCount > 99 ? '99+' : String(badgeCount);
  }, [badgeCount]);

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="tab"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel ?? label}
      // The whole slot is the target; it is already far wider than 44dp.
      hitSlop={{ top: 6, bottom: 6 }}
      style={styles.slot}
    >
      <Animated.View style={[styles.inner, { transform: [{ scale: press }] }]}>
        {/* Top amber indicator pill marks the active tab without cluttering the cream dock. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeTopIndicator,
            {
              opacity: glowOpacity,
              transform: [{ translateX: slide }, { scaleX: glowScale }],
            },
          ]}
        />

        <View style={styles.iconStack}>
          <Animated.View style={{ transform: [{ translateY: lift }] }}>
            <Ionicons
              name={focused ? visual.iconActive : visual.icon}
              size={iconSize}
              color={color}
            />
          </Animated.View>

          {badgeText ? (
            <Animated.View
              style={[styles.badge, { transform: [{ scale: badgePop }] }]}
              pointerEvents="none"
            >
              <Text style={styles.badgeText} allowFontScaling={false}>
                {badgeText}
              </Text>
            </Animated.View>
          ) : null}
        </View>

        <Text
          style={[
            styles.label,
            {
              color: focused ? INK_ACTIVE_LABEL : INK_INACTIVE,
              fontSize: labelSize,
              fontWeight: focused ? '700' : '500',
            },
          ]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {label}
        </Text>

        <View style={styles.dotSlot} pointerEvents="none" />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  activeTopIndicator: {
    position: 'absolute',
    top: 0,
    width: 28,
    height: 3,
    borderRadius: 4,
    backgroundColor: DOT,
  },
  iconStack: {
    width: 44,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Never in flow: see the JSX comment. */
  dotSlot: {
    position: 'absolute',
    bottom: -8,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    marginTop: 2,
    letterSpacing: 0,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: 4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4.5,
    borderRadius: 12,
    backgroundColor: BADGE_BG,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: PEARL_RING,
  },
  badgeText: {
    color: WARM.ink,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    lineHeight: 14,
    fontWeight: '800',
  },
});

export default TabBarItem;
