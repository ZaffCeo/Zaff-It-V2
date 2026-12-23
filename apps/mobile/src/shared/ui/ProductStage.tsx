/**
 * Product imagery, staged.
 *
 * ── WHAT THIS SOLVES ───────────────────────────────────────────────────────
 * A catalogue photo arrives on a background we do not control: a supplier's
 * catalogue page, a shop counter, a wooden table, sometimes a white studio. Put
 * that rectangle inside a cream card and it reads as a picture pasted onto a
 * card — a visible box with its own colours fighting the card's, which is what
 * makes a grocery grid look cheap next to the reference screenshots.
 *
 * So the same image is used twice:
 *
 *   back   the image, scaled up, blurred hard, then washed toward the card
 *          colour — it becomes a soft glow of the product's own palette
 *   front  the image, contained, on top of that glow
 *
 * The card then has no hard edge to notice: the photograph's colour bleeds into
 * the card and the product sits in a pool of its own light. One image, one
 * network request (expo-image caches the decode and serves the second layer from
 * memory), no assets to pre-generate, and it works for a bundled `require` and a
 * remote URL alike.
 *
 * ── WHY NOT A PRECOMPUTED BLUR ─────────────────────────────────────────────
 * Generating a blurred backdrop per product would be the better answer for a
 * catalogue we own end to end — it is one WebP variant instead of two live
 * decodes. It is the wrong answer *today*: the app renders bundled pack art for
 * 16 SKUs plus whatever a merchant uploads, the ZISE variant pipeline is only
 * half built, and a missing variant would mean a blank tile. When the registry
 * can serve `ambient` derivatives for every asset, this component is the one
 * place that changes.
 *
 * ── COST ───────────────────────────────────────────────────────────────────
 * Two `Image` views per tile. The blurred layer is deliberately *small*: it is
 * blurring to smudge, so `blurRadius` is tuned per size rather than shared, and
 * the foreground keeps the sharp decode. No blocking transforms, no work on the
 * JS thread, and the same `cachePolicy` the tiles already use.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image, type ImageSource } from 'expo-image';

import { RADII } from '@zaff-it/shared/tokens';
export interface ProductStageProps {
  /** The photograph. A remote URL or a bundled `require`. */
  source: ImageSource | number | null;
  /** Card surface colour the glow fades into — pass the token, not a literal. */
  surfaceColor: string;
  /** Slightly deeper surface for the empty/fallback state. */
  fallbackColor: string;
  /** Blur radius, tuned per size: ~26 for a 96px tile, ~40 for a 264px hero. */
  blurRadius?: number;
  /** Padding around the foreground image, so the product is not edge-to-edge. */
  inset?: number;
  /**
   * `flat` — one surface, no backdrop.
   *
   * The default stage paints a blurred copy of the photograph behind a contained copy,
   * fades it into the card and draws a contact shadow under the product. On a pack shot
   * that was cut on a warm ground this reads as a pedestal. On the catalogue's ordinary
   * supplier photographs — which arrive **already inside a white or pale rectangle** — the
   * blurred halo traces that rectangle as a visible edge, and the tile reads as a framed
   * picture of a product rather than a product.
   *
   * That is the "sab frame me hai" the founder kept pointing at, and it is a property of
   * the stage, not of the photographs: the fix is to stop drawing something behind them.
   * `flat` fills the tile with the card's own surface so a white-ground photo bleeds into
   * the tile with no edge, and photographs the same way the references do (a square, a
   * radius, nothing else).
   */
  flat?: boolean;
  style?: StyleProp<ViewStyle>;
  /** The soft ellipse under the product. Off for very small thumbnails. */
  hasShadow?: boolean;
  /** Rendered instead of the image when `source` is null (emoji, icon). */
  children?: React.ReactNode;
  accessibilityLabel?: string;
  /** Badges and chips — always above both layers. */
  overlay?: React.ReactNode;
  /**
   * Identity of the thing being drawn — passed to `expo-image` as `recyclingKey`.
   *
   * A virtualised list reuses the *view* under a recycled cell, and without a key
   * `expo-image` keeps the previous source on screen until the new one decodes: during a
   * fast scroll that is a frame or three of somebody else's product. The key makes the
   * two layers clear themselves the moment the cell is reused, which is the difference
   * between a grid that looks like it is swapping pictures and one that simply scrolls.
   */
  recyclingKey?: string;
}

/* Wash strength: how much of the card colour is laid over the blurred copy. */
const WASH_PUBLIC = 'rgba(255, 252, 244, 0.62)';
const WASH_DEEP = 'rgba(255, 252, 244, 0.74)';

/**
 * `#RRGGBB` → `rgba(r, g, b, a)`.
 *
 * The fade used to be an `expo-linear-gradient`, which is the obvious tool and
 * the wrong one here: `ProductCard` is on the home path, so importing the
 * gradient module pulled it into the entry chunk and put the bundle 2 KB over
 * its budget. Eight stacked slices cost nothing, cannot be purged into another
 * chunk, and at this size are indistinguishable from a real gradient.
 */
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(255, 252, 244, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/*
 * Steps of the bottom fade into the card. Four is enough at this size — on a
 * cream card the eye reads the ramp, not the steps — and each extra slice is
 * bytes in the entry chunk this component already had to justify.
 */
const FADE_STEPS = 4;
const FADE_SPAN = 0.45;

export const ProductStage: React.FC<ProductStageProps> = ({
  source,
  surfaceColor,
  fallbackColor,
  blurRadius = 26,
  inset = 10,
  hasShadow = true,
  flat = false,
  style,
  children,
  accessibilityLabel,
  overlay,
  recyclingKey,
}) => {
  const hasImage = source !== null && source !== undefined;

  if (flat) {
    return (
      <View style={[styles.container, { backgroundColor: surfaceColor }, style]}>
        {hasImage ? (
          <View style={[styles.foreground, { padding: inset }]}>
            <Image
              source={source}
              style={styles.foregroundImage}
              contentFit="contain"
              cachePolicy="memory-disk"
              transition={120}
              recyclingKey={recyclingKey}
              accessibilityLabel={accessibilityLabel}
            />
          </View>
        ) : (
          <View style={[styles.foreground, { backgroundColor: surfaceColor }]}>{children}</View>
        )}
        {overlay}
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: fallbackColor }, style]}>
      {hasImage ? (
        <>
          {/*
           * Scaled past the frame on purpose: a blurred image has soft edges, and
           * scaling stops an unblurred border from creeping in at the corners.
           */}
          <Image
            source={source}
            style={[StyleSheet.absoluteFill, styles.backdrop]}
            contentFit="cover"
            blurRadius={blurRadius}
            cachePolicy="memory-disk"
            transition={null}
            recyclingKey={recyclingKey}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID="product-stage-backdrop"
          />

          {/* Lift the glow toward the card colour so the tile reads as one surface. */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: WASH_PUBLIC }]} />

          {/*
           * The merge: the bottom of the stage fades into the card, so there is
           * no line where the picture stops and the card begins.
           */}
          <View style={[StyleSheet.absoluteFill, styles.fade]} pointerEvents="none">
            {Array.from({ length: FADE_STEPS }, (_, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  backgroundColor: withAlpha(surfaceColor, ((i + 1) / FADE_STEPS) ** 1.6),
                }}
              />
            ))}
          </View>

          {/*
           * Contact shadow. A product photo with no shadow floats; the same photo
           * with a soft ellipse under it sits on something. This is the whole
           * difference between "image pasted in a card" and "product on a
           * pedestal", and it costs one View per tile.
           *
           * Deliberately not `shadowColor`/`elevation`: those are platform
           * shadows of the *box*, which is the rectangle we are trying to hide.
           * This is a drawn ellipse under the product instead.
           */}
          {hasShadow ? (
            <View style={styles.contactShadow} pointerEvents="none" testID="product-stage-shadow" />
          ) : null}

          <View style={[styles.foreground, { padding: inset }]}>
            <Image
              source={source}
              style={styles.foregroundImage}
              contentFit="contain"
              cachePolicy="memory-disk"
              transition={120}
              recyclingKey={recyclingKey}
              accessibilityLabel={accessibilityLabel}
            />
          </View>
        </>
      ) : (
        <View style={[styles.foreground, { backgroundColor: WASH_DEEP }]}>{children}</View>
      )}

      {overlay}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  backdrop: {
    /* Overscan: the blur bleeds inward, so the edges must be off-frame. */
    transform: [{ scale: 1.18 }],
  },
  /*
   * Absolute rather than `flex: 1`: callers style this box with
   * `alignItems: 'center'` (a 96px tile does), and a flex child under a centred
   * parent collapses to its content width — which made the foreground image
   * zero-sized in the card the first time this was wired up.
   */
  /*
   * Sits under the product, above the fade. Width is a percentage of the stage so
   * it scales with the tile; the opacity is low because it is read as light, not
   * as a line.
   */
  contactShadow: {
    position: 'absolute',
    left: '28%',
    right: '28%',
    bottom: '17%',
    height: 10,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(45, 36, 22, 0.10)',
    transform: [{ scaleY: 0.55 }],
  },
  /* The fade occupies the bottom slice of the stage, not all of it. */
  fade: {
    top: `${(1 - FADE_SPAN) * 100}%`,
  },
  foreground: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foregroundImage: {
    width: '100%',
    height: '100%',
  },
});
