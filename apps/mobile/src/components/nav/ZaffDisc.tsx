/**
 * The raised ZAFF disc.
 *
 * ## What the reference shows
 *
 * A gold sphere, not a flat gold circle. Its light comes from the upper left: the
 * top-left quadrant is a bright `#F5C518`-ish gold and the bottom right falls to a
 * deep amber `#C98A05`. There is a soft specular highlight at about 10 o'clock,
 * just inside the ring. The mark on it (the infinity over "ZAFF") is a dark
 * chocolate `#3D2A00`, not black — on a saturated gold, black reads as a hole and
 * the reference's mark clearly has warmth to it.
 *
 * Around the gold sits a **pure white ring, 3dp wide**. Outside that, a wide warm
 * bloom. The bloom is not a traditional drop shadow: it is a radial gold haze that
 * reaches a good 26dp past the ring and visibly tints the petal's glass around the
 * disc. That haze is separate from the disc (see `DISC_BLOOM` below) because it has
 * to paint *over* the petal while the disc paints over the bloom.
 *
 * ## Why the disc is its own component
 *
 * It is the only element in the dock that overlaps two surfaces — the page above
 * the petal and the petal itself. Keeping it separate from the bar means the bar's
 * layout never has to know the disc's size, and the bar can be a plain stadium with
 * no notch cut into it.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ZaffDiscMark } from './ZaffDiscMark';
import { DISC_RING, DISC_SIZE } from './navMetrics';

/** The gold's light end (upper left) — sampled from the reference at 1 o'clock. */
const GOLD_LIGHT = '#F7CE22';
/** The gold's mid tone, which is most of the sphere. */
const GOLD = '#F0B90B';
/** The gold's dark end (lower right). */
const GOLD_DEEP = '#D29105';
/** The mark's ink. Warm chocolate, sampled from the reference's "ZAFF". */
export const DISC_INK = '#3D2A00';

export interface ZaffDiscProps {
  /** Diameter including the white ring. Defaults to the measured 106dp. */
  size?: number;
}

export function ZaffDisc({ size = DISC_SIZE }: ZaffDiscProps): React.ReactElement {
  /*
   * The gold's diameter is the outer size minus both sides of the ring.
   *
   * The ring is drawn as the container's `backgroundColor` and the gold is an
   * inset child, so the two are concentric by construction. Drawing the ring as a
   * `borderWidth` would also work but React Native insets borders, which makes
   * the arithmetic for "gold diameter" depend on the platform's box model — and
   * the mark's size is derived from the gold diameter.
   */
  const goldSize = size - DISC_RING * 2;
  const markSize = Math.round(goldSize * 0.34);

  return (
    <View
      style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LinearGradient
        /*
         * Diagonal, top-left to bottom-right. `start`/`end` are fractions of the
         * box, and 0.15/0.1 → 0.85/0.9 keeps the brightest part of the ramp off the
         * very edge, so the gold does not look like it has a lit rim of its own.
         */
        start={{ x: 0.15, y: 0.1 }}
        end={{ x: 0.85, y: 0.9 }}
        colors={[GOLD_LIGHT, GOLD, GOLD_DEEP]}
        locations={[0, 0.55, 1]}
        style={[styles.gold, { width: goldSize, height: goldSize, borderRadius: goldSize / 2 }]}
      >
        {/*
          The specular. A small, very soft white wash in the upper left, drawn
          under the mark. Without it the gradient alone reads as a flat vignette;
          with it the sphere looks lit from outside the screen.
        */}
        <LinearGradient
          pointerEvents="none"
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.6, y: 0.7 }}
          colors={['rgba(255,255,255,0.42)', 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0)']}
          locations={[0, 0.45, 1]}
          style={[StyleSheet.absoluteFill, { borderRadius: goldSize / 2 }]}
        />

        {/*
          The reference stacks two things on the gold: the infinity loop, then the
          wordmark "ZAFF" beneath it. The loop alone (which an earlier revision
          shipped) reads as a generic brand mark — the wordmark is what makes the
          button say which app it belongs to.

          Both are drawn at sizes derived from the gold's diameter so they scale as
          one lockup: the loop is 34% of the gold and the word is 19% of it.
        */}
        <ZaffDiscMark size={markSize} color={DISC_INK} />
        <Text
          style={[styles.wordmark, { fontSize: Math.round(goldSize * 0.135) }]}
          allowFontScaling={false}
        >
          ZAFF
        </Text>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gold: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  /*
   * The wordmark. Heavy and tightly tracked — the reference's "ZAFF" is unspaced
   * enough that the four letters read as one block, and its weight matches the loop's
   * stem so the lockup looks drawn rather than typed on.
   */
  wordmark: {
    color: DISC_INK,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 1,
    includeFontPadding: false,
  },
});
