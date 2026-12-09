/**
 * The header wordmark — the founder's wordmark, animated.
 *
 * ## What it is
 *
 * "Zaff-It" set in the founder's own artwork: heavy condensed black letterforms
 * with a gold dash standing in for the hyphen. It is not a font we can ship, so
 * it is five transparent WebP slices cut from the supplied artwork at 3x and
 * placed at their original offsets. The alternatives were worse:
 *
 *   • draw it in a font — the letterforms are hand-set; Inter at weight 900 is a
 *     near miss that reads as "some app", not as this brand;
 *   • ship the PNG whole — crisp at any size, but a single flat image, and the
 *     whole point here is that the letters move independently.
 *
 * Total weight is 11 KB for all five slices.
 *
 * ## The animation
 *
 * One entrance, on mount, then nothing. A logo that keeps moving is noise on a
 * screen the user visits many times a day.
 *
 *   1. `Za` rises and fades in.
 *   2. `ff` follows 70ms later.
 *   3. The gold dash pops in with an overshoot — it is the one coloured element,
 *      so it gets the beat.
 *   4. `It` settles last.
 *
 * Each slice carries an 8dp upward offset and zero opacity at t=0, so the read
 * is "assembling into place" rather than "sliding across". Stagger is 70ms, the
 * whole thing is 620ms, and every move is transform + opacity only, which keeps
 * it off the layout thread and on the native driver.
 *
 * ## Reduced motion
 *
 * `usePrefersReducedMotion()` — when set, no animation is created at all and the
 * slices paint at their final position on the first frame.
 *
 * ## Why not Lottie here
 *
 * Lottie is the right tool for a flourish that has to be authored as vector
 * paths (the tab bar's rings and shimmer are exactly that). This is five raster
 * slices moving in a straight line — a Lottie file would either embed the same
 * five bitmaps or replace them with a hand-traced approximation of the
 * founder's letterforms, and the second is not acceptable. Lottie is used
 * elsewhere in the app for things that genuinely need it.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';

/**
 * The five slices, in reading order.
 *
 * `x` and `w` are in the artwork's own units (source pixels ÷ 3) so the whole
 * run can be scaled by setting one height: every slice is laid out on a
 * `height: WORDMARK_H` frame and scaled with it. Deriving each width from the
 * height rather than hard-coding a pixel size is what keeps the wordmark crisp
 * and correctly kerned at any header height.
 */
const WORDMARK_H = 163;

const SLICES = [
  { key: 'z', x: 0, w: 121, delay: 0, source: require('../../assets/wordmark/wordmark-z.webp') },
  { key: 'a', x: 128, w: 120, delay: 0, source: require('../../assets/wordmark/wordmark-a.webp') },
  {
    key: 'ff',
    x: 263,
    w: 157,
    delay: 70,
    source: require('../../assets/wordmark/wordmark-ff.webp'),
  },
  {
    key: 'dash',
    x: 422,
    w: 63,
    delay: 150,
    source: require('../../assets/wordmark/wordmark-dash.webp'),
  },
  {
    key: 'it',
    x: 506,
    w: 123,
    delay: 230,
    source: require('../../assets/wordmark/wordmark-it.webp'),
  },
] as const;

/** Total width of the run, in the same units as `x` above. */
const WORDMARK_W = 630;

/** How far each slice travels to meet its resting position, in dp. */
const RISE = 8;

interface AnimatedWordmarkProps {
  /** Rendered height in dp. Width follows from the artwork's ratio. */
  height?: number;
}

export function AnimatedWordmark({ height = 22 }: AnimatedWordmarkProps): React.JSX.Element {
  const reduced = usePrefersReducedMotion();

  /**
   * One value per slice.
   *
   * Created once and never re-created: if these were rebuilt on a re-render the
   * entrance would replay every time the header re-rendered, which on the home
   * screen is every cart change.
   */
  const values = useMemo(
    () => SLICES.map(() => new Animated.Value(reduced ? 1 : 0)),
    // `reduced` is read once, on mount. A live change to the OS setting is
    // handled by `usePrefersReducedMotion` re-rendering this component, and the
    // effect below snaps the values — see its dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const played = useRef(false);

  useEffect(() => {
    if (reduced) {
      // Reduced motion, or the setting was switched on mid-entrance: snap.
      values.forEach((v) => v.setValue(1));
      played.current = true;
      return;
    }
    if (played.current) return;
    played.current = true;

    const steps = values.map((value, i) =>
      Animated.timing(value, {
        toValue: 1,
        duration: 340,
        delay: SLICES[i]?.delay ?? 0,
        easing: Easing.out(Easing.cubic),
        // Opacity and translate only — this is what lets the whole entrance run
        // on the UI thread while the product list is still loading.
        useNativeDriver: true,
      }),
    );
    const group = Animated.parallel(steps);
    group.start();
    return () => group.stop();
  }, [reduced, values]);

  const scale = height / WORDMARK_H;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Zaff-It"
      style={[styles.frame, { height, width: WORDMARK_W * scale }]}
    >
      {SLICES.map((slice, i) => {
        const isDash = slice.key === 'dash';
        // The dash overshoots slightly: it is the one accent, and a plain fade
        // alongside four dark letters reads as an afterthought.
        const transform = [
          {
            translateY: values[i]!.interpolate({
              inputRange: [0, 1],
              outputRange: [isDash ? 0 : RISE, 0],
            }),
          },
          {
            scale: isDash
              ? values[i]!.interpolate({
                  inputRange: [0, 0.7, 1],
                  outputRange: [0.4, 1.12, 1],
                })
              : 1,
          },
        ];
        return (
          <Animated.View
            key={slice.key}
            style={{
              position: 'absolute',
              left: slice.x * scale,
              top: 0,
              width: slice.w * scale,
              height,
              opacity: values[i],
              transform,
            }}
          >
            <Image
              source={slice.source}
              style={styles.slice}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              // The frame already carries the label; five unlabelled images
              // would otherwise each become a stop in the a11y tree.
              accessible={false}
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: 'relative',
  },
  slice: {
    width: '100%',
    height: '100%',
  },
});

export default AnimatedWordmark;
