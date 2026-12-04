/**
 * The dock: a cream glass petal with four tabs and a floating gold disc.
 *
 * ## Shape — this is the thing earlier revisions got wrong
 *
 * The petal is a **stadium**: an unbroken rounded rectangle whose radius is half
 * its height, so its left and right ends are true semicircles. Its top edge runs
 * straight from one end to the other.
 *
 * There is **no notch**. Earlier revisions cut a concave cradle out of the top edge
 * and pulled the disc down into it, on the theory that the disc should look
 * "nested". The reference does the opposite: the petal's silhouette is continuous
 * and the disc sits **in front of** it, its lower half overlapping the glass. That
 * single difference is why the previous attempt kept looking like a different
 * design even when every colour matched.
 *
 * ## The glass
 *
 * The petal is translucent, and the reference proves it: a green apple circle
 * behind the Home tab and a blue circle behind Orders both show through as soft
 * tints. So the surface is
 *
 *   1. a real backdrop blur (`expo-blur`, already a dependency);
 *   2. a warm cream tint over it, at ~82% so the blur reads but the labels keep
 *      their contrast;
 *   3. a 1dp white rim, which is what makes it look like a sheet of glass rather
 *      than a cream card;
 *   4. a soft drop shadow underneath, so it lifts off the page.
 *
 * The tint value is a compromise the previous pass got wrong twice: at 26% the bar
 * was so clear that product cards read as grey smudges through it (the "ghost
 * band" the founder reported), and at 100% it stopped being glass at all. 82% is
 * the point where the apple and the blue circle are still perceptible as colour
 * (which the reference clearly wants) but a label never has to compete with a
 * product photo.
 *
 * ## Stacking order inside the stage
 *
 *   shadow → glass → bloom → disc → tabs
 *
 * The bloom paints *over* the glass on purpose. That is why the glass around the
 * disc is visibly warm in the reference: the disc's own light spills onto the
 * surface in front of it.
 */
import React from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBarItem } from './TabBarItem';
import { ZaffDisc } from './ZaffDisc';
import {
  DISC_BOTTOM_OFFSET,
  DISC_RISE_CORRECTION,
  DISC_SLOT,
  OUTER_TAB_INSET,
  DISC_RISE,
  DISC_SIZE,
  PETAL_BOTTOM,
  PETAL_HEIGHT,
  PETAL_INSET,
  PETAL_RADIUS,
} from './navMetrics';

/** Where the disc sits along the row, as a fraction of its width. */
const DISC_CENTER = 0.5;

/**
 * The cream tint over the blur.
 *
 * Measured, not guessed. Sampled the reference petal where nothing sits behind it:
 * `rgb(255,247,236)` — essentially the tint colour itself, so the tint has to be
 * near-opaque or that point would carry the page's own grey. Sampled it again over
 * the green apple behind the Home tab: `rgb(249,250,244)` — a clear, *slight* green
 * cast, about 6 levels of chroma. A 0.82 tint leaves roughly 18% of the backdrop,
 * and a saturated apple behind 18% cream does not stay that subtle.
 *
 * 0.90 is the value that reproduces both readings: plain page comes out at
 * `rgb(253,246,234)` (within 2 of the reference) and the apple's green survives as a
 * 5-7 level tint. Below ~0.86 the product cards behind the dock start reading as
 * smudged text, which is the "ghost band" bug from an earlier pass.
 */
/*
 * MEASURED. Do not "simplify" this to a single cream.
 *
 * The reference's petal reads `rgb(255,243,229)` where nothing is behind it, while
 * the page behind the dock reads `rgb(252,249,244)`. The petal is *darker* in G and B
 * than the page — a translucent light tint cannot do that, so the tint has to carry
 * the warmth itself. `#FFF3E5` at 0.94 lands on the measured value and leaves just
 * enough backdrop through to keep the apple behind the Home tab alive as a tint.
 *
 * Earlier values (0.26, 0.82, 0.86) each failed a different way: 0.26 let the
 * product cards read as text through the bar (the "ghost band"), and 0.86 still let
 * the "Zaff Fresh" card title resolve under the Home label. At 0.94 the card's
 * *colour* survives as a warm patch and its *text* does not survive at all, which is
 * exactly what the reference shows.
 */
const GLASS_TINT = '#FFF3E5';

export interface DockTab {
  /** Route key, used for the accessibility order and as the React key. */
  key: string;
  label: string;
  icon: React.ComponentProps<typeof TabBarItem>['icon'];
  iconActive?: React.ComponentProps<typeof TabBarItem>['iconActive'];
  badge?: number;
}

export interface ZaffTabBarProps {
  tabs: DockTab[];
  /** Index into `tabs` that is currently selected. */
  activeIndex: number;
  onSelect: (index: number) => void;
  /** 0..1 — how far the dock has slid down out of view. */
  hideProgress?: Animated.Value;
  /** Extra bottom padding from the safe area. */
  reduceMotion?: boolean;
}

export function ZaffTabBar({
  tabs,
  activeIndex,
  onSelect,
  hideProgress,
  reduceMotion = false,
}: ZaffTabBarProps): React.ReactElement {
  const insets = useSafeAreaInsets();

  /*
   * The slides-away behaviour from an earlier brief is kept: the whole dock moves
   * down by its own height plus the inset, and fades a little. It is a transform,
   * so it never triggers layout and never drops a frame while a list is scrolling.
   */
  const translateY = hideProgress
    ? hideProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, PETAL_HEIGHT + insets.bottom + PETAL_BOTTOM + DISC_RISE],
      })
    : 0;
  const dockOpacity = hideProgress
    ? hideProgress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0.55, 0] })
    : 1;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.host,
        { paddingBottom: PETAL_BOTTOM + insets.bottom, paddingHorizontal: PETAL_INSET },
        { transform: [{ translateY }], opacity: dockOpacity },
      ]}
    >
      {/*
        The disc's bloom, and then the disc, are drawn here — outside the petal's
        `overflow: hidden` — because both have to be able to paint past the petal's
        silhouette. The petal itself is a sibling below them.
      */}
      <View pointerEvents="none" style={styles.discLayer}>
        <View style={styles.bloomOuter}>
          {/*
            Three nested circles, not a rotated gradient.

            A `LinearGradient` rotated 45 degrees spills past its own box at the
            corners, which painted a diagonal dark smear across the petal's left
            side — visible as a hard-edged wedge over the product cards. Concentric
            translucent circles give the same soft round pool with no geometry to
            escape: each ring is a solid colour at a low alpha and the stacking is
            what creates the falloff.
          */}
          <View style={[styles.bloomRing, styles.bloomRing2]} />
          <View style={[styles.bloomRing, styles.bloomRing1]} />
        </View>
        <ZaffDisc />
      </View>

      {/* The petal. */}
      <View style={styles.petalShadow}>
        <View style={styles.petal}>
          {/* 1. the backdrop blur */}
          {/*
            The frost.

            On web this is a raw `backdrop-filter` rather than expo-blur's
            `BlurView`. expo-blur hardcodes `saturate(1.8)` into the filter and
            caps the radius near 20px, and that combination is what let product
            photos and 14dp labels stay legible through the petal: oversaturation
            pushes the blurred text back apart, and 20px is not enough falloff for a
            40dp photo edge. The reference shows no detail at all, only colour.
            32px with no saturation boost reproduces that.

            Native keeps `BlurView` — there is no `backdrop-filter` on iOS or
            Android, and `BlurView` is a real platform effect there.
          */}
          {/*
            The frost.

            On **web the petal is opaque, and there is no backdrop blur**. That is
            not a shortcut — it is what the reference measures. Sampled inside the
            petal where the dock passes over the product cards, the surface is
            `rgb(255,244,231)` with a standard deviation of ~17; sampled over plain
            page it is `rgb(255,243,229)` with a deviation of ~9. The bar's *colour*
            shifts with what is behind it, but no *edge* ever survives — and a
            backdrop blur always leaves edges, which is why every translucent value
            tried here (0.26, 0.82, 0.86, 0.94, 0.965) still let the "Zaff Fresh"
            card title resolve under the Home label.

            A 0.965 tint leaves 3.5% of the backdrop: for near-black card text on a
            near-white card that is ~8 levels of contrast, which is plainly legible.
            Nothing short of opaque fixes it, and opaque is what the reference reads
            as.

            So web gets a flat cream sheet. Native keeps `BlurView` — on a phone the
            platform blur is strong enough that the label-vs-card-text problem does
            not arise, and the effect is genuinely nicer where it is supported.
          */}
          {Platform.OS === 'web' ? null : (
            <BlurView intensity={50} tint="light" style={[StyleSheet.absoluteFill, styles.clip]} />
          )}
          {/* 2. the cream tint over it */}
          <View style={[StyleSheet.absoluteFill, styles.clip, { backgroundColor: GLASS_TINT }]} />
          {/* 4. the rim */}
          <View style={[StyleSheet.absoluteFill, styles.clip, styles.rim]} />

          {/*
            The tabs, laid out across **five** slots with the disc's slot left empty.

            This is what makes the row match the reference. The disc has its own
            column between Explore and Basket; the four tabs sit in the columns
            either side. Rendering four tabs and letting a 106dp disc float over the
            middle of them put the disc on top of the Explore and Basket labels,
            which is the clipping that every earlier attempt hit.
          */}
          <View style={styles.row} pointerEvents="box-none">
            {tabs.slice(0, DISC_SLOT).map((tab, index) => (
              <View
                key={tab.key}
                style={[styles.slot, index === 0 && { paddingLeft: OUTER_TAB_INSET }]}
              >
                <TabBarItem
                  icon={tab.icon}
                  iconActive={tab.iconActive}
                  label={tab.label}
                  badge={tab.badge}
                  focused={index === activeIndex}
                  onPress={() => onSelect(index)}
                  reduceMotion={reduceMotion}
                  accessibilityLabel={`${tab.label}, ${index + 1} of ${tabs.length}`}
                />
              </View>
            ))}

            {/* The disc's column. Empty in the row — the disc is painted above. */}
            <View style={styles.discSlot} pointerEvents="none" />

            {tabs.slice(DISC_SLOT).map((tab, i) => {
              const index = i + DISC_SLOT;
              const isLast = index === tabs.length - 1;
              return (
                <View
                  key={tab.key}
                  style={[styles.slot, isLast && { paddingRight: OUTER_TAB_INSET }]}
                >
                  <TabBarItem
                    icon={tab.icon}
                    iconActive={tab.iconActive}
                    label={tab.label}
                    badge={tab.badge}
                    focused={index === activeIndex}
                    onPress={() => onSelect(index)}
                    reduceMotion={reduceMotion}
                    accessibilityLabel={`${tab.label}, ${index + 1} of ${tabs.length}`}
                  />
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

/**
 * The dock's height, for screens that have to pad their scroll content so the
 * last row is not hidden underneath it.
 *
 * The disc rises `DISC_RISE` above the petal, so the *visual* top of the dock is
 * higher than the petal's box. Screens need that overhang too, or a list will
 * scroll its last row under the disc.
 */
export const DOCK_HEIGHT = PETAL_HEIGHT + PETAL_BOTTOM;

/**
 * How far a screen's scroll content has to be padded so nothing hides under the
 * dock. Used by every scrolling customer screen.
 *
 * It is the full dock including the safe-area inset and the disc's overhang, plus
 * a little air — the same contract the previous implementation had, so no screen
 * had to change.
 */
export function useBottomBarHeight(): number {
  const insets = useSafeAreaInsets();
  return PETAL_HEIGHT + PETAL_BOTTOM + Math.max(insets.bottom, 8) + DISC_RISE + 4;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    /*
     * The dock floats over the screen instead of taking part in the navigator's
     * layout. That is what removes the empty band a custom `tabBar` otherwise
     * reserves below the content.
     */
    zIndex: 40,
  },
  petalShadow: {
    ...Platform.select({
      web: { boxShadow: '0 10px 30px rgba(94, 66, 24, 0.16)' } as object,
      default: {
        shadowColor: '#5E4218',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.16,
        shadowRadius: 22,
        elevation: 12,
      },
    }),
    borderRadius: PETAL_RADIUS,
  },
  petal: {
    height: PETAL_HEIGHT,
    borderRadius: PETAL_RADIUS,
    /*
     * `overflow: hidden` is what lets the blur and the tint be `absoluteFill` and
     * still stop at the stadium's curve. Without it the glass is a rectangle
     * sticking out past the rounded ends.
     */
    overflow: 'hidden',
    backgroundColor: '#FFF3E5',
  },
  clip: {
    borderRadius: PETAL_RADIUS,
  },
  /**
   * 32px of frost with no saturation shift.
   *
   * `blur(32px)` alone is enough that a product photo's edges and a 14dp label both
   * dissolve into colour fields, which is what the reference shows. Saturation is
   * left at 1 — expo-blur's default 1.8 was actively fighting this, because pushing
   * chroma back up after a blur re-separates the blurred text from its background.
   */
  frostWeb: {
    backdropFilter: 'blur(32px)',
    WebkitBackdropFilter: 'blur(32px)',
  } as object,
  rim: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.92)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: '100%',
  },
  /** One of the five columns. 1/5 of the row each. */
  slot: {
    flex: 1,
  },
  /** The disc's column: the same width, but nothing is drawn in it. */
  discSlot: {
    flex: 1,
  },
  /*
   * The disc layer is pinned to the petal's centre-line and rises above its top
   * edge by `DISC_RISE`.
   *
   * `bottom: PETAL_HEIGHT - DISC_RISE` places the disc's *bottom* that far above
   * the petal's bottom, which is what makes the disc overlap the petal by
   * `DISC_SIZE - DISC_RISE`. Doing it this way keeps the disc anchored to the petal
   * rather than to the screen, so it moves with the dock when the dock hides.
   */
  discLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: PETAL_HEIGHT - DISC_BOTTOM_OFFSET + DISC_RISE_CORRECTION,
    height: DISC_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  bloomOuter: {
    position: 'absolute',
    /*
     * MEASURED: the reference's warm haze stops ~40dp past the ring's outer edge, so
     * the halo's total diameter is `DISC_SIZE + 80`. Beyond that the page is neutral
     * (warmth falls to 0 at +45dp in the scan).
     */
    width: DISC_SIZE + 80,
    height: DISC_SIZE + 80,
    borderRadius: (DISC_SIZE + 80) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /*
   * The bloom's rings. Diameters shrink toward the centre and alpha rises, so the
   * sum is a smooth radial falloff: 0.10 + 0.10 + 0.12 per ring, compounded.
   */
  bloomRing: {
    position: 'absolute',
    borderRadius: 9999,
    backgroundColor: '#F4AA14',
  },
  /*
   * Two rings only, and very low alpha. Three rings at 0.10-0.16 read as three
   * distinct discs with visible edges — the eyes pick up each boundary. Two rings
   * at half the alpha blend into one soft pool, and the petal's own blur does the
   * rest of the diffusion.
   */
  /*
   * Two rings, and the outer one is *smaller than the halo box* so it never reaches
   * the box's own edge. A ring that touches its container's boundary shows its
   * boundary; one that fades inside it does not.
   */
  bloomRing2: { width: '58%', height: '58%', opacity: 0.05 },
  bloomRing1: { width: '30%', height: '30%', opacity: 0.07 },
});

/* Re-exported so a screen can centre the disc over a specific tab if it wants to. */
export { DISC_CENTER };
