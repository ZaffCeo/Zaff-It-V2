/**
 * The raised ZAFF disc — the centre action of the bottom bar.
 *
 * ## Layers, bottom to top
 *
 *   1. Ambient gold shadow, painted by the disc's own `shadow*` props.
 *   2. A 62dp circle filled with the sculpted 3D gold gradient (`GOLD_3D`).
 *   3. A 2dp pearl rim, drawn as an *inset* border so the disc's outer diameter
 *      stays exactly 62dp — which is what the cradle geometry is cut for.
 *   4. The infinity mark, then the "ZAFF" wordmark.
 *
 * ## Two things that are easy to get wrong
 *
 * **The rim is inset.** React Native's `borderWidth` grows inward. Drawing the
 * rim as an absolutely-positioned overlay circle of `DISC_SIZE + 6` would make
 * the disc 68dp in the layout while the notch was cut for 62 — and the disc
 * would overlap the bar's edge. One number (`DISC_SIZE`) governs both here.
 *
 * **`overflow: 'hidden'` is required for the rim to be round on Android.** A
 * bordered circle without it renders the border as a rounded square on some
 * devices; the descendants are just the mark and text, neither of which is
 * clipped by the curve.
 *
 * ## Motion
 *
 * Press scales to 0.94 and back on a spring; the active state lifts the disc 2dp
 * and deepens its halo. Both are `transform`/`opacity` only, so they run on the
 * UI thread and cannot be starved while a product list is still virtualising.
 * Reduce-motion is honoured: the springs snap and the halo holds a fixed value.
 */
import React, { useCallback } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, MOTION } from '@zaff-it/shared/tokens';
import { ZaffDiscMark } from './ZaffDiscMark';
import { ZAFF_DISC_COLORS as DC } from '@/components/zaff/ZaffHubTheme';
import { DISC_RIM, DISC_SIZE } from '../notchGeometry';
import {
  DISC_SPECULAR_GOLD,
  DISC_SPECULAR_INK,
  GOLD_3D,
  GOLD_SHADOW,
  INK_ON_GOLD,
  PEARL_RING,
} from '../docks/dockTheme';
import { GOLD, INK_GRADIENT } from '@zaff-it/shared/warm';

/**
 * The disc's sculpted warm-gold gradient, exactly as approved.
 *
 * Three stops, not two. The third is what makes the button read as a *moulded*
 * object: `#FFE047` catches the light at the top-left, `#FFC700` is the body,
 * and `#F59E0B` turns the lower-right away. A two-stop ramp is a lit circle; a
 * three-stop one is a gold disc with a bevel. Literals rather than tokens
 * because this falloff *is* the identity here.
 */
const DISC_GRADIENT = GOLD_3D;
const DISC_GRADIENT_STOPS = [0, 0.52, 1] as const;

/**
 * Ink for the mark and wordmark. Near-black with a warm bias, so it reads as
 * engraved into the gold rather than printed on top of it.
 */
const DISC_INK = INK_ON_GOLD;

export interface ZaffDiscProps {
  /** Whether the Zaff Hub is currently open (morphs disc to close state). */
  hubOpen?: boolean;
  /** Whether the route this disc opens is currently focused. */
  focused: boolean;
  /**
   * Which material the disc is cut from.
   *
   * `gold` is the original moulded-gold button (the consoles keep it). `ink` is
   * the customer app's: an olive-charcoal → deep-leaf gradient inside a 2dp
   * gold ring, with the mark itself in gold — the brief's "dark button, gold
   * Infinity-Z". Both live here so the *geometry* (DISC_SIZE, rim, cradles) can
   * never drift between the two.
   */
  tone?: 'gold' | 'ink';
  onPress: () => void;
  onLongPress: () => void;
  /** Hint for screen readers; the route's own label. */
  accessibilityLabel: string;
  /** Haptics / celebration hook. Called on every press, before `onPress`. */
  onPressFeedback?: () => void;
  /** Snap all motion to its end state. */
  reduceMotion?: boolean;
}

export function ZaffDisc({
  hubOpen = false,
  focused,
  tone = 'gold',
  onPress,
  onLongPress,
  accessibilityLabel,
  onPressFeedback,
  reduceMotion = false,
}: ZaffDiscProps): React.ReactElement {
  const press = useAnimatedValue(1);
  const lift = useAnimatedValue(focused ? 1 : 0);

  /*
   * `focused` can change from outside a press (deep link, programmatic
   * navigation, the back gesture). The effect is a spring rather than a
   * `setValue` so the disc eases into a new state instead of jumping.
   */
  React.useEffect(() => {
    if (reduceMotion) {
      lift.setValue(focused ? 1 : 0);
      return;
    }
    Animated.spring(lift, {
      toValue: focused ? 1 : 0,
      damping: MOTION.spring.damping,
      stiffness: MOTION.spring.stiffness,
      mass: MOTION.spring.mass,
      useNativeDriver: true,
    }).start();
  }, [focused, lift, reduceMotion]);

  const handlePressIn = useCallback(() => {
    if (reduceMotion) return;
    Animated.timing(press, {
      toValue: 0.95,
      duration: MOTION.fast,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [press, reduceMotion]);

  const handlePressOut = useCallback(() => {
    if (reduceMotion) return;
    Animated.spring(press, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
  }, [press, reduceMotion]);

  const handlePress = useCallback(() => {
    onPressFeedback?.();
    onPress();
  }, [onPress, onPressFeedback]);

  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });

  const [hubProgress] = React.useState(() => new Animated.Value(hubOpen ? 1 : 0));
  React.useEffect(() => {
    Animated.timing(hubProgress, {
      toValue: hubOpen ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [hubOpen, hubProgress]);
  const goldOpacity = hubProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const goldScale = hubProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] });
  const closedOpacity = hubProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const closedScale = hubProgress.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const closedRotate = hubProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['-45deg', '0deg'],
  });

  /* The warm variant: dark gradient, gold ring and gold mark. */
  const gradient = tone === 'ink' ? INK_GRADIENT : DISC_GRADIENT;
  const ringColor = tone === 'ink' ? GOLD : PEARL_RING;
  const markColor = tone === 'ink' ? GOLD : DISC_INK;

  return (
    <Animated.View style={{ transform: [{ translateY }, { scale: press }] }}>
      <Animated.View
        style={{ opacity: goldOpacity, transform: [{ scale: goldScale }] }}
        pointerEvents={hubOpen ? 'none' : 'auto'}
        accessibilityElementsHidden={hubOpen}
        importantForAccessibility={hubOpen ? 'no-hide-descendants' : 'yes'}
      >
        <Pressable
          testID="dock-disc"
          onPress={handlePress}
          onLongPress={onLongPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={focused ? { selected: true } : {}}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={[styles.disc, { borderColor: ringColor }]}
        >
          <LinearGradient
            colors={[...gradient]}
            locations={[...DISC_GRADIENT_STOPS]}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          {/*
          The specular highlight.

          A crisp band across the top third rather than a soft sweep: on a 62dp
          disc a 0.78-alpha white that fades out by 45% reads as a glass dome
          catching light, which is what "3D sculpted" means here. The old sweep
          covered half the face at 0.42 and made the gold look foggy.
        */}
          <LinearGradient
            /*
             * Specular band, per material — see `DISC_SPECULAR_*` in `dockTheme`.
             * At the gold strength the ink button lifts to a mid green-grey and
             * stops reading as the dark object the brief asks for.
             */
            colors={[...(tone === 'ink' ? DISC_SPECULAR_INK : DISC_SPECULAR_GOLD)]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 0.45 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <View style={styles.content} pointerEvents="none">
            <ZaffDiscMark size={24} color={markColor} />
            <Text style={styles.wordmark} allowFontScaling={false}>
              ZAFF
            </Text>
          </View>
        </Pressable>
      </Animated.View>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            alignItems: 'center',
            justifyContent: 'center',
            opacity: closedOpacity,
            transform: [{ scale: closedScale }, { rotate: closedRotate }],
          },
        ]}
        pointerEvents={hubOpen ? 'auto' : 'none'}
        accessibilityElementsHidden={!hubOpen}
        importantForAccessibility={hubOpen ? 'yes' : 'no-hide-descendants'}
      >
        <Pressable
          testID="dock-disc-close"
          onPress={() => {
            onPressFeedback?.();
            onPress();
          }}
          onLongPress={onLongPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.discClosed}
        >
          <Ionicons name="close" size={26} color={DC.closedIcon} />
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: DISC_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    // White rim. Inset, so the outer diameter stays DISC_SIZE.
    borderWidth: DISC_RIM,
    borderColor: PEARL_RING,
    // Required for a round border on Android (see the file header).
    overflow: 'hidden',
    /*
     * Directional drop shadow, not a halo.
     *
     * The disc used to carry a 24dp gold bloom at 0.55 — a haze that tinted the
     * whole cradle and read as a glow rather than as elevation. The approved
     * spec is a *clean, directional* shadow: a warm amber one straight down, plus
     * a tight neutral one to seat it. React Native supports a single `shadow*`
     * set per view, so the amber carries the colour and `elevation` adds the
     * second, tighter layer on Android — which is where the halo was worst.
     */
    shadowColor: GOLD_SHADOW,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 20,
    elevation: 10,
  },
  discClosed: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: DISC_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DC.closedBg,
    borderWidth: 1.5,
    borderColor: DC.closedBorder,
    shadowColor: BRAND_COLORS.charcoalBlack,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    /*
     * The approved wordmark: 10dp, 800, 0.06em tracking (= 0.6dp at this size).
     *
     * Below 10dp "ZAFF" starts to fuse into a bar on a 62dp disc; the tracking is
     * what keeps four separate letters legible at that size, which is why it is
     * part of the spec rather than a taste call.
     */
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: DISC_INK,
    marginTop: 1,
  },
});

export default ZaffDisc;
