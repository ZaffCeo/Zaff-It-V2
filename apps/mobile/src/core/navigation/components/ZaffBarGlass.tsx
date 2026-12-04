/**
 * The dock's frosted glass, rendered as one view clipped to the bar's silhouette.
 *
 * ## Why this is a DOM-level component and not just an `Svg` filter
 *
 * The bar's shape has a notch: a concave cradle with tangent fillets and rounded
 * top corners. A rectangle of glass behind it would flood the notch — the area
 * that must stay open for the disc — and square off the corners: two visible
 * regressions on a bar whose whole identity is that silhouette.
 *
 * `clip-path` takes the *exact same path* the SVG surface is filled with, so the
 * glass and the bar can never disagree about where the edge is. One shape, one
 * source of truth (`buildBarPath`).
 *
 * ## Why the blur is CSS on web and a View on native
 *
 * On web a real `backdrop-filter` is the only thing that blurs *what is actually
 * behind the element* — an `Svg` filter can only blur what is inside the SVG.
 * expo-blur's web implementation is exactly that CSS. On native the same
 * component maps to a real backdrop blur on Android 12+ / iOS, so the call site
 * does not branch; only the clip mechanism does.
 */
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import type { NotchGeometry } from '../notchGeometry';
import { buildBarPath } from '../notchGeometry';

/**
 * Blur strength, in expo-blur's intensity units (web: ~0.2px per unit).
 *
 * 58 ≈ 11.6px of blur on web. This is the upper end of what still shows the page
 * *as colour* behind the glass: category tiles and product photos read as soft
 * blocks of their own hue, which is the effect. Push much past this and the
 * backdrop is a single grey wash — the bar could be opaque and nobody could tell,
 * which is the opposite of a glass surface.
 *
 * The point of a strong blur here is not decoration: it is what lets the tint sit
 * at 40% without the label row losing contrast, because nothing behind the glass
 * has a hard edge left in it to compete with the text.
 */
const BLUR_INTENSITY = 58;

/**
 * How much the glass is tinted, and with what.
 *
 * White, at 26%, painted *over* the blur.
 *
 * Two things are happening in that number. First, white rather than the page's
 * own colour: the glass is meant to read as a pane of frosted material sitting on
 * the page, and a tint of the page colour would make it read as a cut-out of it.
 * Second, 26% rather than a barely-there 10%: this is what makes the bar *more
 * visible* against a busy product grid. It was tried at 40% and that was too far
 * — the bar read as a white slab and lost the page behind it entirely, which is
 * the same "too opaque" failure the dissolve band used to have, just inverted.
 * 26% keeps the frosted brightness while the produce colours behind the bar stay
 * visible as colour.
 *
 * It is capped below 100% on purpose — at full strength there is no backdrop left
 * and the surface is just opaque white, which is a different design.
 */
const GLASS_TINT = Platform.OS === 'web' ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.22)';

export interface ZaffBarGlassProps {
  geo: NotchGeometry;
  /** Bar box height in dp (below the notch's top edge). */
  height: number;
  /** The page colour, so the tint can follow whatever the dock floats over. */
  tone: 'cream' | 'dark';
}

export function ZaffBarGlass({ geo, height, tone }: ZaffBarGlassProps): React.ReactElement | null {
  const path = React.useMemo(() => buildBarPath(geo), [geo]);

  if (!path || geo.width <= 0) return null;

  /*
   * The clip has to be in the *bar's* coordinate space, but the blur panel is
   * positioned at `-discRise` so it can cover the part of the bar that sits
   * behind the disc's cradle. Translating the path up by that same amount keeps
   * the clip and the panel describing the same rectangle.
   *
   * `-webkit-clip-path` is spelled out for Android Chrome, which still requires
   * the prefix for clip-path on some versions.
   */
  const clip = `path('${path}')`;
  const clipStyle =
    Platform.OS === 'web'
      ? ({ clipPath: clip, WebkitClipPath: clip } as object)
      : null;

  return (
    <View
      style={[
        styles.layer,
        { top: -geo.discRise, height: height + geo.discRise },
        clipStyle,
      ]}
      pointerEvents="none"
    >
      <BlurView
        intensity={BLUR_INTENSITY}
        tint={tone === 'dark' ? 'dark' : 'light'}
        /*
         * Saturate lifts what little colour survives the blur back up. Without it
         * a heavy blur desaturates the backdrop towards grey and the glass looks
         * dead; with it, the produce colours behind the bar stay recognisably
         * themselves through the frost.
         */
        // On web this is the only knob that produces a real backdrop blur;
        // expo-blur maps it to `backdrop-filter`.
        style={StyleSheet.absoluteFill}
        experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
      />
      {/* The tint sits *over* the blur, so the glass reads as a tinted sheet
          rather than as a blurred screenshot. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: GLASS_TINT, opacity: tone === 'dark' ? 0.10 : 1 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 0,
    right: 0,
    pointerEvents: 'none',
  },
});

export default ZaffBarGlass;
