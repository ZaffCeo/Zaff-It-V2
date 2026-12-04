/**
 * The floating basket capsule that sits above the dock.
 *
 * ## What it is
 *
 * A navy stadium with three things on it:
 *
 *   - the summary and the delivery line, left-aligned, on two rows;
 *   - the last few basket thumbnails, overlapping, plus a "+N" chip when more
 *     items exist than fit;
 *   - the gold "Basket →" CTA on the right.
 *
 * ## What it deliberately is not
 *
 * An earlier revision made this a progress bar: a coloured panel slid in from the
 * left as the basket neared the free-delivery threshold, moving through emerald,
 * amber and gold, with a shimmer, a travelling sheen and a progress head on top of
 * it. None of that is in the reference. Worse, at full progress the whole capsule
 * turned green; sitting under the green "own supply" promo card on the home screen
 * the two greens merged into one slab, which read as *two stacked pills*.
 *
 * The reference's capsule is **navy in both states**. The only things that change
 * when delivery unlocks are the tick and the wording on the second line. That is
 * the whole state change.
 *
 * ## The surface
 *
 * One vertical gradient: `#2C2E3C` at the top to `#1E2028` at the bottom, with the
 * mid tone `#262834` at 55%. The reference's capsule is lit from above — a subtle
 * fall is what gives it volume without any animation on its face.
 *
 * The ends are semicircles (`borderRadius` = half the height), which is why it
 * reads as a capsule rather than a card.
 */
import React from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/LocalizedText';
import { PILL_HEIGHT, PILL_INSET, PILL_RADIUS } from './navMetrics';
import { ThumbnailRow } from './ThumbnailRow';

const SHELL_TOP = '#2C2E3C';
const SHELL = '#262834';
const SHELL_BOTTOM = '#1E2028';

const CTA = '#F5B70A';
const CTA_INK = '#1A1200';

export interface StickyCartPillProps {
  /** Sum of quantities. */
  itemCount: number;
  /** Basket total in paise. */
  totalPaise: number;
  /** How much more is needed for free delivery, in paise. 0 = unlocked. */
  remainingForFreePaise: number;
  formatPaise: (paise: number) => string;
  /** "Item" / "Items". */
  itemsLabel: string;
  /** The not-yet-unlocked second line, e.g. "Add ₹59 for Free Delivery". */
  deliveryHint: string;
  /** The unlocked second line, e.g. "Free delivery unlocked". */
  deliveryUnlockedLabel: string;
  ctaLabel: string;
  onPressCta: () => void;
  onPress?: () => void;
  visible?: boolean;
  /** Thumbnails to show, newest first. */
  thumbnails?: { productId: string; imageUrl?: string | null }[];
  /** How many items did not fit in the thumbnail row. */
  overflowCount?: number;
  /** Distance above the petal's top edge. Defaults to the measured value. */
  bottomOffset?: number;
  reduceMotion?: boolean;
  /** 0..1, sliding the pill away with the dock. */
  hideProgress?: Animated.Value;
}

export function StickyCartPill({
  itemCount,
  totalPaise,
  remainingForFreePaise,
  formatPaise,
  itemsLabel,
  deliveryHint,
  deliveryUnlockedLabel,
  ctaLabel,
  onPressCta,
  onPress,
  visible = true,
  thumbnails = [],
  overflowCount = 0,
  bottomOffset = 0,
  reduceMotion = false,
  hideProgress,
}: StickyCartPillProps): React.ReactElement | null {
  const unlocked = remainingForFreePaise <= 0;

  /* Entrance / exit, so an emptied basket animates out instead of popping. */
  const [present, setPresent] = React.useState(itemCount > 0);
  const presence = React.useRef(new Animated.Value(itemCount > 0 ? 1 : 0)).current;

  React.useEffect(() => {
    const target = itemCount > 0 ? 1 : 0;
    if (reduceMotion) {
      presence.setValue(target);
      setPresent(target === 1);
      return;
    }
    Animated.timing(presence, {
      toValue: target,
      duration: 220,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setPresent(target === 1);
    });
  }, [itemCount, presence, reduceMotion]);

  if (!visible || (itemCount <= 0 && !present)) return null;

  const translateY = Animated.add(
    presence.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }),
    hideProgress
      ? hideProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 140] })
      : new Animated.Value(0),
  );

  const body = (
    <>
      {/* The shell's own shading — the only decoration on the capsule. */}
      <LinearGradient
        pointerEvents="none"
        colors={[SHELL_TOP, SHELL, SHELL_BOTTOM]}
        locations={[0, 0.55, 1]}
        style={[StyleSheet.absoluteFill, { borderRadius: PILL_RADIUS }]}
      />

      <View style={styles.row}>
        <View style={styles.textCol}>
          <Text style={styles.summary} numberOfLines={1} allowFontScaling={false}>
            {itemCount} {itemsLabel} • {formatPaise(totalPaise)}
          </Text>
          <Text
            style={[styles.subline, unlocked && styles.sublineUnlocked]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {unlocked ? <Text style={styles.tick}>✓ </Text> : null}
            {unlocked ? deliveryUnlockedLabel : deliveryHint}
          </Text>
        </View>

        <ThumbnailRow thumbnails={thumbnails} overflow={overflowCount} reduceMotion={reduceMotion} />

        <Pressable
          onPress={onPressCta}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          hitSlop={6}
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
        >
          <Text style={styles.ctaText} numberOfLines={1} allowFontScaling={false}>
            {ctaLabel}
          </Text>
        </Pressable>
      </View>
    </>
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.layer,
        { bottom: bottomOffset },
        { opacity: presence, transform: [{ translateY }] },
      ]}
    >
      {onPress ? (
        <Pressable onPress={onPress} accessibilityRole="summary" style={styles.pill}>
          {body}
        </Pressable>
      ) : (
        <View style={styles.pill}>{body}</View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: PILL_INSET,
    right: PILL_INSET,
    zIndex: 20,
  },
  pill: {
    height: PILL_HEIGHT,
    borderRadius: PILL_RADIUS,
    paddingLeft: 14,
    paddingRight: 5,
    justifyContent: 'center',
    /*
     * `overflow: hidden` clips the gradient to the capsule. The shadow therefore
     * lives on the layer above, not here — a clipped view cannot cast outside
     * itself on iOS.
     */
    overflow: 'hidden',
    backgroundColor: SHELL,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    /*
     * No `space-between`: that divides *leftover* space into the gaps between
     * children, which sizes the text column from what is left rather than from its
     * content. With `flex-start` the text column takes what it needs first.
     */
    justifyContent: 'flex-start',
  },
  textCol: {
    /*
     * `flexBasis: 'auto'` is load-bearing. React Native's `flex: 1` is
     * `flex-basis: 0%`, which sizes the column from the space available instead of
     * from its content — the cause of a truncation bug in an earlier revision.
     * With `auto` the column measures its own two lines, and `minWidth: 0` lets it
     * shrink only when the row genuinely runs out.
     */
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    justifyContent: 'center',
  },
  summary: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subline: {
    color: 'rgba(255,255,255,0.66)',
    fontSize: 10.5,
    fontWeight: '500',
    marginTop: 1,
  },
  sublineUnlocked: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  tick: {
    color: '#3DDC84',
    fontWeight: '700',
  },
  cta: {
    backgroundColor: CTA,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginLeft: 8,
  },
  ctaPressed: {
    opacity: 0.86,
  },
  ctaText: {
    color: CTA_INK,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
});

/* Keep the platform import meaningful for the CTA's web shadow in a later pass. */
void Platform;
