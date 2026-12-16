import { StyleSheet } from 'react-native';
import { RADII } from '@zaff-it/shared/tokens';

import { SLIDER_CONSTANTS } from './InfinitySplitLoopSlider.constants';
import { INFINITY_SLIDER_COLOURS as C } from './InfinitySplitLoopSlider.theme';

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
    alignItems: 'center',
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
