/**
 * The pill's body: a near-black capsule whose bottom edge is notched around the
 * ZAFF button, with a gold rim running the whole way round.
 *
 * ```text
 *   ╭────────────────────────────────────────────╮   ← rim: one unbroken line
 *   │                                            │
 *   ╰──────────────╮                  ╭──────────╯
 *                  ╰──╭────────────╮──╯             ← the saddle (see saddleGeometry)
 *                     │    ZAFF    │
 * ```
 *
 * ## Why this is its own component
 *
 * The shell is the only part of the pill that is *geometry*: a path computed from
 * the window width, the capsule height and the disc's rise. Every other part is a
 * row of text and discs. Keeping the geometry here means the pieces inside it can
 * be rearranged, restyled or replaced without touching a single SVG number — and
 * that the notch can be tested (see `nav-saddle-geometry.test.ts`) without mounting
 * a component.
 *
 * ## The content band
 *
 * The notch is not a decorative cut: it removes real estate from the bottom of the
 * capsule, in the horizontal middle, exactly where a centred row would otherwise
 * put its text. So the shell does not let children fill the whole height. It hands
 * them a band of `height - dip`, anchored to the *top* edge, and centres its
 * children inside that band. That one rule is what keeps a two-line summary off
 * the gold disc at every width and every disc rise — the earlier version instead
 * carried a hand-tuned `paddingBottom: 12` in the row, which was correct for
 * exactly one height.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { LinearGradient as SvgLinearGradient, Path, Stop as SvgStop } from 'react-native-svg';
import { buildSaddlePath, saddleGeometry } from '@/core/navigation/docks/saddleGeometry';
import { GLASS_PALETTE, glassPathBlurStyle } from '@/shared/ui';
import { PILL_HEIGHT, PILL_PAD_X } from './pillTheme';

export interface PillSaddleShellProps {
  /** Width of the capsule in dp — the window minus the dock's gutters. */
  width: number;
  /** How far the ZAFF disc rises above the dock's top edge. Cut the notch for it. */
  discRise: number;
  /** Capsule height. Defaults to the shipped 60dp. */
  height?: number;
  /** Row content. Rendered inside the content band, never under the notch. */
  children: React.ReactNode;
  /** Extra style for the content row (alignment overrides, mostly). */
  contentStyle?: ViewStyle;
}

/** The interior of the capsule: the fill, the rim, and the band children live in. */
export function PillSaddleShell({
  width,
  discRise,
  height = PILL_HEIGHT,
  children,
  contentStyle,
}: PillSaddleShellProps): React.ReactElement {
  /*
   * One path, two paints.
   *
   * Fill and rim are the *same* `d`, so the gold line follows the saddle and both
   * capsule ends without a seam — the reason this is an SVG rather than a styled
   * View, which cannot express a notched bottom edge at all.
   */
  const geo = useMemo(() => saddleGeometry(width, height, discRise), [width, height, discRise]);
  const path = useMemo(() => buildSaddlePath(geo), [geo]);
  const bandHeight = Math.max(0, height - geo.dip);

  const glass = GLASS_PALETTE.dark;

  return (
    <View style={[styles.shell, { width, height }]}>
      {/*
        The GlassPanel blur, clipped to the saddle path. It sits under the
        translucent fill, so the capsule reads as dark frosted glass over the
        page instead of a solid black slab. Native keeps the fill and rim.
      */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, glassPathBlurStyle(path, 18)]} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <SvgLinearGradient id="pillShellFill" x1="0" y1="0" x2="0" y2="1">
          <SvgStop offset="0" stopColor={glass.fill} stopOpacity={1} />
          <SvgStop offset="1" stopColor={glass.fill} stopOpacity={1} />
        </SvgLinearGradient>
        <SvgLinearGradient id="pillShellRim" x1="0" y1="0" x2="1" y2="0">
          <SvgStop offset="0" stopColor={glass.rim} stopOpacity={1} />
          <SvgStop offset="1" stopColor={glass.rim} stopOpacity={1} />
        </SvgLinearGradient>
        <Path d={path} fill="url(#pillShellFill)" />
        <Path
          d={path}
          fill="none"
          stroke="url(#pillShellRim)"
          strokeWidth={1}
          strokeLinejoin="round"
        />
      </Svg>
      {/* The same one-pixel top sheen GlassPanel draws. */}
      <View pointerEvents="none" style={[styles.sheen, { backgroundColor: glass.sheen }]} />

      <View style={[styles.band, { height: bandHeight }, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    /* The children own the touch target; the shell itself is paint. */
    position: 'relative',
  },
  /**
   * The content band.
   *
   * `alignItems: 'center'` vertically centres the row inside the *band*, not the
   * capsule — with the notch eating the bottom 21dp, centring in the capsule
   * would push the second text line into the crescent.
   */
  band: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: PILL_PAD_X,
  },
  sheen: {
    position: 'absolute',
    top: 1,
    left: 26,
    right: 26,
    height: 1,
    borderRadius: 0,
    opacity: 0.7,
  },
});
