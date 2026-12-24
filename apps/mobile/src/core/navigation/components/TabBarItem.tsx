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
import { MOTION, RADII } from '@zaff-it/shared/tokens';
import { INK_ON_DARK, PEARL_RING } from '@/core/navigation/docks/dockTheme';
import { WARM } from '@zaff-it/shared/warm';

/**
 * Active tab colours, per the approved dock spec.
 *
 * The selected tab is a **leaf-green pillow** carrying a white filled icon.
 * That inversion is the whole point: on a pearlescent cream dock, a cream
 * capsule behind a dark glyph is a whisper, while a saturated pill with a white
 * glyph is the one high-contrast object in the row — and the bar already has a
 * gold disc competing for attention, so the selected tab must win by *value*
 * rather than by tint.
 *
 * It is `WARM.cta` — the AA-safe leaf (white on it is 4.80:1) — and not
 * `WARM.leaf`, the brighter brief green (white on it is 3.26:1): the 11pt label
 * sits on this fill, so the fill has to be the legal one. `WARM.leaf` survives
 * as the selection dot and as icon tints, where no type sits on it.
 */
const PILL_ACTIVE = WARM.cta;
/** The glyph inside the espresso pill. Pure white, not cream: it must not read gold-tinted. */
const INK_ON_PILL = INK_ON_DARK;
/** The active *label* sits on the pearl dock, under the pill. */
const INK_ACTIVE_LABEL = WARM.cta;
/** Inactive label + icon ink: warm grey, per spec. */
const INK_INACTIVE = WARM.muted;
/** The small selection dot under the active label. */
const DOT = WARM.leaf;
/** Badge shell. Red is the shopping convention; the spec allows red/dark. */
const BADGE_BG = WARM.leaf;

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
        {/*
          The active capsule sits behind the ICON only — not behind icon and label.
          
          That is the reference's treatment and it is also the better read: a
          lozenge around the icon says "this pictogram is selected" while the
          label keeps its own baseline grid with the other three tabs, so the row
          of labels stays a single line of type rather than four boxes at
          different heights. Wrapping both (an earlier attempt) made the active
          item taller than its neighbours and knocked the row out of alignment.
        */}
        <View style={styles.iconStack}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.capsule,
              {
                opacity: glowOpacity,
                transform: [{ translateX: slide }, { scale: glowScale }],
              },
            ]}
          />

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

        {/*
          The selection dot under the active label.
          
          It is a second, quieter confirmation of the same state — the capsule
          highlights *what* is selected, the dot marks *where* in the row.

          It is taken **out of the flow** on purpose. Reserving 10dp for it at
          the bottom of the item pushed the whole block up by 5dp, which put the
          active capsule 4dp from the bar's top edge while the inactive glyphs had
          air above them — the selected tab looked like it was sliding off the
          bar. Absolute, it sits below the label and costs no vertical budget.
        */}
        <View style={styles.dotSlot} pointerEvents="none">
          {focused ? <Animated.View style={[styles.dot, { opacity: glowOpacity }]} /> : null}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: {
    flex: 1,
    // 44dp minimum target; the bar's 68dp height gives it comfortably.
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  /**
   * The espresso pillow: 6dp of vertical and 18dp of horizontal padding around
   * the glyph, per the spec (`padding: 6px 18px`, `border-radius: 999px`).
   *
   * It is drawn as an absolutely-positioned shape rather than as real padding
   * because it must sit *behind* the icon and the badge without moving either —
   * and because its width has to stay put when the icon swaps outline → filled
   * (the two glyphs are not the same width).
   */
  capsule: {
    position: 'absolute',
    width: 58,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: PILL_ACTIVE,
    // The pill is the selected state; it needs to sit *on* the dock, so it casts
    // a tight neutral shadow rather than a coloured one (gold belongs to the disc).
    shadowColor: WARM.cta,
    shadowOffset: { width: 0, height: 3 },
    // 0.18 -> 0.10 (2026-11-26): the selected tab's shadow bled under the adjacent
    // label as the selection moved, which read as overlapping text rather than depth.
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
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
  dot: {
    width: 4,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: DOT,
  },
  label: {
    marginTop: 2,
    letterSpacing: 0,
  },
  badge: {
    position: 'absolute',
    // Sits on the icon's optical top-right corner, not the box's.
    top: -5,
    right: 4,
    // No fixed height: a height smaller than the text's line box clips the
    // glyph on web (the "2" showed as a white sliver). Padding sizes it instead.
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4.5,
    borderRadius: 8.5,
    backgroundColor: BADGE_BG,
    alignItems: 'center',
    justifyContent: 'center',
    // A white ring separates the badge from the icon it overlaps; without it a
    // red dot on a dark icon reads as part of the icon.
    borderWidth: 1.5,
    borderColor: PEARL_RING,
  },
  badgeText: {
    color: INK_ON_DARK,
    // 10px bold with tabular figures, per spec: the count changes width by a
    // digit's worth as the basket grows, and a proportional font makes the badge
    // (and the icon under it) visibly jitter on every add.
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    // `lineHeight` must be >= the font size or the descender box clips; 12 gives
    // the glyph room inside a 17dp pill with 1.5dp of ring on each side.
    lineHeight: 14,
    fontWeight: '800',
  },
});

export default TabBarItem;
