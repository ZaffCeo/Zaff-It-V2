/**
 * The overlapping thumbnail discs on the basket capsule.
 *
 * ## The reference's treatment
 *
 * Each thumbnail is a circle with a **2dp white ring** and a white background
 * behind the image, and they overlap left-to-right by about a third. Where more
 * items exist than fit, a final disc carries "+N" on a slightly lifted navy with
 * the same white ring.
 *
 * The white ring is what makes the stack legible: without it, three photos butted
 * against each other on a dark capsule dissolve into one noisy patch. The reference
 * leans on the ring hard — it is the same pure white as the disc's own ring, which
 * ties the two chrome elements together.
 *
 * ## Which items show
 *
 * Newest first: the stack is a receipt of what was just added, so the order is
 * "most recent on the left". The caller decides the order and hands over at most
 * `MAX_THUMBS` entries plus a count of whatever did not fit.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { PILL_THUMB } from './navMetrics';

/** How many discs fit before the "+N" chip has to take over. */
export const MAX_THUMBS = 3;

/** How much each disc overlaps the one before it. */
export const THUMB_OVERLAP = 13;

const RING = 2;

export interface ThumbEntry {
  productId: string;
  /**
   * Either `undefined` (no artwork resolved) or a URL. `null` is accepted too
   * because the shared `ThumbnailEntry` type uses `null` for "no image" — mapping
   * it here keeps the caller from having to transform the array just to pass it.
   */
  imageUrl?: string | null;
}

export interface ThumbnailRowProps {
  thumbnails: ThumbEntry[];
  /** How many items did not fit. Painted as a "+N" disc when > 0. */
  overflow: number;
  reduceMotion?: boolean;
  /** True when the overflow chip has already been accounted for by the caller. */
  hideOverflow?: boolean;
}

export function ThumbnailRow({
  thumbnails,
  overflow,
}: ThumbnailRowProps): React.ReactElement | null {
  /*
   * `null` rather than an empty view when there is nothing to show: an empty view
   * still takes part in the row's layout and would push the CTA away from the text
   * even on an empty basket.
   */
  if (thumbnails.length === 0) return null;

  return (
    <View style={styles.row} pointerEvents="none">
      {thumbnails.map((entry, index) => (
        <View
          key={entry.productId}
          style={[styles.disc, index > 0 && styles.overlapped]}
        >
          {entry.imageUrl ? (
            <Image source={{ uri: entry.imageUrl }} style={styles.image} resizeMode="cover" />
          ) : (
            <View style={[styles.image, styles.placeholder]} />
          )}
        </View>
      ))}

      {overflow > 0 ? (
        <View style={[styles.disc, styles.overlapped, styles.chip]}>
          <Text style={styles.chipText} allowFontScaling={false}>
            +{overflow}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  disc: {
    width: PILL_THUMB,
    height: PILL_THUMB,
    borderRadius: PILL_THUMB / 2,
    borderWidth: RING,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlapped: {
    marginLeft: -THUMB_OVERLAP,
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: PILL_THUMB / 2,
  },
  placeholder: {
    backgroundColor: '#E8E6E1',
  },
  /*
   * The "+N" disc reads as part of the stack but not as a thumbnail: it takes the
   * capsule's lifted navy instead of an image, and keeps the stack's white ring so
   * the outline of the group stays continuous.
   */
  chip: {
    backgroundColor: '#32353F',
  },
  chipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
