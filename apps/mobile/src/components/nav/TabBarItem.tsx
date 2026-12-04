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
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/LocalizedText';
import { MOTION, RADII } from '@zaff-it/shared/tokens';

/** Active label + icon ink. High-contrast carbon, per spec. */
const INK_ACTIVE = '#121416';
/** Inactive label + icon ink. Slate, per spec. */
const INK_INACTIVE = '#7A7E85';
/**
 * The active capsule's fill.
 *
 * Warm cream at high opacity — it has to read as a surface *on* the frosted bar,
 * which is itself near-white, so a translucent tint would disappear into it. It
 * is deliberately several steps warmer than the bar so the two are distinguishable
 * without a border.
 */
const CAPSULE_BG = 'rgba(252, 238, 208, 0.92)';
/** Badge shell. Red is the shopping convention; the spec allows red/dark. */
const BADGE_BG = '#E5484D';

export interface TabVisual {
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
  label: string;
}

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
  const press = useRef(new Animated.Value(1)).current;
  const active = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const badgePop = useRef(new Animated.Value(1)).current;
  const previousBadge = useRef(badgeCount);

  /* Active-state transition: opaque glow + slight lift. */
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

  const iconSize = compact ? 19 : 21;
  const labelSize = compact ? 9 : 10;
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
      accessibilityLabel={accessibilityLabel ?? visual.label}
      // The whole slot is the target; it is already far wider than 44dp.
      hitSlop={{ top: 6, bottom: 6 }}
      style={styles.slot}
    >
      <Animated.View style={[styles.inner, { transform: [{ scale: press }] }]}>
        {/*
          The active capsule wraps icon *and* label: the selection has to be
          readable at a glance, and a glow behind only the icon is not enough
          contrast on a frosted bar. It is positioned behind the content rather
          than around it so its size can grow from the same spring that scales
          the press, without re-laying-out the row.
        */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.capsule,
            { opacity: glowOpacity, transform: [{ scale: glowScale }] },
          ]}
        />

        <View style={styles.iconStack}>
          <Ionicons name={focused ? visual.iconActive : visual.icon} size={iconSize} color={color} />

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
            { color, fontSize: labelSize, fontWeight: focused ? '700' : '500' },
          ]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {visual.label}
        </Text>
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
    /**
     * The capsule's geometry *is* this padding: it hugs the icon and label with a
     * fixed inset, so it grows and shrinks with the content. The label is
     * localised — "Explore" is five glyphs in English and something else
     * entirely in Marathi — so a capsule with a fixed width would clip one locale
     * and float in another. Padding sidesteps knowing the text's width at all.
     */
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  capsule: {
    /**
     * Fills `inner` (absolute inset 0) rather than being sized: the parent's
     * padding already describes the capsule's box, and duplicating that here
     * would be two places to keep in sync.
     */
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADII.full,
    backgroundColor: CAPSULE_BG,
  },
  iconStack: {
    width: 40,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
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
