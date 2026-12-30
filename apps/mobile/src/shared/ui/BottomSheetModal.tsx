/**
 * BottomSheetModal — spring-driven modal sheet (`motion.md` §6 Move 1).
 *
 * Replaces bare `<Modal animationType="slide">` with a unified backdrop fade and
 * a `SPRING.sheet` vertical settle on the sheet surface, plus drag-to-dismiss on
 * the grabber handle and reduced-motion degradation (`usePrefersReducedMotion`).
 *
 * Notice the sheet panel itself is a `View` (not a nested Pressable), using
 * `onStartShouldSetResponder={() => true}` to stop backdrop taps from leaking
 * through without creating an unlabelled interactive element for screen readers.
 */
import React, { useEffect, useMemo } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARD, DURATION, RADIUS_ROLE, SPRING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { SIZE } from '@zaff-it/shared/premium';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';
import { glassBlurStyle, GLASS_PALETTE } from './Morphism';

const CLOSED_OFFSET = 420;
const DISMISS_THRESHOLD = 96;
const DISMISS_VELOCITY = 0.75;

export interface BottomSheetModalProps {
  visible: boolean;
  onClose: () => void;
  closeLabel: string;
  children: React.ReactNode;
  backgroundColor?: string;
  maxHeight?: ViewStyle['maxHeight'];
  sheetStyle?: StyleProp<ViewStyle>;
  showGrabber?: boolean;
  /** Frosted sheet: translucent fill, web blur and a lit top rim. */
  glass?: boolean;
}

export const BottomSheetModal: React.FC<BottomSheetModalProps> = ({
  visible,
  onClose,
  closeLabel,
  children,
  backgroundColor = SURFACE_CREAM.canvasLowest,
  maxHeight = '86%',
  sheetStyle,
  showGrabber = true,
  glass = false,
}) => {
  const reduced = usePrefersReducedMotion();
  const insets = useSafeAreaInsets();
  useOverlayPresence(visible);

  const backdrop = useSharedValue(0);
  const translateY = useSharedValue(CLOSED_OFFSET);

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      backdrop.value = 1;
      translateY.value = 0;
      return;
    }
    backdrop.value = 0;
    translateY.value = CLOSED_OFFSET;
    backdrop.value = withTiming(1, {
      duration: DURATION.base,
      easing: Easing.out(Easing.cubic),
    });
    translateY.value = withSpring(0, SPRING.sheet);
  }, [visible, reduced, backdrop, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) translateY.value = g.dy;
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > DISMISS_THRESHOLD || g.vy > DISMISS_VELOCITY) {
            if (reduced) {
              onClose();
              return;
            }
            backdrop.value = withTiming(0, { duration: DURATION.micro });
            translateY.value = withTiming(CLOSED_OFFSET, { duration: DURATION.micro }, (done) => {
              'worklet';
              if (done) runOnJS(onClose)();
            });
          } else {
            translateY.value = reduced ? 0 : withSpring(0, SPRING.sheet);
          }
        },
      }),
    [backdrop, translateY, onClose, reduced],
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdrop.value,
  }));

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.scrim, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
          />
        </Animated.View>

        <Animated.View
          {...panResponder.panHandlers}
          onStartShouldSetResponder={() => true}
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: glass ? GLASS_PALETTE.light.fill : backgroundColor,
              maxHeight,
              paddingBottom: Math.max(insets.bottom, 20),
            },
            glass ? glassBlurStyle(22) : null,
            glass
              ? {
                  borderTopWidth: 1,
                  borderTopColor: GLASS_PALETTE.light.rim,
                }
              : null,
            CARD.floating.layers.key,
            sheetAnimStyle,
            sheetStyle,
          ]}
        >
          {glass ? (
            <View pointerEvents="none" style={styles.glassSheen}>
              <View style={[styles.glassRim, { backgroundColor: GLASS_PALETTE.light.sheen }]} />
            </View>
          ) : null}
          {showGrabber ? (
            <View style={styles.grabberWrap} accessibilityElementsHidden>
              <View style={styles.grabber} />
            </View>
          ) : null}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: SURFACE_CREAM.overlayScrim,
  },
  sheet: {
    borderTopLeftRadius: RADIUS_ROLE.sheet,
    borderTopRightRadius: RADIUS_ROLE.sheet,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  glassSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
  glassRim: {
    marginHorizontal: 22,
    height: 1,
    borderRadius: 0,
    opacity: 0.85,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingVertical: 6,
    marginBottom: 6,
  },
  grabber: {
    width: SIZE.grabber.width,
    height: SIZE.grabber.height,
    borderRadius: SIZE.grabber.radius,
    backgroundColor: SURFACE_CREAM.borderStrong,
  },
});

export default BottomSheetModal;
