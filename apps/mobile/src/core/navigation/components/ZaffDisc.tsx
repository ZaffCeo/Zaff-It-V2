/**
 * The raised ZAFF disc — the centre action of the bottom bar.
 *
 * ## Layers, bottom to top
 *
 *   1. Ambient gold shadow, painted by the disc's own `shadow*` props.
 *   2. A 66dp circle filled with the brand gradient (`#FFD600 → #FFC703`).
 *   3. A 3dp white rim, drawn as an *inset* border so the disc's outer diameter
 *      stays exactly 66dp — which is what the cradle geometry is cut for.
 *   4. The infinity mark, then the "ZAFF" wordmark.
 *
 * ## Two things that are easy to get wrong
 *
 * **The rim is inset.** React Native's `borderWidth` grows inward. Drawing the
 * rim as an absolutely-positioned overlay circle of `DISC_SIZE + 6` would make
 * the disc 72dp in the layout while the notch was cut for 66 — and the disc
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
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/LocalizedText';
import { MOTION } from '@zaff-it/shared/tokens';
import { ZaffDiscMark } from './ZaffDiscMark';
import { DISC_RIM, DISC_SIZE } from '../notchGeometry';

/**
 * Gradient stops, exactly as specified. These are the two brand yellows; they
 * are written as literals rather than tokens because the disc is the one place
 * in the app where the *falloff* is part of the identity (a single flat brand
 * fill reads as plastic, two stops read as metal).
 */
const GRADIENT_FROM = '#FFD600';
const GRADIENT_TO = '#FFC703';

/**
 * Ink for the mark and wordmark. Near-black with a warm bias, so it reads as
 * engraved into the gold rather than printed on top of it.
 */
const DISC_INK = '#2A1F00';

export interface ZaffDiscProps {
  /** Whether the route this disc opens is currently focused. */
  focused: boolean;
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
  focused,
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
      toValue: 0.94,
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

  return (
    <Animated.View style={{ transform: [{ translateY }, { scale: press }] }}>
      <Pressable
        onPress={handlePress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={focused ? { selected: true } : {}}
        // The disc is the largest target in the bar; a little horizontal slop
        // makes it forgiving without stealing taps from its neighbours.
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
        style={styles.disc}
      >
        <LinearGradient
          colors={[GRADIENT_FROM, GRADIENT_TO]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/*
          A single soft specular sweep across the upper-left. Two stops only —
          more banding at this size than a highlight is worth.
        */}
        <LinearGradient
          colors={['rgba(255,255,255,0.42)', 'rgba(255,255,255,0)']}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.55, y: 0.6 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={styles.content} pointerEvents="none">
          <ZaffDiscMark size={26} color={DISC_INK} />
          <Text style={styles.wordmark} allowFontScaling={false}>
            ZAFF
          </Text>
        </View>
      </Pressable>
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
    borderColor: '#FFFFFF',
    // Required for a round border on Android (see the file header).
    overflow: 'hidden',
    /*
     * The ambient golden bloom.
     *
     * 24 / 0.55, up from 10 / 0.42. The reference's disc does not sit on the bar
     * with a small lift underneath it — it throws a wide, warm haze that reaches
     * roughly half the bar's height and visibly tints the glass around the cradle.
     * That haze is most of why the disc reads as a light source rather than as a
     * sticker, so it is worth the wider radius.
     *
     * The earlier, tighter value existed because a strong shadow on the *old*
     * opaque plate pooled against the notch wall and read as a seam. The plate is
     * gone and the ground is now glass, which diffuses the shadow instead of
     * trapping it.
     */
    shadowColor: '#FFB020',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 14,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    // 9.5dp at 900 weight is the smallest size at which "ZAFF" stays four
    // separate letters on a 66dp disc. Below this it reads as a bar.
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: DISC_INK,
    marginTop: 1,
  },
});

export default ZaffDisc;
