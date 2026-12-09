import React from 'react';
import { View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

/**
 * The ZaffID emblem — infinity-Z inside a brushed champagne-gold seal.
 *
 * ── WHAT THIS IS, AND WHAT IT IS NOT ────────────────────────────────────────
 * It is a mark: concentric rings, an engraved tick band, and the infinity-Z at
 * the centre. It is **not** a biometric scanner, an iris reader or a
 * fingerprint sensor, and nothing in this file or on this screen should suggest
 * one exists.
 *
 * That distinction matters more here than anywhere else in the app. ZaffID does
 * not authenticate anything yet — there is no SSO, and `public_zaffid_lookup()`
 * is defined in migration 029 and called from nowhere. A badge that looks like
 * a hardware sensor, on a screen that says "coming soon", is a claim the backend
 * cannot back. So the emblem is drawn as an *identity seal*: layered metal,
 * engraved ticks, a glyph. It reads as an emblem at 120px and as a plate at
 * 300px, and at neither size does it pretend to read your eye.
 *
 * ── WHY SVG AND NOT A PNG ───────────────────────────────────────────────────
 * The founder's reference is a raster. A raster mark has to ship at 3x density
 * (this one would be ~400KB) and cannot be re-tinted when the brand hue moves.
 * `react-native-svg` is already in the bundle
 * (`ZaffDiscMark`, the login hero, the trust footer all use it), so this adds
 * zero dependencies and stays crisp at any size.
 *
 * ── NO NEW GOLD ─────────────────────────────────────────────────────────────
 * The theme derives every gold from `PALETTE.brand` in OKLCH on purpose:
 * "Nobody hand-picks a second gold." These stops are the brand's sheen, base
 * and shaded step, passed in by the caller, so when the brand hue
 * moves this mark moves with it — and when the founder eventually decides the
 * cream-canvas question, the mark does not have to be redrawn.
 */
export interface ZaffIdEmblemProps {
  /** Outer diameter in px. The mark is drawn in a 200×200 viewBox and scales. */
  size?: number;
  /** Metal tones, derived from the brand ramp by the caller. */
  goldLight: string;
  goldMid: string;
  goldDeep: string;
  /** Darkest recess behind the metal — the plate the mark is struck into. */
  recess: string;
  /** What a screen reader says. Translated at the call site, never here. */
  label: string;
}

export const ZaffIdEmblem: React.FC<ZaffIdEmblemProps> = ({
  size = 148,
  goldLight,
  goldMid,
  goldDeep,
  recess,
  label,
}) => (
  <View accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Defs>
        {/* The metal: light at upper-left, deep at lower-right, like brushed
            champagne catching a single warm light source. */}
        <SvgLinearGradient id="metal" x1="0" y1="0" x2="0.75" y2="1">
          <Stop offset="0" stopColor={goldLight} />
          <Stop offset="0.42" stopColor={goldMid} />
          <Stop offset="0.72" stopColor={goldLight} />
          <Stop offset="1" stopColor={goldDeep} />
        </SvgLinearGradient>
        {/* A second, cooler pass so the ticks read as engraved rather than
            painted on — the same light at a different angle. */}
        <SvgLinearGradient id="metalCross" x1="1" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={goldLight} stopOpacity="0.9" />
          <Stop offset="0.5" stopColor={goldMid} stopOpacity="0.35" />
          <Stop offset="1" stopColor={goldDeep} stopOpacity="0.75" />
        </SvgLinearGradient>
        {/* The recess: darkest at the centre, so the glyph appears struck. */}
        <RadialGradient id="recess" cx="0.5" cy="0.42" r="0.62">
          <Stop offset="0" stopColor={recess} stopOpacity="1" />
          <Stop offset="0.68" stopColor={recess} stopOpacity="0.94" />
          <Stop offset="1" stopColor={goldDeep} stopOpacity="0.5" />
        </RadialGradient>
      </Defs>

      {/* ── Outer ring ────────────────────────────────────────────────────── */}
      <Circle cx="100" cy="100" r="92" fill="url(#metal)" />
      <Circle cx="100" cy="100" r="92" fill="url(#metalCross)" opacity="0.35" />
      <Circle
        cx="100"
        cy="100"
        r="92"
        fill="none"
        stroke={goldLight}
        strokeWidth="1.2"
        opacity="0.85"
      />
      {/* Inner bevel — a dark hairline under the ring is what makes metal read
          as thick rather than flat. */}
      <Circle
        cx="100"
        cy="100"
        r="85"
        fill="none"
        stroke={recess}
        strokeWidth="2.4"
        opacity="0.55"
      />
      <Circle
        cx="100"
        cy="100"
        r="83"
        fill="none"
        stroke={goldDeep}
        strokeWidth="1"
        opacity="0.9"
      />

      {/* ── Engraved tick band ────────────────────────────────────────────── */}
      {Array.from({ length: 72 }).map((_, i) => {
        const angle = (i * 360) / 72;
        const major = angle % 30 === 0;
        return (
          <Line
            key={i}
            x1="100"
            y1={major ? 13 : 16}
            x2="100"
            y2={major ? 24 : 21}
            stroke={major ? goldLight : recess}
            strokeWidth={major ? 1.6 : 1}
            strokeOpacity={major ? 0.95 : 0.5}
            transform={`rotate(${angle} 100 100)`}
          />
        );
      })}
      <Circle
        cx="100"
        cy="100"
        r="73"
        fill="none"
        stroke={goldDeep}
        strokeWidth="1"
        opacity="0.8"
      />
      <Circle
        cx="100"
        cy="100"
        r="70"
        fill="none"
        stroke={goldLight}
        strokeWidth="0.8"
        opacity="0.5"
      />

      {/* Fine radial hairlines between the ticks and the gut — the "brushed"
          texture. At 148px they are a shimmer; at 300px they are visible
          brushing, which is the point of a metal mark. */}
      {Array.from({ length: 36 }).map((_, i) => {
        const angle = (i * 360) / 36 + 5;
        return (
          <Line
            key={`h${i}`}
            x1="100"
            y1="27"
            x2="100"
            y2="69"
            stroke={goldLight}
            strokeWidth="0.5"
            strokeOpacity="0.22"
            transform={`rotate(${angle} 100 100)`}
          />
        );
      })}

      {/* ── Inner plate ───────────────────────────────────────────────────── */}
      <Circle cx="100" cy="100" r="68" fill="url(#recess)" />
      <Circle
        cx="100"
        cy="100"
        r="68"
        fill="none"
        stroke={goldDeep}
        strokeWidth="1.4"
        opacity="0.9"
      />
      <Circle
        cx="100"
        cy="100"
        r="63"
        fill="none"
        stroke={goldLight}
        strokeWidth="0.7"
        opacity="0.35"
      />

      {/* ── The glyph: a Z over an infinity ───────────────────────────────
          Two loops meeting in the middle, and a Z struck across them. The loop
          is held at 55% so the letter wins: at 148px the screen reader's eye
          should land on "Z", not on a figure-eight.

          Drawn as two paths rather than one, because they are two ideas — the
          thing that crosses every app, and the letter that names it. A single
          continuous path (the first version) turned the crossing into a slash
          through the middle rather than a letter. */}
      <G>
        <Path
          d="M 84 68 C 65 63, 52 79, 52 100 C 52 121, 65 137, 84 132
             C 100 128, 100 72, 116 68 C 135 63, 148 79, 148 100
             C 148 121, 135 137, 116 132 C 100 128, 100 72, 84 68 Z"
          fill="none"
          stroke="url(#metal)"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.55"
        />
        <Path
          d="M 78 80 L 122 80 L 78 120 L 122 120"
          fill="none"
          stroke="url(#metal)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* The Z's own specular — a light core along the diagonal, which is what
            makes solid metal read as a bevelled cut rather than a bar. */}
        <Path
          d="M 78 80 L 122 80 L 78 120 L 122 120"
          fill="none"
          stroke={goldLight}
          strokeWidth="1.3"
          strokeOpacity="0.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </G>

      {/* Two cardinal rivets — the detail that turns a circle into an object. */}
      <Circle cx="100" cy="7" r="2.6" fill="url(#metal)" />
      <Circle cx="100" cy="193" r="2.6" fill="url(#metal)" />
      <Circle cx="7" cy="100" r="2.6" fill="url(#metal)" />
      <Circle cx="193" cy="100" r="2.6" fill="url(#metal)" />
    </Svg>
  </View>
);
