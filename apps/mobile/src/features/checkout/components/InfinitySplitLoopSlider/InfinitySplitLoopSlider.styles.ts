import { StyleSheet } from 'react-native';
import { RADII } from '@zaff-it/shared/tokens';

import { SLIDER_CONSTANTS } from './InfinitySplitLoopSlider.constants';
import { INFINITY_SLIDER_COLOURS as C } from './InfinitySplitLoopSlider.theme';
import { EMBLEM_ASPECT } from './components/BrandEmblemHalf';

export { SLIDER_CONSTANTS };

export const sliderStyles = StyleSheet.create({
  track: {
    height: SLIDER_CONSTANTS.TRACK_HEIGHT,
    borderRadius: SLIDER_CONSTANTS.TRACK_HEIGHT / 2,
    backgroundColor: C.track,
    borderWidth: 1.2,
    borderColor: C.trackBorder,
    justifyContent: 'center',
    paddingHorizontal: SLIDER_CONSTANTS.PADDING,
    overflow: 'hidden',
  },
  trackConfirmed: {
    borderColor: C.trackBorderConfirmed,
  },
  trackDisabled: {
    opacity: 0.65,
  },
  fillOverlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: SLIDER_CONSTANTS.TRACK_HEIGHT / 2,
  },
  labelWrapper: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 64,
  },
  /*
   * Confirmed: the emblem is parked at the right end, glowing, and the sentence
   * would otherwise be printed through it. Reserve its width on the right so the
   * two compose instead of colliding.
   */
  labelWrapperConfirmed: {
    paddingRight: SLIDER_CONSTANTS.PADDING + SLIDER_CONSTANTS.THUMB_SIZE + 38,
    paddingLeft: 20,
  },
  labelText: {
    color: C.promptText,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  infinityGlyph: {
    color: C.promptGlyph,
    fontWeight: '800',
  },
  confirmedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkBadge: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    backgroundColor: C.confirmedBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmedText: {
    color: C.confirmedText,
    fontSize: 15,
    fontWeight: '600',
  },
  confirmedAmount: {
    color: C.confirmedAmount,
    fontWeight: '700',
  },
  rightDock: {
    position: 'absolute',
    right: SLIDER_CONSTANTS.PADDING,
    width: SLIDER_CONSTANTS.THUMB_SIZE,
    height: SLIDER_CONSTANTS.THUMB_SIZE,
    borderRadius: SLIDER_CONSTANTS.THUMB_SIZE / 2,
    /* Left-aligned on purpose: the dock's left edge is the seam, so the right half
       of the mark has to start there. Centred, the two halves meet 12 dp apart and
       the emblem never closes. */
    alignItems: 'flex-start',
    justifyContent: 'center',
    backgroundColor: C.dock,
    borderWidth: 1,
    borderColor: C.dockBorder,
  },
  rightDockLocked: {
    borderColor: C.dockLockedBorder,
    backgroundColor: C.dockLockedWash,
    shadowColor: C.dockLockedGlow,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  /*
   * The mark, whole, parked on the seam where the two halves met.
   *
   * The seam is one thumb-width in from the end of the track, and the mark's
   * centre has to land on it, so `right = padding + thumb − emblem/2`. Written out
   * with that reasoning because the first version used `(thumb − emblem)/2`, which
   * put the emblem 25 dp too far right — half of it outside the capsule, clipped
   * by the capsule's own edge. Every test passed; only a screenshot showed it.
   */
  unifiedEmblem: {
    position: 'absolute',
    right:
      SLIDER_CONSTANTS.PADDING + SLIDER_CONSTANTS.THUMB_SIZE - SLIDER_CONSTANTS.EMBLEM_WIDTH / 2,
    top: (SLIDER_CONSTANTS.TRACK_HEIGHT - SLIDER_CONSTANTS.EMBLEM_WIDTH / EMBLEM_ASPECT) / 2,
    width: SLIDER_CONSTANTS.EMBLEM_WIDTH,
    height: SLIDER_CONSTANTS.EMBLEM_WIDTH / EMBLEM_ASPECT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemHaloWide: {
    position: 'absolute',
    borderRadius: RADII.full,
    backgroundColor: C.emblemHaloGold,
  },
  emblemHaloCore: {
    position: 'absolute',
    borderRadius: RADII.full,
    backgroundColor: C.emblemCoreGold,
  },
  /* The half that rides the thumb: pinned to the thumb's right edge, so the two
     halves are flush the instant the thumb reaches the end of its travel. */
  thumbHalf: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  thumbPuck: {
    width: SLIDER_CONSTANTS.THUMB_SIZE,
    height: SLIDER_CONSTANTS.THUMB_SIZE,
    borderRadius: SLIDER_CONSTANTS.THUMB_SIZE / 2,
  },
  thumb: {
    width: SLIDER_CONSTANTS.THUMB_SIZE,
    height: SLIDER_CONSTANTS.THUMB_SIZE,
    borderRadius: SLIDER_CONSTANTS.THUMB_SIZE / 2,
    backgroundColor: C.thumb,
    borderWidth: 1.2,
    borderColor: C.thumbBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: C.thumbGlow,
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});
