/**
 * The way back up, once the feed is long enough that scrolling back is work.
 *
 * ## Why a control and not a gesture
 *
 * The dock already reacts to a tap on the active tab (scroll to top) — but that is a
 * secret, and it only works while the bar is showing. A feed that is twenty screens
 * deep, mid-browse, is exactly when the bar is hidden. This is the visible half: it
 * appears once the user is a screen and a bit down, and it is a 44 dp target in the
 * one corner the thumb can reach without covering content.
 *
 * ## Motion
 *
 * Opacity plus 12 dp of travel plus a small scale — transform and opacity only, so
 * it never triggers layout. Under reduced motion the travel and scale are dropped and
 * only the fade runs: the control still appears, because it is information, not
 * decoration; only the *manner* of its arrival changes.
 *
 * ## Why `pointerEvents` flips with visibility
 *
 * An invisible button that still eats taps is the worst of both worlds: the dock
 * beneath it becomes unpressable in a 44 dp square with nothing to explain why. It is
 * mounted at all times (so the fade has something to animate) but takes no touches
 * while hidden.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { PILL_SHADOW, WARM } from '@zaff-it/shared/warm';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { useMotionTier } from '@/features/home/motion/useMotionTier';

/** Big enough for a thumb, small enough to sit beside a card without competing. */
const SIZE = 44;
const GUTTER = 16;
const TRAVEL = 12;

export interface BackToTopButtonProps {
  visible: boolean;
  onPress: () => void;
  /** Space to clear at the bottom — the floating dock's height. */
  bottomOffset: number;
  /** Localised "back to top" label; also the button's accessible name. */
  label: string;
}

export const BackToTopButton: React.FC<BackToTopButtonProps> = ({
  visible,
  onPress,
  bottomOffset,
  label,
}) => {
  const { tier } = useMotionTier();
  const reduced = tier === 'reduced';
  const { width } = useWindowDimensions();

  /* Lazy-init through the house hook: `useRef(new Animated.Value(...)).current` is a
   * ref read during render, which this repo bans (it is also how React 19 warns). */
  const show = useAnimatedValue(0);
  /* A ref, so a fling that crosses the threshold twice does not restart the fade. */
  const wasVisible = useRef(false);

  useEffect(() => {
    if (wasVisible.current === visible) return;
    wasVisible.current = visible;

    Animated.timing(show, {
      toValue: visible ? 1 : 0,
      duration: visible ? 180 : 140,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [show, visible]);

  const animatedStyle = useMemo(
    () => ({
      opacity: show,
      transform: reduced
        ? []
        : [
            { translateY: show.interpolate({ inputRange: [0, 1], outputRange: [TRAVEL, 0] }) },
            { scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
          ],
    }),
    [reduced, show],
  );

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        styles.wrap,
        // Clamped: on a narrow phone the button must not walk over the cards.
        { right: Math.min(GUTTER, Math.max(8, width * 0.04)), bottom: bottomOffset + GUTTER },
        animatedStyle,
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        /* Not a toggle or a menu: it moves the page, and saying so is what makes it
         * usable with a screen reader. */
        accessibilityHint={label}
        hitSlop={8}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Ionicons name="arrow-up" size={20} color={WARM.ink} />
      </Pressable>
      <Text style={styles.label} numberOfLines={1} allowFontScaling={false}>
        {label}
      </Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    alignItems: 'center',
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: WARM.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
    ...PILL_SHADOW,
  },
  buttonPressed: {
    backgroundColor: WARM.sandTint,
  },
  /*
   * The label lives under the circle, not inside it: a 44 dp disc with a word in it
   * stops being a thumb target and starts being a badge. `allowFontScaling={false}`
   * keeps it one line at the largest accessibility size, and the visible text is the
   * same string as the accessible name — two names for one button is how a
   * screen-reader user and a sighted user end up describing different controls.
   */
  label: {
    marginTop: 4,
    /* 11 px is `TYPE_FLOOR` — the premium layer's rule, enforced by a ratchet test
     * that counts every `fontSize` below it. This label started at 10 and the ratchet
     * caught it in CI: `npm test` before staging had passed, because the test scans
     * `git ls-files` and an untracked file is invisible to it. */
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.2,
    color: WARM.muted,
    maxWidth: SIZE + 16,
    textAlign: 'center',
  },
});

export default BackToTopButton;
