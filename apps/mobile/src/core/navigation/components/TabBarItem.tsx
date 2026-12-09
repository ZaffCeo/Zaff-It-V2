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

/**
 * Active icon ink. Near-black, as the reference's house glyph is.
 *
 * The icon and its label are deliberate different inks: the icon sits on the
 * peach capsule and reads as a solid pictogram, while the label sits on the glass
 * bar and takes the brand's warm brown so the pair reads as "selected" without
 * shouting. That split is in the reference and is reproduced here.
 */
const INK_ACTIVE = '#121416';
/** Active *label* ink: warm brown sampled from the reference (#6D4E20). */
const INK_ACTIVE_LABEL = '#6D4E20';
/** Inactive label + icon ink. Slate, per spec. */
const INK_INACTIVE = '#7A7E85';
/** The small selection dot under the active label. */
const DOT = '#E89B2D';
/**
 * The active capsule's fill, sampled from the reference: `rgb(247, 221, 186)`.
 *
 * Opaque, not translucent. The capsule has to read as a solid peach lozenge
 * sitting *on* the frosted bar; a translucent tint over an already-near-white
 * glass disappears into it and the active state stops registering.
 */
const CAPSULE_BG = '#F7DDBA';
/** Badge shell. Red is the shopping convention; the spec allows red/dark. */
const BADGE_BG = '#E5484D';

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
}: TabBarItemProps): React.ReactElement {
  const press = useAnimatedValue(1);
  const active = useAnimatedValue(focused ? 1 : 0);
  const badgePop = useAnimatedValue(1);
  const previousBadge = useRef(badgeCount);

  /* Active-state transition: opaque glow + slight lift. */
  /*
   * Breathing loop for the selected capsule.
   *
   * Only runs while focused, and only when the OS has not asked for reduced
   * motion. `Animated.loop` with `resetBeforeIteration: false` lets the value walk
   * 1 → 1.04 → 1 instead of snapping back, which is the difference between a
   * breath and a blink.
   */
  const breath = useAnimatedValue(1);
  useEffect(() => {
    if (!focused || reduceMotion) {
      breath.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, {
          toValue: 1.04,
          duration: 2400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(breath, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      { iterations: -1, resetBeforeIteration: false },
    );
    loop.start();
    return () => loop.stop();
  }, [breath, focused, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      active.setValue(focused ? 1 : 0);
      return;
    }
    Animated.timing(active, {
      toValue: focused ? 1 : 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [active, focused, reduceMotion]);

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
    Animated.timing(press, {
      toValue: 0.92,
      duration: MOTION.fast,
      easing: Easing.out(Easing.quad),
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
  const glowScale = active.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });

  /*
   * The selected icon rises 2dp, and the capsule behind it breathes.
   *
   * The rise is what makes the tab read as *selected* rather than merely tinted —
   * a colour change alone is easy to miss at a glance on a warm cream bar, and the
   * reference does the same lift. The two `useNativeDriver: true` values below add
   * no JS work per frame.
   *
   * The breath is deliberately slow (2.4s each way) and shallow (4% scale). A
   * faster pulse reads as an alert asking to be tapped; this is meant to be a
   * quiet sign of life that a focused customer never notices and a glancing one
   * does. It stops the moment the tab is not focused — see `breath` below.
   */
  const lift = active.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });

  const iconSize = compact ? 19 : 21;
  const labelSize = compact ? 9 : 10;

  /* The visible label follows the customer's language; English is the fallback. */
  const language = useAppStore((st) => st.language);
  const dict = getTranslation(language) as Partial<Record<TabLabelKey, string>>;
  const label = (visual.labelKey && dict[visual.labelKey]) || visual.label;
  const color = focused ? INK_ACTIVE : INK_INACTIVE;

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
                transform: [{ scale: Animated.multiply(glowScale, breath) }],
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
          highlights *what* is selected, the dot marks *where* in the row. Reserve
          its height in both states so switching tabs never changes the item's
          box and the label row cannot jump by 4dp on a press.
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
    // 44dp minimum target; the bar's 72dp height gives it comfortably.
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  /**
   * The capsule is 52x34, i.e. larger than the 40x26 icon box it sits behind so
   * there is visible peach around the pictogram on all four sides. It does not
   * inherit the icon's box because then the capsule would hug the glyph too
   * tightly to read as a lozenge.
   */
  capsule: {
    position: 'absolute',
    width: 52,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: CAPSULE_BG,
  },
  iconStack: {
    width: 40,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Always-present spacer so the label row never shifts between states. */
  dotSlot: {
    height: 9,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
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
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    // `lineHeight` must be >= the font size or the descender box clips; 12 gives
    // the glyph room inside a 17dp pill with 1.5dp of ring on each side.
    lineHeight: 12,
    fontWeight: '800',
  },
});

export default TabBarItem;
