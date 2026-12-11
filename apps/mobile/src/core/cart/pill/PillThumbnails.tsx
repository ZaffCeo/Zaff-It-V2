/**
 * The evidence strip: up to three product discs, a "+N" chip, and the puffs for
 * products that just left.
 *
 * ## Membership is not decided here
 *
 * The pill never asks the basket what is in it. It receives an already-resolved
 * track (`useCartThumbnails` → `resolveThumbnailTrack`) so the discs, the "+N"
 * chip and the item count are all cut from the same snapshot and cannot disagree
 * during a render — the failure mode being a try-pill that says "4 Items" over
 * three discs and a "+2".
 *
 * ## Why the list is keyed by product id
 *
 * Each disc owns its entrance animation. Keyed by id, a product that merely
 * changes position is the same element and only its transform moves; keyed by
 * index, adding one product would re-key the whole row and every disc would
 * replay its entrance. That was a real bug in the first build.
 *
 * ## Keyed by id, drawn newest-first, stacked leftward
 *
 * The newest occupies the rightmost slot and the stack grows leftwards, towards
 * the count. That direction is what makes the enter/exit motion read correctly: a
 * new item arrives from the side the CTA is on, and the oldest leaves off the far
 * edge — away from the text, which it must never collide with.
 */
import React, { useEffect } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { MOTION, pickProductArt } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { THUMBNAIL_LIMIT, type ThumbnailEntry } from '../cartThumbnails';
import { ThumbnailPuff } from '../components/ThumbnailPuff';
import {
  PILL_THUMB,
  PILL_THUMB_OVERLAP,
  PILL_THUMB_RING,
  PILL_THUMB_RING_WIDTH,
  PILL_THUMB_CHIP,
  PILL_THUMB_WELL,
  PILL_TEXT,
  PILL_TYPE,
} from './pillTheme';

export interface PillThumbnailsProps {
  /** Newest first, already sliced to what fits. */
  thumbnails: readonly ThumbnailEntry[];
  /** Unique products that do not fit in the discs. 0 hides the chip. */
  overflow: number;
  /** Products that just left the basket, still playing their puff. */
  puffs: readonly ThumbnailEntry[];
  onPuffDone: (productId: string) => void;
  reduceMotion?: boolean;
}

export function PillThumbnails({
  thumbnails,
  overflow,
  puffs,
  onPuffDone,
  reduceMotion = false,
}: PillThumbnailsProps): React.ReactElement | null {
  if (thumbnails.length === 0 && puffs.length === 0) return null;

  return (
    <View style={styles.row} pointerEvents="none">
      {thumbnails.map((entry, index) => (
        <Thumbnail
          key={entry.productId}
          entry={entry}
          index={index}
          total={thumbnails.length}
          reduceMotion={reduceMotion}
        />
      ))}

      {/*
        The overflow chip sits at the *end* of the stack, tucked behind the newest
        disc: it is the "and the rest" note, not a product. Counted in unique
        products, never quantity, or it would contradict the item count beside it.
      */}
      {overflow > 0 ? (
        <View
          style={[
            styles.overflowChip,
            { marginLeft: thumbnails.length > 0 ? -PILL_THUMB_OVERLAP : 0 },
          ]}
        >
          <Text style={styles.overflowText} allowFontScaling={false}>
            +{overflow > 99 ? '99' : overflow}
          </Text>
        </View>
      ) : null}

      {/*
        Ghosts for products that just left. They are not in the row's flow — each
        is absolutely positioned over the slot it used to occupy, so the remaining
        discs close the gap immediately (that closing slash is what sells the
        removal) while the ghost puffs out on top of the new layout.
      */}
      {puffs.map((entry) => (
        <View key={`puff-${entry.productId}`} style={styles.puffSlot}>
          <ThumbnailPuff
            entry={entry}
            reduceMotion={reduceMotion}
            onDone={() => onPuffDone(entry.productId)}
          />
        </View>
      ))}
    </View>
  );
}

function Thumbnail({
  entry,
  index,
  total,
  reduceMotion,
}: {
  entry: ThumbnailEntry;
  index: number;
  total: number;
  reduceMotion: boolean;
}): React.ReactElement {
  const appear = useAnimatedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    Animated.spring(appear, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
    return () => appear.stopAnimation();
  }, [appear, reduceMotion]);

  /*
   * A new disc arrives from under the CTA: it scales up from 0.62 and slides in
   * from the right, the direction a token just flew. Not a fade — a fade looks
   * like the pill re-rendering, not like a product arriving.
   */
  const scale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] });
  const translateX = appear.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });

  /*
   * Fallback art is the *same* emoji art the product card renders
   * (`pickProductArt`), so a disc matches the tile the customer just tapped
   * instead of showing a generic placeholder — one product can never look like two
   * different things on the same screen.
   */
  return (
    <Animated.View
      style={[
        styles.thumb,
        {
          marginLeft: index === 0 ? 0 : -PILL_THUMB_OVERLAP,
          // Newer discs sit above older ones, so the newest is never clipped.
          zIndex: total - index,
          opacity: reduceMotion ? 1 : appear,
          transform: [{ scale }, { translateX }],
        },
      ]}
    >
      {entry.imageUrl ? (
        <Image source={{ uri: entry.imageUrl }} style={styles.thumbImage} resizeMode="cover" />
      ) : (
        <Text style={styles.thumbGlyph} allowFontScaling={false}>
          {pickProductArt(entry.name)}
        </Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    // The discs never take space from the count.
    flexShrink: 0,
  },
  thumb: {
    width: PILL_THUMB,
    height: PILL_THUMB,
    borderRadius: PILL_THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    /*
     * The pearl hairline. It is the shell's exact opposite (warm white), which is
     * what makes three 30dp photographs read as separate discs on a near-black
     * capsule instead of one blurry strip.
     */
    borderWidth: PILL_THUMB_RING_WIDTH,
    borderColor: PILL_THUMB_RING,
    backgroundColor: PILL_THUMB_WELL,
  },
  thumbImage: {
    width: PILL_THUMB,
    height: PILL_THUMB,
  },
  thumbGlyph: {
    fontSize: 15,
    lineHeight: 19,
  },
  /**
   * "+4". A lifted shell disc rather than a white one: it is a *count*, not a
   * product, and making it look like another photograph invites a tap that does
   * nothing.
   */
  overflowChip: {
    width: PILL_THUMB,
    height: PILL_THUMB,
    borderRadius: PILL_THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PILL_THUMB_CHIP,
    borderWidth: PILL_THUMB_RING_WIDTH,
    borderColor: PILL_THUMB_RING,
  },
  overflowText: {
    color: PILL_TEXT,
    ...PILL_TYPE.overflow,
  },
  /* Zero-width slot: the ghost gets an origin at the stack's end, occupies no layout. */
  puffSlot: {
    position: 'absolute',
    right: 0,
    width: 0,
    height: PILL_THUMB,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: THUMBNAIL_LIMIT + 2,
  },
});
