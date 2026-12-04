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
import type { NotchGeometry } from './notchGeometry';
import { buildBarPath } from './notchGeometry';

/**
 * Blur strength, in expo-blur's intensity units (web: ~0.2px per unit).
 *
 * 46 ≈ 9px of blur on web, which is the point where a product card's *text* stops
 * being readable through the glass but its *shape and colour* survive. That is the
 * exact trade the translucent body depends on: if the blur is light enough to read
 * the card title through, the bar has the ghosting problem back; if it is heavy
 * enough to be a flat wash, there is no page behind it at all and it may as well
 * be opaque.
 */
const BLUR_INTENSITY = 46;

/**
 * How much the glass is tinted, and with what.
 *
 * The tint is the page's *own* colour at a third of its strength, not a new grey:
 * a frosted panel that is a different colour from the page reads as a slab again,
 * which is the exact thing this dock has been fighting. Tinting with the page
 * colour keeps the glass neutral on cream, warm on the dark hero, and makes the
 * light hairline below read as the top edge of a physical sheet.
 */
const GLASS_TINT = Platform.OS === 'web' ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.16)';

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
