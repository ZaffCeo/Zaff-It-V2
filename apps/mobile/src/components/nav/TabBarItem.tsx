/**
 * One tab in the dock.
 *
 * ## The reference's four states, measured
 *
 * - **Active**: a peach capsule `rgb(247,221,186)` sitting behind the *icon only*
 *   (42dp x 39dp), the label in warm brown `#6D4E20` directly below it, and a 5dp
 *   orange dot centred under the label. The icon ink is near-black.
 * - **Inactive**: no capsule, the icon in the same near-black, the label in slate
 *   `#4A4A4C`.
 *
 * The label is *outside* the capsule in both states. That is what keeps all four
 * labels on one baseline: if the active item's label sat inside its own capsule the
 * item would be taller than its neighbours and the row would visibly step.
 *
 * ## The dot's reserved slot
 *
 * The dot only exists on the active item, but its **space** exists on all four.
 * Reserving it means switching tabs never changes an item's height, so the labels
 * cannot jump by 4dp when the user taps. The slot is `DOT_SIZE + 4` tall on every
 * item and only the active one paints into it.
 *
 * ## Colour transitions
 *
 * Both label ink colours and the capsule's opacity are driven through `Animated`
 * rather than swapped, so a tab press crossfades instead of flicking. The capsule
 * scales from 0.9 and fades in; under reduce-motion both are skipped and the state
 * is applied instantly.
 */
import React from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CAPSULE_H,
  CAPSULE_W,
  DOT_SIZE,
  TAB_CAPSULE_TOP,
  TAB_DOT_TOP,
  TAB_ICON,
  TAB_LABEL_TOP,
} from './navMetrics';

/** Active label ink: warm brown, sampled from the reference (`rgb(109,78,32)`). */
const INK_ACTIVE_LABEL = '#6D4E20';
/** Inactive label ink. Slate, cold enough to sit behind the active brown. */
const INK_INACTIVE_LABEL = '#55565A';
/** Icon ink. Near-black in both states — the reference does not tint its icons. */
const INK_ICON = '#1A1B1E';
/** The selection dot. */
const DOT = '#F0A328';
/** The active capsule. Warm peach, sampled from the reference. */
const CAPSULE = '#F7DDBA';

export interface TabBarItemProps {
  /** Ionicons name for the inactive state. */
  icon: React.ComponentProps<typeof Ionicons>['name'];
  /** Ionicons name for the active state, when it differs. */
  iconActive?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  focused: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Accessibility: "3 of 4, Home, tab". */
  accessibilityLabel?: string;
  /** Badge count painted on the icon's top-right (the Basket's "7"). */
  badge?: number;
  /** Disable the press animation (reduce-motion). */
  reduceMotion?: boolean;
}

export function TabBarItem({
  icon,
  iconActive,
  label,
  focused,
  onPress,
  onLongPress,
  accessibilityLabel,
  badge,
  reduceMotion = false,
}: TabBarItemProps): React.ReactElement {
  /*
   * The crossfade. `progress` runs 0..1 toward the *focused* value, so a single
   * value drives the capsule's opacity, the dot's opacity and the label's ink.
   *
   * `useNativeDriver` is false for the colour interpolation — React Native cannot
   * animate a colour on the native driver — but true would be wasted here anyway:
   * this is four small views, and the animation is 180ms.
   */
  const progress = React.useRef(new Animated.Value(focused ? 1 : 0)).current;

  React.useEffect(() => {
    if (reduceMotion) {
      progress.setValue(focused ? 1 : 0);
      return;
    }
    Animated.timing(progress, {
      toValue: focused ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [focused, progress, reduceMotion]);

  const capsuleOpacity = progress;
  const capsuleScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  const dotOpacity = progress;
  const labelColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [INK_INACTIVE_LABEL, INK_ACTIVE_LABEL],
  });

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={({ pressed }) => [styles.item, pressed && !reduceMotion && styles.pressed]}
    >
      {/*
        Everything below is positioned absolutely from the petal's top edge, using
        the measured offsets in `navMetrics`. Absolute placement (rather than a
        centred column) is what makes the four tabs agree: the capsule, the label
        and the dot each sit at the same height in all four items regardless of
        which one is active, so nothing shifts on press.
      */}
      <View style={styles.stage}>
        {/* The peach capsule, behind the icon only. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.capsule,
            { opacity: capsuleOpacity, transform: [{ scale: capsuleScale }] },
          ]}
        />

        <View style={styles.iconBox}>
          <Ionicons name={focused && iconActive ? iconActive : icon} size={TAB_ICON} color={INK_ICON} />
          {badge && badge > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText} allowFontScaling={false}>
                {badge > 9 ? '9+' : String(badge)}
              </Text>
            </View>
          ) : null}
        </View>

        <Animated.Text
          style={[styles.label, { color: labelColor }]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {label}
        </Animated.Text>

        <View style={styles.dotSlot} pointerEvents="none">
          <Animated.View style={[styles.dot, { opacity: dotOpacity }]} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    flex: 1,
    alignItems: 'center',
    /*
     * The item is as tall as the petal. Presses anywhere in that column (including
     * the label and the dot) hit the tab, which is what the 56dp minimum touch
     * target requires and what the reference's generous spacing implies.
     */
    alignSelf: 'stretch',
  },
  pressed: {
    opacity: 0.72,
  },
  stage: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
  },
  capsule: {
    position: 'absolute',
    top: TAB_CAPSULE_TOP,
    width: CAPSULE_W,
    height: CAPSULE_H,
    borderRadius: CAPSULE_H / 2,
    backgroundColor: CAPSULE,
  },
  iconBox: {
    position: 'absolute',
    top: TAB_CAPSULE_TOP,
    height: CAPSULE_H,
    width: CAPSULE_W,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    /*
     * 15dp. The reference's "Home" cap is 45px tall = 6.6dp cap → ~9dp em... but
     * the label's *optical* size next to a 40dp icon is what matters, and at 15dp
     * the four labels read at the same weight as the reference's. Checked against
     * the screenshot side by side rather than by arithmetic alone.
     */
    position: 'absolute',
    top: TAB_LABEL_TOP,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.1,
    textAlign: 'center',
  },
  dotSlot: {
    position: 'absolute',
    top: TAB_DOT_TOP,
    width: DOT_SIZE + 4,
    height: DOT_SIZE + 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: DOT,
    ...Platform.select({
      /*
       * A 5dp dot on a cream sheet needs a lift or it reads as a speck of dirt.
       * The reference's dot has a visible warm halo, so a small same-hue shadow is
       * used rather than a neutral one.
       */
      web: { boxShadow: `0 1px 3px ${DOT}66` } as object,
      default: {
        shadowColor: DOT,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.4,
        shadowRadius: 2,
        elevation: 2,
      },
    }),
  },
  /*
   * The Basket's "7".
   *
   * Reference: a maroon `#8E1626` disc, 30dp across, sitting on the icon's
   * top-right and clipped by nothing — it overlaps the petal's cream and the icon
   * both. 30dp is large for a badge, but the reference's is large: it is roughly
   * three quarters of the basket glyph's width.
   */
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: '#8E1626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
